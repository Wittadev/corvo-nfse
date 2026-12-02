import 'reflect-metadata';
import type { AuthContext } from '@/modules/auth/auth-context';
import { createNfseIssueHandler } from './nfse-issue.tool';

const context = {
  tenantId: 'tenant-1',
  executionEnvironment: 'test',
} as AuthContext;
const input = {
  company_id: '09947127-2702-4f6d-9da8-cb463608d812',
  amount: 10,
};
const HINT =
  ' Sem créditos: use credits_purchase para gerar uma cobrança (Pix ou cartão) e payment_status para acompanhar.';

async function runConfirmed(
  handler: ReturnType<typeof createNfseIssueHandler>,
  raw: Record<string, unknown>,
) {
  const preview = (await handler(raw, context)) as { confirmation_token: string };
  return handler({ ...raw, confirmation_token: preview.confirmation_token }, context);
}

describe('nfse_issue out of credits', () => {
  it('suggests credits_purchase when credits run out', async () => {
    for (const name of ['InsufficientCreditsError', 'QuotaExceededError']) {
      const error = Object.assign(new Error('No credits'), { name });
      const emit = jest.fn().mockRejectedValue(error);
      const failure = await runConfirmed(
        createNfseIssueHandler({ emit }),
        input,
      ).catch((e: Error) => e);
      expect((failure as Error).message).toBe(`No credits${HINT}`);
    }
  });

  it('does not touch other errors', async () => {
    const emit = jest.fn().mockRejectedValue(new Error('Company not found'));
    await expect(
      runConfirmed(createNfseIssueHandler({ emit }), input),
    ).rejects.toThrow(/^Company not found$/);
  });

  it('does not suggest a purchase when self-hosted', async () => {
    jest.resetModules();
    jest.doMock('@/shared/deployment-mode', () => ({ IS_SELF_HOSTED: true }));
    const tool =
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('./nfse-issue.tool') as typeof import('./nfse-issue.tool');
    const error = Object.assign(new Error('No credits'), {
      name: 'InsufficientCreditsError',
    });
    const emit = jest.fn().mockRejectedValue(error);
    const handler = tool.createNfseIssueHandler({ emit });
    const preview = (await handler(input, context)) as { confirmation_token: string };
    await expect(
      handler({ ...input, confirmation_token: preview.confirmation_token }, context),
    ).rejects.toThrow(/^No credits$/);
    jest.dontMock('@/shared/deployment-mode');
  });
});
