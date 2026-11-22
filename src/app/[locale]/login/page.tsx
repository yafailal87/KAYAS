import { redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { clientLoginDestination } from '@/i18n/client-paths';
import { currentRenderAuthState } from '@/modules/platform-security/auth/request-state';
import { Brand } from '@/ui';
import { PublicFrame } from '../../shell/public-frame';
import { LoginFlow } from '@/modules/platform-security/ui/login-flow';

import { localRoleOrigin } from '../../shell/local-roles';
import { LocalAutoSignIn } from '../../shell/local-role-switch';

export default async function LoginPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ clients?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const localDemo = !!localRoleOrigin();
  const destination = localDemo ? clientLoginDestination((await searchParams).clients, locale) : undefined;
  const state = await currentRenderAuthState();
  if (state.kind === 'authenticated') redirect(destination ?? `/${locale}`);
  if (state.kind === 'needs_enrolment') redirect(`/${locale}/enrol`);
  const t = await getTranslations('auth.login');
  if (localDemo) {
    return (
      <main className="local-sign-in">
        <Brand />
        <LocalAutoSignIn locale={locale} destination={destination} label={t('title')} />
      </main>
    );
  }

  return (
    <PublicFrame locale={locale} title={t('title')}>
      <LoginFlow locale={locale} />
    </PublicFrame>
  );
}
