import { createHash, randomBytes } from 'node:crypto';

export const CONFIRMATION_TTL_MS = 10 * 60 * 1000;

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

/**
 * In-process short-lived confirmation token store (10 min TTL, single-use + idempotent replay).
 * Bound to tenant, actor, target company/invoice, and exact payload hash.
 */
export class McpConfirmationService {
  private readonly entries = new Map<string, StoredConfirmation>();

  constructor(private readonly ttlMs: number = CONFIRMATION_TTL_MS) {}

  issueToken(params: {
    action: ConfirmationAction;
    tenantId: string;
    actorId: string;
    targetRef: string;
    payloadHash: string;
    nowMs?: number;
  }): { token: string; expiresAt: string } {
    const now = params.nowMs ?? Date.now();
    this.pruneExpired(now);
    const token = `mcf_${randomBytes(18).toString('hex')}`;
    const expiresAt = now + this.ttlMs;
    this.entries.set(token, {
      action: params.action,
      tenantId: params.tenantId,
      actorId: params.actorId,
      targetRef: params.targetRef,
      payloadHash: params.payloadHash,
      expiresAt,
      used: false,
    });
    return { token, expiresAt: new Date(expiresAt).toISOString() };
  }

  consumeOrReplay(input: ConfirmationCheckInput): ConfirmationConsumeResult {
    const now = input.nowMs ?? Date.now();
    const entry = this.entries.get(input.token);
    if (!entry) {
      throw new Error(
        'Token de confirmação inválido ou não encontrado. Execute primeiro a prévia sem confirmation_token.',
      );
    }
    if (now > entry.expiresAt) {
      this.entries.delete(input.token);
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

  recordResult(token: string, result: unknown): void {
    const entry = this.entries.get(token);
    if (entry) entry.result = result;
  }

  private pruneExpired(now: number): void {
    if (this.entries.size < 500) return;
    for (const [key, entry] of this.entries) {
      if (now > entry.expiresAt && !entry.used) {
        this.entries.delete(key);
      }
    }
  }
}

export const sharedMcpConfirmationService = new McpConfirmationService();
