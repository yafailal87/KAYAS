'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { type ReactNode, useEffect, useRef } from 'react';
import { Brand } from '@/ui/brand';
import { findCurrent } from './drawer-model';
import { Icon } from './crm/icons';
import { TopNavigation } from './crm/top-navigation';
import { WorkspaceDock, type DockAssistant } from './crm/workspace-dock';
import type { NavGroup } from './nav-model';
import './crm/crm.css';
import './crm/modules.css';
import './crm/operations.css';
import './crm/top-navigation.css';
import './crm/shell-layout.css';

interface ShellLabels {
  brand: string;
  navigationSearch: string;
  noMatch: string;
  search: string;
  searchPlaceholder: string;
  skip: string;
  loading: string;
  quickAccess: string;
  categories: string;
  close: string;
}

export function AppShell({
  groups,
  labels,
  homeHref,
  searchHref,
  simBand,
  userMenu,
  notifications,
  assistant,
  locale,
  dashboardTitle,
  children,
}: {
  groups: NavGroup[];
  labels: ShellLabels;
  homeHref: string;
  searchHref: string;
  simBand: ReactNode;
  userMenu: ReactNode;
  notifications?: ReactNode;
  assistant?: DockAssistant;
  locale: string;
  dashboardTitle?: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const query = useSearchParams();
  const showDashboardTitle =
    dashboardTitle && pathname === homeHref && !query.get('h') && query.get('view') !== 'operations';
  const active = findCurrent(groups, pathname);
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (event.target instanceof Element && event.target.closest('dialog[open], [role="dialog"]')) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        search.current?.focus();
      }
    }

    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, []);

  return (
    <div className="crm-shell">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:start-2 focus:top-2 focus:z-[80] focus:bg-surface focus:px-4 focus:py-2 focus:text-ink"
        data-testid="skip-link"
      >
        {labels.skip}
      </a>
      <div className="workspace">
        <div className="workspace-main">
          <header className="topbar">
            <div className="topbar-identity">
              <Link
                href={homeHref}
                prefetch={false}
                className="topbar-logo"
                aria-label={labels.brand}
                data-testid="shell-home-logo"
              >
                <Brand variant="symbol" tone="white" width={32} />
              </Link>
              {showDashboardTitle && <h1 className="topbar-title">{dashboardTitle}</h1>}
            </div>
            <div className="topbar-controls">
              <form className="search global-search" action={searchHref} method="get" role="search">
                <Icon name="search" size={18} />
                <input
                  ref={search}
                  name="q"
                  type="search"
                  minLength={4}
                  maxLength={40}
                  required
                  placeholder={labels.searchPlaceholder}
                  aria-label={labels.search}
                  data-testid="search-box"
                />
                <kbd>⌘</kbd>
                <kbd>K</kbd>
              </form>
              <div className="crm-user">{userMenu}</div>
            </div>
            <TopNavigation
              groups={groups}
              active={active}
              pathname={pathname}
              label={labels.categories}
              searchLabel={labels.navigationSearch}
              noMatch={labels.noMatch}
            />
            <div className="route-loading" role="status" data-testid="screen-loading">
              <span className="route-loading-spinner" aria-hidden="true" />
              {labels.loading}
            </div>
          </header>
          {simBand}
          <main id="main" tabIndex={-1} className="crm-main">
            {children}
          </main>
          <WorkspaceDock
            groups={groups}
            label={labels.quickAccess}
            closeLabel={labels.close}
            loadingLabel={labels.loading}
            notifications={notifications}
            assistant={assistant}
            locale={locale}
          />
        </div>
      </div>
    </div>
  );
}
