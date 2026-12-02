import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RoutePermissionService } from './application/route-permission.service';
import {
  permissionsForApiKeyScope,
  permissionsForApiKeyScopes,
} from './application/auth-context.service';
import { PermissionGuard } from './permission.guard';
import {
  PERMISSION_DENIED_AS,
  REQUIRED_TENANT_PERMISSION,
} from './require-permission.decorator';

function createContext(request: unknown): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => function handler() {},
    getClass: () => class TestController {},
  } as unknown as ExecutionContext;
}

describe('PermissionGuard', () => {
  it('rejects missing auth context', () => {
    const guard = new PermissionGuard(
      new Reflector(),
      new RoutePermissionService(),
    );

    expect(() => guard.canActivate(createContext({}))).toThrow(
      UnauthorizedException,
    );
  });

  it('allows route without required permission metadata', () => {
    const guard = new PermissionGuard(
      new Reflector(),
      new RoutePermissionService(),
    );

    expect(
      guard.canActivate(
        createContext({
          authContext: {
            authUserId: 'auth-user-1',
            userId: 'membership-1',
            tenantId: 'tenant-1',
            activeTenantId: 'tenant-1',
            role: 'professional',
            permissions: [],
            isPlatformAdmin: false,
          },
        }),
      ),
    ).toBe(true);
  });

  it('rejects route when permission is missing', () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) =>
        key === REQUIRED_TENANT_PERMISSION ? 'financial.manage' : false,
      ),
    } as unknown as Reflector;
    const guard = new PermissionGuard(reflector, new RoutePermissionService());

    expect(() =>
      guard.canActivate(
        createContext({
          authContext: {
            authUserId: 'auth-user-1',
            userId: 'membership-1',
            tenantId: 'tenant-1',
            activeTenantId: 'tenant-1',
            role: 'professional',
            permissions: [],
            isPlatformAdmin: false,
          },
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('allows route when any required permission is present', () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) =>
        key === REQUIRED_TENANT_PERMISSION
          ? ['financial.commissions.manage', 'financial.commissions.view.own']
          : false,
      ),
    } as unknown as Reflector;
    const guard = new PermissionGuard(reflector, new RoutePermissionService());

    expect(
      guard.canActivate(
        createContext({
          authContext: {
            authUserId: 'auth-user-1',
            userId: 'membership-1',
            tenantId: 'tenant-1',
            activeTenantId: 'tenant-1',
            role: 'professional',
            permissions: ['financial.commissions.view.own'],
            isPlatformAdmin: false,
          },
        }),
      ),
    ).toBe(true);
  });

  it('does not grant an API key the tenant-admin bypass', () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) =>
        key === REQUIRED_TENANT_PERMISSION ? 'webhooks.manage' : false,
      ),
    } as unknown as Reflector;
    const guard = new PermissionGuard(reflector, new RoutePermissionService());

    expect(() =>
      guard.canActivate(
        createContext({
          authContext: {
            authUserId: 'api-key',
            userId: 'api-key',
            tenantId: 'tenant-1',
            activeTenantId: 'tenant-1',
            role: 'admin',
            principalType: 'api_key',
            permissions: ['messages.view'],
            isPlatformAdmin: false,
          },
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('grants every tenant permission to a human admin', () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) =>
        key === REQUIRED_TENANT_PERMISSION ? 'billing.manage' : false,
      ),
    } as unknown as Reflector;
    const guard = new PermissionGuard(reflector, new RoutePermissionService());

    expect(
      guard.canActivate(
        createContext({
          authContext: {
            authUserId: 'auth-user-1',
            userId: 'membership-1',
            tenantId: 'tenant-1',
            activeTenantId: 'tenant-1',
            role: 'admin',
            principalType: 'tenant_member',
            permissions: [],
            isPlatformAdmin: false,
          },
        }),
      ),
    ).toBe(true);
  });

  it('returns 403 insufficient_scope with the required granular scope for API keys', () => {
    const cases: Array<[string, string | undefined, string]> = [
      ['nfse.invoices.cancel', undefined, 'nfse:cancelar'],
      ['nfse.invoices.issue', undefined, 'nfse:emitir'],
      ['nfse.invoices.view', undefined, 'nfse:ler'],
      ['nfse.customers.view', undefined, 'clientes:ler'],
      ['nfse.customers.manage', undefined, 'clientes:escrever'],
      ['webhooks.manage', undefined, 'webhooks:gerenciar'],
      ['nfe.documents.manage', 'nfse.invoices.cancel', 'nfse:cancelar'],
    ];

    for (const [perm, deniedAs, expectedScope] of cases) {
      const reflector = {
        getAllAndOverride: jest.fn((key: string) => {
          if (key === REQUIRED_TENANT_PERMISSION) return perm;
          if (key === PERMISSION_DENIED_AS) return deniedAs;
          return false;
        }),
      } as unknown as Reflector;
      const guard = new PermissionGuard(reflector, new RoutePermissionService());

      try {
        guard.canActivate(
          createContext({
            authContext: {
              authUserId: 'api-key',
              userId: 'api-key',
              tenantId: 'tenant-1',
              activeTenantId: 'tenant-1',
              role: 'admin',
              principalType: 'api_key',
              permissions: [],
              isPlatformAdmin: false,
            },
          }),
        );
        throw new Error('Expected ForbiddenException');
      } catch (err) {
        expect(err).toBeInstanceOf(ForbiddenException);
        expect((err as ForbiddenException).getResponse()).toEqual({
          error: 'insufficient_scope',
          required: expectedScope,
        });
      }
    }
  });

  it('allows API key routes matching each granular scope and translated legacy scopes', () => {
    const check = (
      scope: Parameters<typeof permissionsForApiKeyScope>[0],
      required: string,
    ) => {
      const reflector = {
        getAllAndOverride: jest.fn((key: string) =>
          key === REQUIRED_TENANT_PERMISSION ? required : false,
        ),
      } as unknown as Reflector;
      const guard = new PermissionGuard(reflector, new RoutePermissionService());
      return guard.canActivate(
        createContext({
          authContext: {
            authUserId: 'api-key',
            userId: 'api-key',
            tenantId: 'tenant-1',
            activeTenantId: 'tenant-1',
            role: 'admin',
            principalType: 'api_key',
            permissions: permissionsForApiKeyScope(scope),
            isPlatformAdmin: false,
          },
        }),
      );
    };

    expect(check('nfse:emitir', 'nfse.invoices.issue')).toBe(true);
    expect(check('nfse:ler', 'nfse.invoices.view')).toBe(true);
    expect(check('nfse:cancelar', 'nfse.invoices.cancel')).toBe(true);
    expect(check('clientes:ler', 'nfse.customers.view')).toBe(true);
    expect(check('clientes:escrever', 'nfse.customers.manage')).toBe(true);
    expect(check('webhooks:gerenciar', 'webhooks.manage')).toBe(true);
    expect(check('invoices_issue', 'nfse.invoices.issue')).toBe(true);
    expect(check('invoices_view', 'nfse.invoices.view')).toBe(true);
    expect(check('invoices_read_write', 'nfse.invoices.cancel')).toBe(true);
    expect(check('full_access', 'webhooks.manage')).toBe(true);
  });

  it('grants union of permissions when an API key has multiple scopes and denies missing ones', () => {
    const perms = permissionsForApiKeyScopes(['nfse:ler', 'nfse:emitir']);
    const check = (required: string) => {
      const reflector = {
        getAllAndOverride: jest.fn((key: string) =>
          key === REQUIRED_TENANT_PERMISSION ? required : false,
        ),
      } as unknown as Reflector;
      const guard = new PermissionGuard(reflector, new RoutePermissionService());
      return guard.canActivate(
        createContext({
          authContext: {
            authUserId: 'api-key',
            userId: 'api-key',
            tenantId: 'tenant-1',
            activeTenantId: 'tenant-1',
            role: 'admin',
            principalType: 'api_key',
            permissions: perms,
            isPlatformAdmin: false,
          },
        }),
      );
    };

    expect(check('nfse.invoices.view')).toBe(true);
    expect(check('nfse.invoices.issue')).toBe(true);
    expect(() => check('nfse.invoices.cancel')).toThrow(ForbiddenException);
  });
});
