import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  DEFAULT_API_ORIGIN,
  DEFAULT_APP_ORIGIN,
  SUPPORT_EMAIL_PLACEHOLDER,
  getApiOrigin,
  getAppOrigin,
  getAppUrl,
  getLogoUrl,
  getSupportEmail,
} from './domain.config';

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

describe('domain.config (single source of truth)', () => {
  it('uses localhost development defaults when env vars are unset', () => {
    expect(getAppOrigin({})).toBe(DEFAULT_APP_ORIGIN);
    expect(getAppUrl({})).toBe(`${DEFAULT_APP_ORIGIN}/app`);
    expect(getApiOrigin({})).toBe(DEFAULT_API_ORIGIN);
    expect(getLogoUrl({})).toBe(`${DEFAULT_APP_ORIGIN}/icon-192.png`);
    expect(getSupportEmail({})).toBe(SUPPORT_EMAIL_PLACEHOLDER);
  });

  it('reads APP_URL / PUBLIC_API_URL / SUPPORT_EMAIL and normalizes trailing paths', () => {
    const env = {
      APP_URL: 'https://fiscal.chatagentai.example/app/',
      PUBLIC_API_URL: 'https://api.fiscal.chatagentai.example/v1/',
      SUPPORT_EMAIL: 'suporte@chatagentai.example',
    };
    expect(getAppOrigin(env)).toBe('https://fiscal.chatagentai.example');
    expect(getAppUrl(env)).toBe('https://fiscal.chatagentai.example/app');
    expect(getApiOrigin(env)).toBe('https://api.fiscal.chatagentai.example');
    expect(getLogoUrl(env)).toBe('https://fiscal.chatagentai.example/icon-192.png');
    expect(getSupportEmail(env)).toBe('suporte@chatagentai.example');
  });

  it('has zero hardcoded conceitotecnologia.com literals in api/src', () => {
    const srcRoot = join(__dirname, '..', '..');
    const offenders = walk(srcRoot)
      .filter((f) => f.endsWith('.ts') && !f.endsWith('domain.config.spec.ts'))
      .filter((f) => /conceitotecnologia\.com/i.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
