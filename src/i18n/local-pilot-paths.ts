import { localPilotOrigin } from '@/lib/local-pilot';
import { matchClientsPath } from './client-paths';
import { routing } from './routing';

export const LOCAL_PILOT_PATH_HEADER = 'x-kayas-local-pilot-path';

/** Accept an internal CRM destination, keeping its filters through the local automatic sign-in. */
export function localPilotLoginDestination(value: unknown, locale: string): string | undefined {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return;
  if (!routing.locales.some((allowed) => allowed === locale)) return;
  const pathname = value.split('?', 1)[0]!;
  if (/\\|%2f|%5c/i.test(pathname)) return;

  const url = URL.parse(value, localPilotOrigin);
  if (!url || url.origin !== localPilotOrigin || url.hash || url.pathname !== pathname) return;
  const clients = matchClientsPath(pathname);
  const prefix = `/${locale}`;
  if (!(clients?.unprefixed && !clients.legacy && locale === 'fr')) {
    if (pathname !== prefix && !pathname.startsWith(`${prefix}/`)) return;
    const section = pathname.slice(prefix.length + 1).split('/', 1)[0] ?? '';
    if (/^(?:login|enrol|driver|api|portal)$/i.test(section)) return;
  }

  if (url.searchParams.has('_rsc')) url.searchParams.delete('_rsc');
  return pathname + url.search;
}
