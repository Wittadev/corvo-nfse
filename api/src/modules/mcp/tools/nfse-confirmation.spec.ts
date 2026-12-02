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

  it('rejects expired confirmation tokens (10 min TTL)', async () => {
    const store = new McpConfirmationService(1000);
    const t0 = 1_700_000_000_000;
    const hash = hashCanonicalPayload({ a: 1 });
    const { token } = store.issueToken({
      action: 'nfse_issue',
      tenantId: 'tenant-1',
      actorId: 'user-1',
      targetRef: 'comp-1',
      payloadHash: hash,
      nowMs: t0,
    });

    expect(() =>
      store.consumeOrReplay({
        token,
        action: 'nfse_issue',
        tenantId: 'tenant-1',
        actorId: 'user-1',
        targetRef: 'comp-1',
        payloadHash: hash,
        nowMs: t0 + 1001,
      }),
    ).toThrow(/expirado/);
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

  it('repeating the exact confirmation replays idempotently without double-issuing or double-cancelling', async () => {
    const emit = jest.fn().mockResolvedValue({
      kind: 'invoice',
      invoice: { id: 'inv-1', accessKey: 'key-1', status: 'queued' },
    });
    const store = new McpConfirmationService();
    const issueHandler = createNfseIssueHandler({ emit }, undefined, store);

    const p1 = (await issueHandler(baseIssue, ctx)) as { confirmation_token: string };
    const r1 = await issueHandler({ ...baseIssue, confirmation_token: p1.confirmation_token }, ctx);
    const r2 = await issueHandler({ ...baseIssue, confirmation_token: p1.confirmation_token }, ctx);

    expect(emit).toHaveBeenCalledTimes(1);
    expect(r2).toEqual(r1);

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

  it('single-use token cannot be reused without recorded result', () => {
    const store = new McpConfirmationService();
    const hash = hashCanonicalPayload({ a: 1 });
    const { token } = store.issueToken({
      action: 'nfse_cancel',
      tenantId: 't1',
      actorId: 'u1',
      targetRef: 'inv1',
      payloadHash: hash,
    });
    expect(
      store.consumeOrReplay({
        token,
        action: 'nfse_cancel',
        tenantId: 't1',
        actorId: 'u1',
        targetRef: 'inv1',
        payloadHash: hash,
      }),
    ).toEqual({ kind: 'proceed' });
    expect(() =>
      store.consumeOrReplay({
        token,
        action: 'nfse_cancel',
        tenantId: 't1',
        actorId: 'u1',
        targetRef: 'inv1',
        payloadHash: hash,
      }),
    ).toThrow(/já foi utilizado/);
  });
});
