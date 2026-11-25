import { Fragment, Suspense, type ReactNode } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { CLIENT_PATH_HEADER, clientLoginDestination, clientsHref } from '@/i18n/client-paths';
import { LOCAL_PILOT_PATH_HEADER, localPilotLoginDestination } from '@/i18n/local-pilot-paths';
import { kayasPublicArchiveEnabled } from '@/lib/kayas-archive-profile';
import { localPilotEnabled } from '@/lib/local-pilot';
import { getEnv } from '@/lib/server-env';
import { offersFinanceEnrolment } from '@/lib/training';
import { currentRenderAuthState } from '@/modules/platform-security/auth/request-state';
import { SecurityAlertBanner } from '@/modules/platform-security/ui/alerts/security-alert-banner';
import { AppShell } from '../../shell/app-shell';
import { buildNav, type NavGroup } from '../../shell/nav-model';
import { SimBand } from '../../shell/sim-band';
import { NotificationBell } from '../../shell/notification-bell';
import { UserMenu } from '../../shell/user-menu';
import { workspaceFeatures } from '../../shell/workspace-features';

import { localRoleMenu, localRoleOrigin } from '../../shell/local-roles';
import { LocalRoleSwitch } from '../../shell/local-role-switch';

/** Every page in this group uses the server's authenticated session and role. */
export default async function ProtectedLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const state = kayasPublicArchiveEnabled() ? null : await currentRenderAuthState();
  if (state?.kind === 'anonymous') {
    let query = '';
    if (localRoleOrigin()) {
      const requestHeaders = await headers();
      const pilot = localPilotEnabled();
      const destination = pilot
        ? localPilotLoginDestination(requestHeaders.get(LOCAL_PILOT_PATH_HEADER), locale)
        : clientLoginDestination(requestHeaders.get(CLIENT_PATH_HEADER), locale);
      if (destination) query = `?${new URLSearchParams({ [pilot ? 'returnTo' : 'clients']: destination })}`;
    }
    redirect(`/${locale}/login${query}`);
  }
  if (state?.kind === 'needs_enrolment') redirect(`/${locale}/enrol`);
  const publicEditor = state?.user.publicEditor;
  const [t, demoRoles, features] = await Promise.all([
    getTranslations(),
    state && !publicEditor && localRoleMenu(state.user.email),
    state && workspaceFeatures(state.user.role),
  ]);
  const financeEnrolLabel =
    state &&
    !publicEditor &&
    getEnv().TRAINING_MODE &&
    localRoleOrigin() &&
    offersFinanceEnrolment(state.user)
      ? t('training.enrolForFinance')
      : undefined;
  const archiveClients = clientsHref(locale);
  const groups: NavGroup[] =
    state && features
      ? buildNav(state.user.role, locale, (key) => t(key as never), features, publicEditor)
      : [
          {
            id: 'dashboard',
            label: t('shell.nav.dashboard'),
            links: [{ href: '/' + locale, label: t('shell.nav.dashboard'), testId: 'dashboard-link' }],
          },
          {
            id: 'sales',
            label: t('masterData.clients.title'),
            links: [
              { href: archiveClients, label: t('masterData.clients.title'), testId: 'clients-link' },
              {
                href: archiveClients + '?view=unmatched',
                label: t('historyImport.archive.unmatched'),
                testId: 'archive-unmatched-link',
              },
              {
                href: archiveClients + '?view=purchases',
                label: t('historyImport.archive.purchases'),
                testId: 'archive-purchases-link',
              },
            ],
          },
        ];

  return (
    <AppShell
      groups={groups}
      locale={locale}
      labels={{
        brand: t('shell.title'),
        welcome: t('shell.welcome'),
        navigationSearch: t('shell.nav.search'),
        noMatch: t('shell.nav.noMatch'),
        search: state ? t('shell.searchLabel') : t('masterData.clients.directorySearch'),
        searchPlaceholder: state ? t('shell.searchPlaceholder') : t('masterData.clients.directorySearch'),
        skip: t('shell.nav.skip'),
        loading: t('list.loading'),
        quickAccess: t('shell.quickAccess'),
        categories: t('shell.nav.categories'),
        close: t('shell.dismiss'),
      }}
      homeHref={`/${locale}`}
      searchHref={state ? '/' + locale + '/search' : archiveClients}
      searchMinLength={state ? undefined : 1}
      simBand={state && !publicEditor && <SimBand key="simulation" locale={locale} />}
      notifications={
        state &&
        !publicEditor && (
          <Suspense key="notifications" fallback={null}>
            <NotificationBell user={state.user} locale={locale} />
          </Suspense>
        )
      }
      // With the flag off there is no entry point at all (AC-ASSIST-01).
      assistant={
        state && !publicEditor && getEnv().ASSISTANT_ENABLED
          ? {
              role: state.user.role,
              readOnly: getEnv().ASSISTANT_READ_ONLY,
              label: t('assistant.open'),
              title: t('assistant.title'),
            }
          : undefined
      }
      userMenu={
        state &&
        demoRoles && (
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
        )
      }
    >
      <Fragment key="page-content">
        {state && !publicEditor && (
          <SecurityAlertBanner key="security-alert" user={state.user} locale={locale} />
        )}
        {children}
      </Fragment>
    </AppShell>
  );
}
