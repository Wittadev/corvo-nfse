import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import type Redis from 'ioredis';
import { REDIS_CLIENT } from '@/infra/redis/redis.constants';

export const CONFIRMATION_TTL_MS = 10 * 60 * 1000;
export const CONFIRMATION_TTL_SEC = 10 * 60;

/**
 * Two-step confirmation for the tools that do something big or that cannot be undone.
 * Without `confirm: true` the tool changes nothing and only describes what it would do.
 */
export const CONFIRM_PROPERTY = {
  type: 'boolean',
  description:
    'Must be true to really do it. Without it nothing happens: only a preview comes back, to show to the user.',
} as const;

export const CONFIRMATION_TOKEN_PROPERTY = {
  type: 'string',
  description:
    'Short-lived (10 min), single-use confirmation token returned by the preview call. Omit on the first call to validate and preview; send it only after the human user explicitly approves the preview.',
} as const;

export const DRY_RUN_PROPERTY = {
  type: 'boolean',
  description:
    'When true, only validates and returns the preview without generating a confirmation token or executing the action.',
} as const;

export const CONFIRM_NOTE =
  ' Without confirm: true nothing is done: it returns a preview. Show the preview to the user and only call again with confirm: true after they agree.';

export const PREVIEW_MESSAGE =
  'Nothing was done. Show this to the user and call again with confirm: true.';

export type PreviewResult<T extends object> = {
  status: 'preview';
  done: false;
  message: string;
  preview: T;
};

export function previewResult<T extends object>(
  preview: T,
  message: string = PREVIEW_MESSAGE,
): PreviewResult<T> {
  return { status: 'preview', done: false, message, preview };
}

export type ConfirmationAction = 'nfse_issue' | 'nfse_cancel';

type StoredConfirmation = {
  action: ConfirmationAction;
  tenantId: string;
  actorId: string;
  targetRef: string;
  payloadHash: string;
  expiresAt: number;
  used: boolean;
  result?: unknown;
};

export type ConfirmationCheckInput = {
  token: string;
  action: ConfirmationAction;
  tenantId: string;
  actorId: string;
  targetRef: string;
  payloadHash: string;
  nowMs?: number;
};

export type ConfirmationConsumeResult =
  | { kind: 'proceed' }
  | { kind: 'replay'; result: unknown };

export function hashCanonicalPayload(payload: unknown): string {
  const canonical = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(canonical);
    if (value && typeof value === 'object' && !(value instanceof Date)) {
      return Object.fromEntries(
        Object.entries(value as Record<string, unknown>)
          .filter(([, v]) => v !== undefined)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([k, v]) => [k, canonical(v)]),
      );
    }
    return value;
  };
  return createHash('sha256')
    .update(JSON.stringify(canonical(payload)))
    .digest('hex');
}

const CONSUME_LUA = `
local raw = redis.call('GET', KEYS[1])
if not raw then
  return {'MISSING'}
end
local data = cjson.decode(raw)
if data.action ~= ARGV[1] or data.tenantId ~= ARGV[2] or data.actorId ~= ARGV[3] or data.targetRef ~= ARGV[4] or data.payloadHash ~= ARGV[5] then
  return {'MISMATCH'}
end
if data.used then
  if data.result ~= nil then
    return {'REPLAY', cjson.encode(data.result)}
  end
  return {'USED'}
end
data.used = true
local ttl = redis.call('TTL', KEYS[1])
if ttl < 1 then ttl = tonumber(ARGV[6]) end
redis.call('SET', KEYS[1], cjson.encode(data), 'EX', ttl)
return {'PROCEED'}
`;

/**
 * Short-lived (10 min) single-use confirmation token store backed by Redis (`SET NX` + atomic Lua).
 * Falls back to memory only when `NODE_ENV !== 'production'`; refuses phase-2 confirmation in production without Redis.
 */
@Injectable()
export class McpConfirmationService implements OnModuleInit {
  private readonly logger = new Logger(McpConfirmationService.name);
  private readonly devEntries = new Map<string, StoredConfirmation>();
  private warnedMissingRedis = false;

  constructor(
    @Optional() @Inject(REDIS_CLIENT) private readonly redis?: Redis,
    @Optional() private readonly ttlMs: number = CONFIRMATION_TTL_MS,
  ) {}

  onModuleInit(): void {
    if (!this.redis && !this.warnedMissingRedis) {
      this.warnedMissingRedis = true;
      this.logger.warn(
        'REDIS_CLIENT is not configured: MCP confirmation_token uses in-memory fallback in non-production and is blocked in production.',
      );
    }
  }

  private assertStorageAllowed(): void {
    if (!this.redis && process.env.NODE_ENV === 'production') {
      throw new Error(
        'Confirmação MCP indisponível em produção: Redis (REDIS_CLIENT) é obrigatório para tokens de uso único.',
      );
    }
  }

  private redisKey(token: string): string {
    return `mcp:confirm:${token}`;
  }

  async issueToken(params: {
    action: ConfirmationAction;
    tenantId: string;
    actorId: string;
    targetRef: string;
    payloadHash: string;
    nowMs?: number;
  }): Promise<{ token: string; expiresAt: string }> {
    this.assertStorageAllowed();
    const now = params.nowMs ?? Date.now();
    const token = `mcf_${randomBytes(18).toString('hex')}`;
    const expiresAt = now + this.ttlMs;
    const entry: StoredConfirmation = {
      action: params.action,
      tenantId: params.tenantId,
      actorId: params.actorId,
      targetRef: params.targetRef,
      payloadHash: params.payloadHash,
      expiresAt,
      used: false,
    };

    if (this.redis) {
      const ttlSec = Math.max(1, Math.ceil(this.ttlMs / 1000));
      await this.redis.set(
        this.redisKey(token),
        JSON.stringify(entry),
        'EX',
        ttlSec,
        'NX',
      );
    } else {
      this.pruneExpired(now);
      this.devEntries.set(token, entry);
    }
    return { token, expiresAt: new Date(expiresAt).toISOString() };
  }

  async consumeOrReplay(
    input: ConfirmationCheckInput,
  ): Promise<ConfirmationConsumeResult> {
    this.assertStorageAllowed();
    if (this.redis) {
      const ttlSec = Math.max(1, Math.ceil(this.ttlMs / 1000));
      const res = (await this.redis.eval(
        CONSUME_LUA,
        1,
        this.redisKey(input.token),
        input.action,
        input.tenantId,
        input.actorId,
        input.targetRef,
        input.payloadHash,
        String(ttlSec),
      )) as [string, string?];

      switch (res[0]) {
        case 'PROCEED':
          return { kind: 'proceed' };
        case 'REPLAY':
          return { kind: 'replay', result: JSON.parse(res[1]!) };
        case 'MISMATCH':
          throw new Error(
            'Os dados enviados diferem da prévia aprovada. Gere uma nova prévia antes de confirmar.',
          );
        case 'USED':
          throw new Error(
            'Este token de confirmação já foi utilizado. Gere uma nova prévia para outra operação.',
          );
        case 'MISSING':
        default:
          throw new Error(
            'Token de confirmação inválido ou expirado. Execute primeiro a prévia sem confirmation_token.',
          );
      }
    }

    const now = input.nowMs ?? Date.now();
    const entry = this.devEntries.get(input.token);
    if (!entry) {
      throw new Error(
        'Token de confirmação inválido ou não encontrado. Execute primeiro a prévia sem confirmation_token.',
      );
    }
    if (now > entry.expiresAt) {
      this.devEntries.delete(input.token);
      throw new Error(
        'Token de confirmação expirado (validade de 10 minutos). Gere uma nova prévia e peça aprovação ao usuário.',
      );
    }
    if (
      entry.action !== input.action ||
      entry.tenantId !== input.tenantId ||
      entry.actorId !== input.actorId ||
      entry.targetRef !== input.targetRef ||
      entry.payloadHash !== input.payloadHash
    ) {
      throw new Error(
        'Os dados enviados diferem da prévia aprovada. Gere uma nova prévia antes de confirmar.',
      );
    }
    if (entry.used) {
      if (entry.result !== undefined) {
        return { kind: 'replay', result: entry.result };
      }
      throw new Error(
        'Este token de confirmação já foi utilizado. Gere uma nova prévia para outra operação.',
      );
    }
    entry.used = true;
    return { kind: 'proceed' };
  }

  async recordResult(token: string, result: unknown): Promise<void> {
    if (this.redis) {
      const key = this.redisKey(token);
      const raw = await this.redis.get(key);
      if (!raw) return;
      const entry = JSON.parse(raw) as StoredConfirmation;
      entry.result = result;
      const ttl = await this.redis.ttl(key);
      const ttlSec = ttl > 0 ? ttl : Math.max(1, Math.ceil(this.ttlMs / 1000));
      await this.redis.set(key, JSON.stringify(entry), 'EX', ttlSec);
      return;
    }
    const entry = this.devEntries.get(token);
    if (entry) entry.result = result;
  }

  private pruneExpired(now: number): void {
    if (this.devEntries.size < 500) return;
    for (const [key, entry] of this.devEntries) {
      if (now > entry.expiresAt && !entry.used) {
        this.devEntries.delete(key);
      }
    }
  }
}

export const sharedMcpConfirmationService = new McpConfirmationService();
