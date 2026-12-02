import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { AuthContextService } from '../auth/application/auth-context.service';
import { McpAuthGuard } from './mcp-auth.guard';

function ctxWithHeaders(headers: Record<string, string>): {
  ctx: ExecutionContext;
  req: Record<string, unknown>;
  resHeaders: Record<string, string>;
} {
  const req: Record<string, unknown> = { headers, protocol: 'https', get: () => 'api.fiscal.conceitotecnologia.com' };
  const resHeaders: Record<string, string> = {};
  const res = { setHeader: (k: string, v: string) => { resHeaders[k] = v; } };
  const ctx = {
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
  } as unknown as ExecutionContext;
  return { ctx, req, resHeaders };
}

describe('McpAuthGuard', () => {
  const authContextService = new AuthContextService();
  const urls = { resourceMetadataUrl: () => 'https://api.example/.well-known/oauth-protected-resource' } as never;

  it('authenticates via X-API-Key header and attaches API key scopes', async () => {
    const validate = jest.fn().mockResolvedValue({
      id: 'k1',
      tenantId: 't1',
      environment: 'test',
      scope: 'nfse:ler',
      scopes: ['nfse:ler', 'clientes:ler'],
    });
    const touchLastUsed = jest.fn().mockResolvedValue(undefined);
    const mcpAuth = { validateAccessToken: jest.fn() } as never;
    const guard = new McpAuthGuard(mcpAuth, urls, { validate, touchLastUsed } as never, authContextService);

    const { ctx, req } = ctxWithHeaders({ 'x-api-key': 'cf_test_123' });
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(validate).toHaveBeenCalledWith('cf_test_123');
    expect(req.authContext).toMatchObject({
      principalType: 'api_key',
      tenantId: 't1',
      executionEnvironment: 'test',
      apiKeyScopes: ['nfse:ler', 'clientes:ler'],
    });
  });

  it('authenticates via Authorization: Bearer <api_key>', async () => {
    const validate = jest.fn().mockResolvedValue({
      id: 'k2',
      tenantId: 't2',
      environment: 'live',
      scope: 'nfse:emitir',
      scopes: ['nfse:emitir'],
    });
    const touchLastUsed = jest.fn().mockResolvedValue(undefined);
    const mcpAuth = { validateAccessToken: jest.fn() } as never;
    const guard = new McpAuthGuard(mcpAuth, urls, { validate, touchLastUsed } as never, authContextService);

    for (const token of ['cf_live_abc', 'corvo_live_abc']) {
      const { ctx, req } = ctxWithHeaders({ authorization: `Bearer ${token}` });
      await expect(guard.canActivate(ctx)).resolves.toBe(true);
      expect(validate).toHaveBeenCalledWith(token);
      expect(req.authContext).toMatchObject({
        principalType: 'api_key',
        tenantId: 't2',
        executionEnvironment: 'live',
      });
    }
  });

  it('falls back to OAuth JWT for non-API-key Bearer tokens and sets WWW-Authenticate on missing auth', async () => {
    const validateAccessToken = jest.fn().mockResolvedValue({
      sub: 'user-1',
      tenant_id: 't1',
      scopes: ['nfse:read'],
      environment: 'test',
    });
    const guard = new McpAuthGuard({ validateAccessToken } as never, urls);

    const oauth = ctxWithHeaders({ authorization: 'Bearer eyJhbGciOi.payload.sig' });
    await expect(guard.canActivate(oauth.ctx)).resolves.toBe(true);
    expect(validateAccessToken).toHaveBeenCalledWith('eyJhbGciOi.payload.sig');

    const unauth = ctxWithHeaders({});
    await expect(guard.canActivate(unauth.ctx)).rejects.toThrow(UnauthorizedException);
    expect(unauth.resHeaders['WWW-Authenticate']).toContain('Bearer resource_metadata=');
  });
});
