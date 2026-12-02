export const DEFAULT_APP_ORIGIN = 'http://localhost:3000';
export const DEFAULT_API_ORIGIN = 'http://localhost:3001';
export const SUPPORT_EMAIL_PLACEHOLDER = 'contato@SEU-DOMINIO';

/**
 * Single source of truth for public application URLs and contact email in `api/`.
 * Reads `APP_URL` / `PUBLIC_SITE_URL` and `PUBLIC_API_URL` / `API_URL` from the
 * environment with a single development fallback.
 */
export function getAppOrigin(
  env: NodeJS.ProcessEnv = process.env,
): string {
  const raw = env.APP_URL?.trim() || env.PUBLIC_SITE_URL?.trim();
  if (!raw) return DEFAULT_APP_ORIGIN;
  return raw.replace(/\/+$/, '').replace(/\/app$/, '');
}

export function getAppUrl(env: NodeJS.ProcessEnv = process.env): string {
  return `${getAppOrigin(env)}/app`;
}

export function getApiOrigin(
  env: NodeJS.ProcessEnv = process.env,
): string {
  const raw = env.PUBLIC_API_URL?.trim() || env.API_URL?.trim();
  if (!raw) return DEFAULT_API_ORIGIN;
  return raw.replace(/\/+$/, '').replace(/\/v1$/, '');
}

export function getSupportEmail(
  env: NodeJS.ProcessEnv = process.env,
): string {
  return env.SUPPORT_EMAIL?.trim() || SUPPORT_EMAIL_PLACEHOLDER;
}

export function getLogoUrl(env: NodeJS.ProcessEnv = process.env): string {
  return `${getAppOrigin(env)}/icon-192.png`;
}
