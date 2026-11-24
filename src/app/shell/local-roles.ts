import 'server-only';
import { readFile } from 'node:fs/promises';
import { localPilotEnabled } from '@/lib/local-pilot';
import { getEnv } from '@/lib/server-env';

export function localRoleOrigin(): URL | null {
  if (process.env.NODE_ENV !== 'development' || !process.env.KAYAS_LOCAL_ROLE_FILE) return null;
  const env = getEnv();
  const url = new URL(env.APP_BASE_URL);
  if (localPilotEnabled()) return url;
  return env.APP_ENV === 'training' &&
    env.TRAINING_MODE &&
    !env.REAL_DATA &&
    !env.STAGING_PROFILE &&
    url.protocol === 'http:' &&
    url.hostname === 'localhost'
    ? url
    : null;
}

export async function localRoleAccounts() {
  if (!localRoleOrigin()) return [];
  const source = await readFile(process.env.KAYAS_LOCAL_ROLE_FILE!, 'utf8');
  const entries = source.matchAll(
    /^([^\n]+) \(([a-z_]+)\)\n  (e-mail|code)\s*:\s*([^\n]+)\n  (?:mot de passe|PIN)\s*:\s*([^\n]+)/gm,
  );
  const accounts = Array.from(entries, ([, label, role, kind, login, secret]) => ({
    label: label!,
    role: role!,
    field: kind === 'code',
    login: login!,
    secret: secret!,
  }));
  return localPilotEnabled() ? accounts.filter(({ role, field }) => role === 'owner' && !field) : accounts;
}

export async function localRoleMenu(email?: string) {
  const accounts = await localRoleAccounts();
  const selected = accounts.findIndex(({ field, login }) => !field && login === email);
  return {
    options: accounts.map(({ label }, index) => ({ label, index })),
    current: selected < 0 ? undefined : selected,
  };
}
