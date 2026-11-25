import { NextRequest, NextResponse } from 'next/server';
import createMiddleware from 'next-intl/middleware';
import { CLIENT_PATH_HEADER, clientsHref, matchClientsPath } from './i18n/client-paths';
import { LOCAL_PILOT_PATH_HEADER } from './i18n/local-pilot-paths';
import { routing } from './i18n/routing';
import { firstBootAllows } from './lib/first-boot';
import {
  isPublicEditorMutation,
  kayasPublicArchiveEnabled,
  kayasPublicEditorEnabled,
  publicArchiveAllows,
  publicEditorAllows,
  PUBLIC_EDITOR_MUTATION_HEADER,
} from './lib/kayas-archive-profile';
import { localPilotEnabled, localPilotHost } from './lib/local-pilot';
import { contentSecurityPolicy, newNonce, securityHeaders } from './lib/security-headers';

const handleI18nRouting = createMiddleware(routing);
const handleUnprefixedFrench = createMiddleware({
  ...routing,
  localePrefix: 'as-needed',
  localeDetection: false,
});

/**
 * Every page and API request: security headers (AC-SEC-13). Pages also get a per-request CSP nonce, passed to Next.js
 * through the request headers (next-intl forwards them) so its own scripts carry it.
 */
export default function proxy(request: NextRequest) {
  // TLS ends at the reverse proxy in deployment, so the public origin decides, not the request protocol.
  const https = (process.env.APP_BASE_URL ?? '').startsWith('https://');
  const fixed = securityHeaders({ https });
  const path = request.nextUrl.pathname;
  const asset = /\.[a-zA-Z0-9]+$/.test(path);

  const publicEditor = kayasPublicEditorEnabled();
  const publicMutation =
    publicEditor && isPublicEditorMutation(request.method, path, request.headers, process.env.APP_BASE_URL);
  if (kayasPublicArchiveEnabled() || publicEditor) {
    const staticAsset =
      asset && (path === '/app.webmanifest' || /^\/(?:brand|fonts|icons)\/[a-zA-Z0-9_./-]+$/.test(path));
    const allowed = publicEditor ? publicEditorAllows : publicArchiveAllows;
    if (!publicMutation && !allowed(request.method, path)) {
      if (staticAsset && (request.method === 'GET' || request.method === 'HEAD')) {
        return NextResponse.next();
      }
      const refused = new NextResponse(null, { status: 404, headers: { 'cache-control': 'no-store' } });
      for (const [name, value] of Object.entries(fixed)) refused.headers.set(name, value);
      return refused;
    }
  } else if (asset) {
    return NextResponse.next();
  }

  const pilot = localPilotEnabled();
  if (pilot) {
    const forwardedHost = request.headers.get('x-forwarded-host');
    if (
      request.headers.get('host') !== localPilotHost ||
      (forwardedHost && forwardedHost !== localPilotHost)
    ) {
      const refused = new NextResponse(null, { status: 404, headers: { 'cache-control': 'no-store' } });
      for (const [name, value] of Object.entries(fixed)) refused.headers.set(name, value);
      return refused;
    }
  }

  // C2: the protected first start serves only the set-up paths; the server itself refuses to start in this mode next to real records.
  if (process.env.FIRST_BOOT === 'true' && !firstBootAllows(request.nextUrl.pathname)) {
    const refused = new NextResponse('Service en cours de première installation.', {
      status: 503,
      headers: { 'cache-control': 'no-store', 'retry-after': '3600' },
    });
    for (const [name, value] of Object.entries(fixed)) refused.headers.set(name, value);
    return refused;
  }

  if (request.nextUrl.pathname.startsWith('/api/')) {
    const response = NextResponse.next();
    response.headers.set('Content-Security-Policy', contentSecurityPolicy({ api: true }));
    for (const [name, value] of Object.entries(fixed)) response.headers.set(name, value);
    return response;
  }

  const nonce = newNonce();
  const csp = contentSecurityPolicy({ nonce, dev: process.env.NODE_ENV === 'development', https });
  const headers = new Headers(request.headers);
  headers.delete(PUBLIC_EDITOR_MUTATION_HEADER);
  if (publicMutation) headers.set(PUBLIC_EDITOR_MUTATION_HEADER, 'true');
  headers.set('x-nonce', nonce);
  headers.set('Content-Security-Policy', csp);

  headers.delete(LOCAL_PILOT_PATH_HEADER);
  if (pilot && request.method === 'GET') {
    headers.set(LOCAL_PILOT_PATH_HEADER, request.nextUrl.pathname + request.nextUrl.search);
  }
  headers.delete(CLIENT_PATH_HEADER);
  const clients = matchClientsPath(request.nextUrl.pathname);
  if (clients) headers.set(CLIENT_PATH_HEADER, request.nextUrl.pathname + request.nextUrl.search);
  const handleRouting = clients?.unprefixed ? handleUnprefixedFrench : handleI18nRouting;
  let response: NextResponse;
  if (clients?.legacy) {
    const target = request.nextUrl.clone();
    target.pathname = clientsHref(clients.locale, clients.id);
    response = NextResponse.redirect(target);
  } else {
    response = handleRouting(new NextRequest(request, { headers }));
  }
  if (publicEditor) response.headers.set('Cache-Control', 'private, no-store');
  response.headers.set('Content-Security-Policy', csp);
  for (const [name, value] of Object.entries(fixed)) response.headers.set(name, value);
  return response;
}

export const config = {
  // Include dotted dynamic paths so the public profile cannot bypass its route allowlist.
  matcher: '/((?!_next/static|_next/image|favicon.ico).*)',
};
