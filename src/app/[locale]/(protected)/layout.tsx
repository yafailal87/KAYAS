import { Fragment, Suspense, type ReactNode } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { CLIENT_PATH_HEADER, clientLoginDestination } from '@/i18n/client-paths';
import { getEnv } from '@/lib/server-env';
import { offersFinanceEnrolment } from '@/lib/training';
import { currentRenderAuthState } from '@/modules/platform-security/auth/request-state';
import { SecurityAlertBanner } from '@/modules/platform-security/ui/alerts/security-alert-banner';
import { canSeeCrmDashboard } from '../../shell/crm/dashboard-access';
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
  const state = await currentRenderAuthState();
  if (state.kind === 'anonymous') {
    const destination = localRoleOrigin()
      ? clientLoginDestination((await headers()).get(CLIENT_PATH_HEADER), locale)
      : undefined;
    const query = destination ? '?' + new URLSearchParams({ clients: destination }) : '';
    redirect(`/${locale}/login${query}`);
  }
  if (state.kind === 'needs_enrolment') redirect(`/${locale}/enrol`);
  const [t, demoRoles, features] = await Promise.all([
    getTranslations(),
    localRoleMenu(state.user.email),
    workspaceFeatures(state.user.role),
  ]);
  const financeEnrolLabel =
    localRoleOrigin() && offersFinanceEnrolment(state.user) ? t('training.enrolForFinance') : undefined;
  const groups = buildNav(state.user.role, locale, (key) => t(key as never), features);

  return (
    <AppShell
      groups={groups}
      locale={locale}
      dashboardTitle={
        !state.user.reenrolRequired && canSeeCrmDashboard(state.user)
          ? dashboardLabels(locale).welcome
          : undefined
      }
      labels={{
        brand: t('shell.title'),
        navigationSearch: t('shell.nav.search'),
        noMatch: t('shell.nav.noMatch'),
        search: t('shell.searchLabel'),
        searchPlaceholder: t('shell.searchPlaceholder'),
        skip: t('shell.nav.skip'),
        loading: t('list.loading'),
        quickAccess: t('shell.quickAccess'),
        categories: t('shell.nav.categories'),
        close: t('shell.dismiss'),
      }}
      homeHref={`/${locale}`}
      searchHref={`/${locale}/search`}
      simBand={<SimBand key="simulation" locale={locale} />}
      notifications={
        <Suspense key="notifications" fallback={null}>
          <NotificationBell user={state.user} locale={locale} />
        </Suspense>
      }
      // With the flag off there is no entry point at all (AC-ASSIST-01).
      assistant={
        getEnv().ASSISTANT_ENABLED
          ? {
              role: state.user.role,
              readOnly: getEnv().ASSISTANT_READ_ONLY,
              label: t('assistant.open'),
              title: t('assistant.title'),
            }
          : undefined
      }
      userMenu={
        <Fragment key="account-controls">
          {demoRoles.options.length > 0 && (
            <LocalRoleSwitch
              key="demo-role"
              locale={locale}
              {...demoRoles}
              searchLabels={{
                search: t('shell.roleSearch.search'),
                empty: t('shell.roleSearch.empty'),
                error: t('shell.roleSearch.error'),
              }}
            />
          )}
          <UserMenu
            key="account"
            name={state.user.name}
            roleLabel={t(`admin.roles.${state.user.role}` as never)}
            menuLabel={t('shell.userMenu')}
            languageLabel={t('shell.language')}
            financeEnrolLabel={financeEnrolLabel}
            darija={getEnv().DARIJA_ENABLED || locale === 'ary'}
            locale={locale}
          />
        </Fragment>
      }
    >
      <Fragment key="page-content">
        <SecurityAlertBanner key="security-alert" user={state.user} locale={locale} />
        {children}
      </Fragment>
    </AppShell>
  );
}
