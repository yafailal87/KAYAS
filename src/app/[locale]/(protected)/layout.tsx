import type { ReactNode } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { CLIENT_PATH_HEADER, clientLoginDestination } from '@/i18n/client-paths';
import { getEnv } from '@/lib/server-env';
import { offersFinanceEnrolment } from '@/lib/training';
import { AssistantPanel } from '@/modules/assistant/ui/assistant-panel';
import { currentAuthState } from '@/modules/platform-security/auth/request-state';
import { SecurityAlertBanner } from '@/modules/platform-security/ui/alerts/security-alert-banner';
import { canSeeCrmDashboard } from '../../shell/crm/dashboard-data';
import { dashboardLabels } from '../../shell/crm/presentation';
import { AppShell } from '../../shell/app-shell';
import { buildNav } from '../../shell/nav-model';
import { SimBand } from '../../shell/sim-band';
import { NotificationBell } from '../../shell/notification-bell';
import { UserMenu } from '../../shell/user-menu';
import { workspaceFeatures } from '../../shell/workspace-features';

import { localRoleMenu, localRoleOrigin } from '../../shell/local-roles';
import { LocalRoleSwitch } from '../../shell/local-role-switch';

/** Every page in this group needs a fully authenticated (password + 2FA) session. */
export default async function ProtectedLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const state = await currentAuthState();
  if (state.kind === 'anonymous') {
    const destination = localRoleOrigin()
      ? clientLoginDestination((await headers()).get(CLIENT_PATH_HEADER), locale)
      : undefined;
    const query = destination ? '?' + new URLSearchParams({ clients: destination }) : '';
    redirect(`/${locale}/login${query}`);
  }
  if (state.kind === 'needs_enrolment') redirect(`/${locale}/enrol`);
  const t = await getTranslations();
  const financeEnrolLabel =
    localRoleOrigin() && offersFinanceEnrolment(state.user) ? t('training.enrolForFinance') : undefined;
  const demoRoles = await localRoleMenu(state.user.email);
  const features = await workspaceFeatures(state.user.role);
  const groups = buildNav(state.user.role, locale, (key) => t(key as never), features);

  return (
    <AppShell
      groups={groups}
      dashboardTitle={
        !state.user.reenrolRequired && canSeeCrmDashboard(state.user)
          ? dashboardLabels(locale).welcome
          : undefined
      }
      labels={{
        brand: t('shell.title'),
        descriptor: t('shell.descriptor'),
        navigationSearch: t('shell.nav.search'),
        noMatch: t('shell.nav.noMatch'),
        open: t('shell.nav.open'),
        close: t('shell.nav.close'),
        mainNav: t('shell.nav.main'),
        search: t('shell.searchLabel'),
        searchPlaceholder: t('shell.searchPlaceholder'),
        skip: t('shell.nav.skip'),
      }}
      homeHref={`/${locale}`}
      searchHref={`/${locale}/search`}
      accountName={state.user.name}
      roleLabel={t(`admin.roles.${state.user.role}` as never)}
      simBand={<SimBand locale={locale} />}
      // With the flag off there is no entry point at all (AC-ASSIST-01).
      assistant={getEnv().ASSISTANT_ENABLED ? <AssistantPanel role={state.user.role} /> : null}
      userMenu={
        <>
          {demoRoles.options.length > 0 && <LocalRoleSwitch locale={locale} {...demoRoles} />}
          <NotificationBell user={state.user} locale={locale} />
          <UserMenu
            name={state.user.name}
            roleLabel={t(`admin.roles.${state.user.role}` as never)}
            menuLabel={t('shell.userMenu')}
            languageLabel={t('shell.language')}
            financeEnrolLabel={financeEnrolLabel}
            darija={getEnv().DARIJA_ENABLED || locale === 'ary'}
            locale={locale}
          />
        </>
      }
    >
      <SecurityAlertBanner user={state.user} locale={locale} />
      {children}
    </AppShell>
  );
}
