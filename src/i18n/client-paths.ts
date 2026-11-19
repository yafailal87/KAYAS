/** Clients keep French at the root and use a locale prefix for the right-to-left screens. */
export function clientsHref(locale: string, clientId?: string) {
  return `${locale === 'fr' ? '' : `/${locale}`}/clients${clientId ? `/${clientId}` : ''}`;
}

/** Accept the public paths and the older master-data paths for redirects. */
export function matchClientsPath(pathname: string) {
  const match = /^\/(?:(fr|ar|ary)\/)?(master-data\/)?clients(?:\/([^/]+))?\/?$/.exec(pathname);
  if (!match) return;
  const [, prefix, legacy, id] = match;
  return { locale: prefix ?? 'fr', unprefixed: !prefix, legacy: !!legacy, id };
}

export const CLIENT_PATH_HEADER = 'x-kayas-client-path';

/** Only a same-site clients path can be used as the demo login destination. */
export function clientLoginDestination(value: unknown, locale: string): string | undefined {
  if (typeof value !== 'string' || !value.startsWith('/')) return;
  const base = 'https://kayas.invalid';
  const url = URL.parse(value, base);
  if (!url || url.origin !== base) return;
  const match = matchClientsPath(url.pathname);
  if (match) return clientsHref(locale, match.id) + url.search;
}
