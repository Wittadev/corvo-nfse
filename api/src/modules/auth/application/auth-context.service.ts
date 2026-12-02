import { Inject, Injectable, Optional } from '@nestjs/common';
import { AuthContext } from '../auth-context';
import {
  ApiKeyEnvironment,
  ApiKeyScope,
  GranularApiKeyScope,
  normalizeApiKeyScopes,
  translateLegacyScope,
} from '../domain/api-key';
import {
  TenantAccessDeniedError,
  TenantMembershipInactiveError,
  TenantMembershipNotFoundError,
} from '../domain/errors';
import {
  TenantPermission,
  permissionsForTenantRole,
} from '../domain/permission';
import { ITenantMembershipRepository } from '../domain/tenant-membership.repository';
import { AuthContextCacheService } from './auth-context-cache.service';

@Injectable()
export class AuthContextService {
  private readonly inFlightContexts = new Map<string, Promise<AuthContext>>();
  constructor(
    @Inject(ITenantMembershipRepository)
    private readonly membershipRepository: ITenantMembershipRepository,
    @Optional() private readonly contextCache?: AuthContextCacheService,
  ) {}

  async buildForAuthUser(
    authUserId: string,
    productKey: string,
    activeTenantId?: string,
  ): Promise<AuthContext> {
    const key = `${authUserId}:${productKey}:${activeTenantId ?? 'default'}`;
    const existing = this.inFlightContexts.get(key);
    if (existing) return existing;

    const context = this.resolveAuthUserContext(
      authUserId,
      productKey,
      activeTenantId,
    );
    this.inFlightContexts.set(key, context);
    try {
      return await context;
    } finally {
      this.inFlightContexts.delete(key);
    }
  }

  private async resolveAuthUserContext(
    authUserId: string,
    productKey: string,
    activeTenantId?: string,
  ): Promise<AuthContext> {
    const cached = await this.contextCache?.get(
      authUserId,
      productKey,
      activeTenantId,
    );
    if (cached) return cached;

    const memberships =
      await this.membershipRepository.listActiveWithEstablishmentByAuthUserAndProduct(
        authUserId,
        productKey,
      );
    const selected = activeTenantId
      ? memberships.find((membership) => membership.tenantId === activeTenantId)
      : (memberships.find((membership) => membership.tenantId === authUserId) ??
        memberships[0]);

    if (!selected) {
      if (activeTenantId) {
        throw new TenantAccessDeniedError();
      }
      throw new TenantMembershipNotFoundError();
    }
    if (!selected.isActive) {
      throw new TenantMembershipInactiveError();
    }

    const context: AuthContext = {
      principalType: 'tenant_member',
      authUserId,
      productKey,
      userId: selected.id,
      tenantId: selected.tenantId,
      activeTenantId: selected.tenantId,
      role: selected.role,
      contextType: 'tenant',
      platformRole: null,
      platformPermissions: [],
      permissions: permissionsForTenantRole(selected.role),
      isPlatformAdmin: false,
      availableTenants: memberships.map((membership) => ({
        tenantId: membership.tenantId,
        membershipId: membership.id,
        role: membership.role,
        establishmentName: membership.establishmentName,
      })),
      membershipId: selected.id,
      membershipStatus: 'active',
    };
    await this.contextCache?.set(
      authUserId,
      productKey,
      activeTenantId,
      context,
    );
    return context;
  }

  /**
   * Build an {@link AuthContext} for an API-key-authenticated request.
   *
   * API keys are not tied to a specific user or product; the context is
   * constructed purely from the tenant and scope attached to the key.
   */
  buildForApiKey(
    tenantId: string,
    scopeOrScopes: ApiKeyScope | readonly ApiKeyScope[],
    environment: ApiKeyEnvironment = 'live',
  ): AuthContext {
    const apiKeyScopes = Array.isArray(scopeOrScopes)
      ? normalizeApiKeyScopes(scopeOrScopes)
      : [scopeOrScopes as ApiKeyScope];
    const permissions = permissionsForApiKeyScopes(apiKeyScopes);
    return {
      principalType: 'api_key',
      authUserId: 'api-key',
      productKey: 'api-key',
      userId: 'api-key',
      tenantId,
      activeTenantId: tenantId,
      role: 'admin',
      contextType: 'tenant',
      platformRole: null,
      platformPermissions: [],
      permissions,
      isPlatformAdmin: false,
      membershipStatus: 'active',
      apiKeyScopes,
      apiKeyEnvironment: environment,
    };
  }
}

const FULL_ACCESS_PERMISSIONS: TenantPermission[] = [
  'credits.view',
  'credits.manage',
  'webhooks.view',
  'webhooks.manage',
  'integrations.view',
  'integrations.manage',
  'api_keys.manage',
  'settings.manage',
  'billing.view',
  'billing.manage',
  'nfse.companies.view',
  'nfse.companies.manage',
  'nfse.certificates.view',
  'nfse.certificates.manage',
  'nfse.invoices.view',
  'nfse.invoices.issue',
  'nfse.invoices.cancel',
  'nfse.customers.view',
  'nfse.customers.manage',
  'nfe.documents.view',
  'nfe.documents.issue',
  'nfe.documents.manage',
];

const GRANULAR_SCOPE_PERMISSIONS: Record<
  GranularApiKeyScope,
  readonly TenantPermission[]
> = {
  'nfse:emitir': ['nfse.invoices.issue', 'nfe.documents.issue'],
  'nfse:ler': [
    'nfse.invoices.view',
    'nfe.documents.view',
    'nfse.companies.view',
    'nfse.certificates.view',
  ],
  'nfse:cancelar': ['nfse.invoices.cancel', 'nfe.documents.manage'],
  'clientes:ler': ['nfse.customers.view'],
  'clientes:escrever': ['nfse.customers.view', 'nfse.customers.manage'],
  'webhooks:gerenciar': ['webhooks.view', 'webhooks.manage'],
};

export function permissionsForApiKeyScopes(
  scopes: readonly ApiKeyScope[],
): TenantPermission[] {
  const set = new Set<TenantPermission>();
  for (const scope of scopes) {
    for (const perm of permissionsForApiKeyScope(scope)) {
      set.add(perm);
    }
  }
  return [...set];
}

export function permissionsForApiKeyScope(
  scope: ApiKeyScope,
): TenantPermission[] {
  if (scope === 'full_access') return [...FULL_ACCESS_PERMISSIONS];
  // Legacy invoices_view / invoices_read_write keep exact historical permission sets.
  if (scope === 'invoices_view') return ['nfse.invoices.view', 'nfe.documents.view'];
  const translated = translateLegacyScope(scope);
  const set = new Set<TenantPermission>();
  for (const s of translated) {
    if (s === 'full_access') return [...FULL_ACCESS_PERMISSIONS];
    for (const perm of GRANULAR_SCOPE_PERMISSIONS[s] ?? []) {
      set.add(perm);
    }
  }
  if (scope === 'invoices_read_write') {
    set.add('webhooks.view');
  }
  return [...set];
}
