import type { TenantPermission } from './permission';

export type ApiKeyEnvironment = 'live' | 'test';

export const GRANULAR_API_KEY_SCOPES = [
  'nfse:emitir',
  'nfse:ler',
  'nfse:cancelar',
  'clientes:ler',
  'clientes:escrever',
  'webhooks:gerenciar',
] as const;

export const LEGACY_API_KEY_SCOPES = [
  'full_access',
  'invoices_issue',
  'invoices_view',
  'invoices_read_write',
] as const;

export const ALL_API_KEY_SCOPES = [
  ...GRANULAR_API_KEY_SCOPES,
  ...LEGACY_API_KEY_SCOPES,
] as const;

export type GranularApiKeyScope = (typeof GRANULAR_API_KEY_SCOPES)[number];
export type LegacyApiKeyScope = (typeof LEGACY_API_KEY_SCOPES)[number];
export type ApiKeyScope = (typeof ALL_API_KEY_SCOPES)[number];

const LEGACY_SCOPE_TRANSLATION: Record<
  Exclude<LegacyApiKeyScope, 'full_access'>,
  readonly GranularApiKeyScope[]
> = {
  invoices_issue: ['nfse:emitir'],
  invoices_view: ['nfse:ler'],
  invoices_read_write: [
    'nfse:ler',
    'nfse:emitir',
    'nfse:cancelar',
    'clientes:ler',
    'clientes:escrever',
  ],
};

/** Translates legacy `invoices_*` scopes into the new granular scopes. */
export function translateLegacyScope(
  scope: ApiKeyScope,
): readonly (GranularApiKeyScope | 'full_access')[] {
  if (scope === 'full_access') return ['full_access'];
  if (scope in LEGACY_SCOPE_TRANSLATION) {
    return LEGACY_SCOPE_TRANSLATION[
      scope as Exclude<LegacyApiKeyScope, 'full_access'>
    ];
  }
  return [scope as GranularApiKeyScope];
}

const PERMISSION_TO_SCOPE: Partial<Record<TenantPermission, GranularApiKeyScope>> = {
  'nfse.invoices.issue': 'nfse:emitir',
  'nfe.documents.issue': 'nfse:emitir',
  'nfse.invoices.view': 'nfse:ler',
  'nfe.documents.view': 'nfse:ler',
  'nfse.companies.view': 'nfse:ler',
  'nfse.certificates.view': 'nfse:ler',
  'nfse.invoices.cancel': 'nfse:cancelar',
  'nfe.documents.manage': 'nfse:cancelar',
  'nfse.customers.view': 'clientes:ler',
  'nfse.customers.manage': 'clientes:escrever',
  'webhooks.view': 'webhooks:gerenciar',
  'webhooks.manage': 'webhooks:gerenciar',
};

/** Maps a route's required TenantPermission to the public API key scope name. */
export function requiredScopeForPermission(
  permission: TenantPermission,
): string {
  return PERMISSION_TO_SCOPE[permission] ?? permission;
}

export function normalizeApiKeyScopes(
  scopes?: readonly ApiKeyScope[],
  fallback?: ApiKeyScope,
): ApiKeyScope[] {
  const list = scopes && scopes.length > 0 ? scopes : fallback ? [fallback] : [];
  return [...new Set(list)];
}

export type ApiKey = {
  id: string;
  tenantId: string;
  name: string;
  environment: ApiKeyEnvironment;
  keyPrefix: string;
  keyHash: string;
  scope: ApiKeyScope;
  scopes?: ApiKeyScope[];
  /** Member who created the key; null for keys made before this was recorded. */
  createdByUserId?: string;
  expiresAt?: Date;
  lastUsedAt?: Date;
  createdAt: Date;
};

export function isTestKey(key: ApiKey): boolean {
  return key.environment === 'test';
}

export function isLiveKey(key: ApiKey): boolean {
  return key.environment === 'live';
}
