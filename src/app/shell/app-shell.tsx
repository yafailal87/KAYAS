'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { findCurrent } from './drawer-model';
import { Icon } from './crm/icons';
import { CrmSidebar, type SidebarLabels } from './crm/sidebar';
import type { NavGroup } from './nav-model';
import './crm/crm.css';
import './crm/sidebar.css';
import './crm/modules.css';
import './crm/operations.css';

interface ShellLabels extends SidebarLabels {
  open: string;
  search: string;
  searchPlaceholder: string;
  skip: string;
}

export function AppShell({
  groups,
  labels,
  homeHref,
  searchHref,
  simBand,
  userMenu,
  assistant,
  roleLabel,
  accountName,
  dashboardTitle,
  children,
}: {
  groups: NavGroup[];
  labels: ShellLabels;
  homeHref: string;
  searchHref: string;
  simBand: ReactNode;
  userMenu: ReactNode;
  assistant?: ReactNode;
  roleLabel: string;
  accountName: string;
  dashboardTitle?: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const query = useSearchParams();
  const showDashboardTitle =
    dashboardTitle && pathname === homeHref && !query.get('h') && query.get('view') !== 'operations';
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = pathname === openAt;
  const active = findCurrent(groups, pathname);
  const search = useRef<HTMLInputElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const sidebarSearch = useRef<HTMLInputElement>(null);

  function closeSidebar() {
    setOpenAt(null);
    requestAnimationFrame(() => toggle.current?.focus());
  }

  useEffect(() => {
    const focusFrame = open ? requestAnimationFrame(() => sidebarSearch.current?.focus()) : null;
    const mobile = window.matchMedia('(max-width: 850px)');
    function onResize() {
      if (!mobile.matches) setOpenAt(null);
    }

    function keydown(event: KeyboardEvent) {
      if (event.target instanceof Element && event.target.closest('dialog[open]')) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !open) {
        event.preventDefault();
        search.current?.focus();
      }
      const editable =
        event.target instanceof HTMLElement &&
        event.target.closest('input, textarea, select, [contenteditable], [role="dialog"]');
      if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey && !editable) {
        event.preventDefault();
        if (mobile.matches && !open) setOpenAt(pathname);
        else sidebarSearch.current?.focus();
      }
      if (open && event.key === 'Escape') closeSidebar();
    }

    mobile.addEventListener('change', onResize);
    window.addEventListener('keydown', keydown);
    return () => {
      if (focusFrame !== null) cancelAnimationFrame(focusFrame);
      mobile.removeEventListener('change', onResize);
      window.removeEventListener('keydown', keydown);
    };
  }, [open, pathname]);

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
        <CrmSidebar
          groups={groups}
          active={active}
          labels={labels}
          homeHref={homeHref}
          accountName={accountName}
          roleLabel={roleLabel}
          open={open}
          searchRef={sidebarSearch}
          onNavigate={() => setOpenAt(null)}
          onClose={closeSidebar}
        />
        {open && <button className="scrim" aria-label={labels.close} onClick={closeSidebar} />}
        <div className="workspace-main" inert={open}>
          <header className="topbar">
            <button
              ref={toggle}
              type="button"
              className="icon-button nav-toggle"
              aria-label={open ? labels.close : labels.open}
              aria-expanded={open}
              aria-controls="app-drawer"
              data-testid="menu-button"
              onClick={() => setOpenAt(open ? null : pathname)}
            >
              <Icon name="menu" />
            </button>
            {showDashboardTitle && <h1 className="topbar-title">{dashboardTitle}</h1>}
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
            <div className="crm-user">
              {assistant}
              {userMenu}
            </div>
          </header>
          {simBand}
          <main id="main" tabIndex={-1} className="crm-main">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
