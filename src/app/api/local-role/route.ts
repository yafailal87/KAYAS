import { NextResponse } from 'next/server';
import { routing } from '@/i18n/routing';
import { getAuth } from '@/modules/platform-security';
import { localRoleAccounts, localRoleOrigin } from '../../shell/local-roles';
import { POST as fieldLogin } from '../field/login/route';

// @permission local-training — same-origin requests in the loopback-only demo or October pilot.
export async function POST(request: Request) {
  const origin = localRoleOrigin();
  if (
    !origin ||
    request.headers.get('host') !== origin.host ||
    request.headers.get('origin') !== origin.origin ||
    request.headers.get('sec-fetch-site') !== 'same-origin'
  )
    return new Response(null, { status: 404 });

  const form = await request.formData();
  const locale = routing.locales.find((candidate) => candidate === form.get('locale'));
  const accounts = await localRoleAccounts();
  const selection = form.get('account');
  const account =
    selection === 'default'
      ? accounts.find(({ role }) => role === 'owner')
      : accounts.find((_, index) => String(index) === selection);
  if (!locale || !account) return new Response('Invalid demo account.', { status: 400 });

  const headers = new Headers({
    'content-type': 'application/json',
    origin: origin.origin,
    host: origin.host,
  });
  const signIn = account.field
    ? new Request(new URL('/api/field/login', origin), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          code: account.login,
          pin: account.secret,
          deviceId: 'kayas-local-demo-browser',
          deviceLabel: 'KAYAS local demo',
        }),
      })
    : new Request(new URL('/api/auth/sign-in/email', origin), {
        method: 'POST',
        headers,
        body: JSON.stringify({ email: account.login, password: account.secret }),
      });

  const result = account.field ? await fieldLogin(signIn) : await getAuth().handler(signIn);
  if (!result.ok) return new Response('Demo sign-in failed.', { status: result.status });
  const path = account.field ? `/${locale}/driver` : `/${locale}`;
  const response = NextResponse.json({ path }, { headers: { 'cache-control': 'no-store' } });
  for (const cookie of result.headers.getSetCookie()) response.headers.append('set-cookie', cookie);
  return response;
}
