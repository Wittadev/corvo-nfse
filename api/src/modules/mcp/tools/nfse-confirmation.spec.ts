import 'reflect-metadata';
import type { AuthContext } from '@/modules/auth/auth-context';
import { McpConfirmationService, hashCanonicalPayload } from './confirmation';
import { createNfseIssueHandler } from './nfse-issue.tool';
import { createNfseCancelHandler } from './nfse-cancel.tool';

const ctx = {
  tenantId: 'tenant-1',
  activeTenantId: 'tenant-1',
  authUserId: 'user-1',
  executionEnvironment: 'test',
} as unknown as AuthContext;

const baseIssue = {
  company_id: '09947127-2702-4f6d-9da8-cb463608d812',
  amount: 200,
  competence_date: '2026-12-02',
};

function createFakeRedis() {
  const store = new Map<string, string>();
  return {
    store,
    set: jest.fn(async (k: string, v: string, _ex?: string, _ttl?: number, nx?: string) => {
      if (nx === 'NX' && store.has(k)) return null;
      store.set(k, v);
      return 'OK';
    }),
    get: jest.fn(async (k: string) => store.get(k) ?? null),
    ttl: jest.fn(async () => 500),
    eval: jest.fn(
      async (
        _script: string,
        _numKeys: number,
        key: string,
        action: string,
        tenantId: string,
        actorId: string,
        targetRef: string,
        payloadHash: string,
      ) => {
        const raw = store.get(key);
        if (!raw) return ['MISSING'];
        const data = JSON.parse(raw) as {
          action: string;
          tenantId: string;
          actorId: string;
          targetRef: string;
          payloadHash: string;
          used: boolean;
          result?: unknown;
        };
        if (
          data.action !== action ||
          data.tenantId !== tenantId ||
          data.actorId !== actorId ||
          data.targetRef !== targetRef ||
          data.payloadHash !== payloadHash
        ) {
          return ['MISMATCH'];
        }
        if (data.used) {
          if (data.result !== undefined) return ['REPLAY', JSON.stringify(data.result)];
          return ['USED'];
        }
        data.used = true;
        store.set(key, JSON.stringify(data));
        return ['PROCEED'];
      },
    ),
  };
}

describe('MCP two-phase confirmation security', () => {
  it('preview does not emit and dry_run returns preview without token', async () => {
    const emit = jest.fn();
    const calculate = jest.fn().mockResolvedValue({
      response: { netAmount: 200, issAmount: 10 },
    });
    const store = new McpConfirmationService();
    const handler = createNfseIssueHandler({ emit }, { calculate }, store);

    const preview = (await handler(baseIssue, ctx)) as Record<string, unknown>;
    expect(emit).not.toHaveBeenCalled();
    expect(calculate).toHaveBeenCalledTimes(1);
    expect(preview.status).toBe('preview');
    expect(preview.done).toBe(false);
    expect(preview.confirmation_token).toMatch(/^mcf_/);
    expect(preview.resumo_pt).toContain('Prévia de emissão de NFS-e');

    const dry = (await handler({ ...baseIssue, dry_run: true }, ctx)) as Record<string, unknown>;
    expect(emit).not.toHaveBeenCalled();
    expect(dry.status).toBe('dry_run');
    expect(dry.confirmation_token).toBeUndefined();
  });

  it('persists token in Redis with SET NX EX 600 and consumes atomically via Lua + replay', async () => {
    const redis = createFakeRedis();
    const store = new McpConfirmationService(redis as never);
    const emit = jest.fn().mockResolvedValue({
      kind: 'invoice',
      invoice: { id: 'inv-redis-1', accessKey: 'key-1', status: 'queued' },
    });
    const handler = createNfseIssueHandler({ emit }, undefined, store);

    const p1 = (await handler(baseIssue, ctx)) as { confirmation_token: string };
    expect(redis.set).toHaveBeenCalledWith(
      `mcp:confirm:${p1.confirmation_token}`,
      expect.any(String),
      'EX',
      600,
      'NX',
    );

    const r1 = await handler({ ...baseIssue, confirmation_token: p1.confirmation_token }, ctx);
    const r2 = await handler({ ...baseIssue, confirmation_token: p1.confirmation_token }, ctx);
    expect(emit).toHaveBeenCalledTimes(1);
    expect(r2).toEqual(r1);
  });

  it('blocks confirmation in production when Redis is missing and warns once on startup', async () => {
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const store = new McpConfirmationService(undefined);
      store.onModuleInit();
      await expect(
        store.issueToken({
          action: 'nfse_issue',
          tenantId: 't1',
          actorId: 'u1',
          targetRef: 'c1',
          payloadHash: 'h1',
        }),
      ).rejects.toThrow(/Redis.*obrigatório/);
      await expect(
        store.consumeOrReplay({
          token: 'mcf_any',
          action: 'nfse_issue',
          tenantId: 't1',
          actorId: 'u1',
          targetRef: 'c1',
          payloadHash: 'h1',
        }),
      ).rejects.toThrow(/Redis.*obrigatório/);
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });

  it('rejects expired confirmation tokens (10 min TTL)', async () => {
    const store = new McpConfirmationService(undefined, 1000);
    const t0 = 1_700_000_000_000;
    const hash = hashCanonicalPayload({ a: 1 });
    const { token } = await store.issueToken({
      action: 'nfse_issue',
      tenantId: 'tenant-1',
      actorId: 'user-1',
      targetRef: 'comp-1',
      payloadHash: hash,
      nowMs: t0,
    });

    await expect(
      store.consumeOrReplay({
        token,
        action: 'nfse_issue',
        tenantId: 'tenant-1',
        actorId: 'user-1',
        targetRef: 'comp-1',
        payloadHash: hash,
        nowMs: t0 + 1001,
      }),
    ).rejects.toThrow(/expirado/);
  });

  it('rejects confirmation when payload is altered after preview', async () => {
    const emit = jest.fn();
    const store = new McpConfirmationService();
    const handler = createNfseIssueHandler({ emit }, undefined, store);

    const preview = (await handler(baseIssue, ctx)) as { confirmation_token: string };
    await expect(
      handler(
        {
          ...baseIssue,
          amount: 999,
          confirmation_token: preview.confirmation_token,
        },
        ctx,
      ),
    ).rejects.toThrow(/diferem da prévia/);
    expect(emit).not.toHaveBeenCalled();
  });

  it('single-use token cannot be reused without recorded result (dev and cancel replay)', async () => {
    const store = new McpConfirmationService();
    const hash = hashCanonicalPayload({ a: 1 });
    const { token } = await store.issueToken({
      action: 'nfse_cancel',
      tenantId: 't1',
      actorId: 'u1',
      targetRef: 'inv1',
      payloadHash: hash,
    });
    await expect(
      store.consumeOrReplay({
        token,
        action: 'nfse_cancel',
        tenantId: 't1',
        actorId: 'u1',
        targetRef: 'inv1',
        payloadHash: hash,
      }),
    ).resolves.toEqual({ kind: 'proceed' });
    await expect(
      store.consumeOrReplay({
        token,
        action: 'nfse_cancel',
        tenantId: 't1',
        actorId: 'u1',
        targetRef: 'inv1',
        payloadHash: hash,
      }),
    ).rejects.toThrow(/já foi utilizado/);

    const invoiceId = '09947127-2702-4f6d-9da8-cb463608d812';
    const cancel = jest.fn().mockResolvedValue({ id: invoiceId, status: 'cancelled', cancelledAt: null });
    const findById = jest.fn().mockResolvedValue({
      toJSON: () => ({ id: invoiceId, status: 'queued', nfseNumber: null, amount: 200, customerSnapshot: null }),
    });
    const cancelHandler = createNfseCancelHandler({ cancel, findById }, store);
    const cp = (await cancelHandler({ invoice_id: invoiceId, reason: 'issue_error' }, ctx)) as { confirmation_token: string };
    const cr1 = await cancelHandler({ invoice_id: invoiceId, reason: 'issue_error', confirmation_token: cp.confirmation_token }, ctx);
    const cr2 = await cancelHandler({ invoice_id: invoiceId, reason: 'issue_error', confirmation_token: cp.confirmation_token }, ctx);

    expect(cancel).toHaveBeenCalledTimes(1);
    expect(cr2).toEqual(cr1);
  });
});
