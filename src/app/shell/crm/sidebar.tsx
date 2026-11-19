'use client';

import Link from 'next/link';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { Brand } from '@/ui/brand';
import { matchLinks, toggleSection, type findCurrent } from '../drawer-model';
import type { NavGroup, NavLink } from '../nav-model';
import { Avatar, Icon } from './icons';
import { groupIcon, linkIcon } from './navigation-icons';

const shortcuts = ['home-link', 'clients-link', 'orders-link', 'invoices-link', 'analytics-link'];
const shortcutIds = new Set(shortcuts);

function FolderHeading({
  id,
  label,
  icon,
  expanded,
  searching,
  onHover,
  onToggle,
}: {
  id: string;
  label: string;
  icon: string;
  expanded: boolean;
  searching: boolean;
  onHover?: () => void;
  onToggle: () => void;
}) {
  const contents = (
    <>
      <Icon name={icon} size={16} />
      <span>{label}</span>
    </>
  );
  if (searching) return <span className="sidebar-folder-heading">{contents}</span>;

  return (
    <button
      type="button"
      className="sidebar-folder-heading"
      data-testid={id}
      aria-expanded={expanded}
      aria-controls={`${id}-links`}
      onPointerMove={(event) => {
        // An inline expansion can move another heading under a stationary pointer.
        if (!expanded && event.pointerType === 'mouse') onHover?.();
      }}
      onClick={(event) => {
        if (
          onHover &&
          event.nativeEvent instanceof PointerEvent &&
          event.nativeEvent.pointerType === 'mouse'
        ) {
          onHover();
        } else {
          onToggle();
        }
      }}
    >
      {contents}
      <Icon name="down" size={15} />
    </button>
  );
}

export interface SidebarLabels {
  brand: string;
  descriptor: string;
  mainNav: string;
  navigationSearch: string;
  noMatch: string;
  close: string;
}

export function CrmSidebar({
  groups,
  active,
  labels,
  homeHref,
  accountName,
  roleLabel,
  open,
  searchRef,
  onNavigate,
  onClose,
}: {
  groups: NavGroup[];
  active: ReturnType<typeof findCurrent>;
  labels: SidebarLabels;
  homeHref: string;
  accountName: string;
  roleLabel: string;
  open: boolean;
  searchRef: RefObject<HTMLInputElement | null>;
  onNavigate: () => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const navigation = useRef<HTMLElement>(null);
  const links = groups.flatMap((group) => group.links.map((link) => ({ link, groupId: group.id })));
  const shortcutLinks = shortcuts.flatMap((id) => links.filter(({ link }) => link.testId === id));
  const sections = groups
    .map((group) => ({ ...group, links: group.links.filter((link) => !shortcutIds.has(link.testId)) }))
    .filter((group) => group.links.length > 0);
  const matching = query.trim() ? new Set(matchLinks(groups, query).map((link) => link.testId)) : null;
  const activeHref = active?.link.href;
  const activeSection = active && (shortcutIds.has(active.link.testId) ? 'dashboard' : active.group.id);
  const activeFolder = active?.group.folders?.find((folder) => folder.linkIds.includes(active.link.testId));
  const defaultSelection: { href: string | undefined; group: NavGroup['id'] | null; folder: string | null } =
    {
      href: activeHref,
      group: activeSection && activeSection !== 'dashboard' ? activeSection : null,
      folder: activeFolder?.id ?? null,
    };
  const [selection, setSelection] = useState(defaultSelection);
  if (selection.href !== activeHref) setSelection(defaultSelection);

  function isMatch(link: NavLink) {
    return !matching || matching.has(link.testId);
  }

  useEffect(() => {
    const panel = navigation.current;
    const current = panel?.querySelector('a[aria-current="page"]');
    if (
      !activeHref ||
      !panel ||
      !current?.getClientRects().length ||
      getComputedStyle(panel).visibility === 'hidden'
    ) {
      return;
    }
    const bounds = panel.getBoundingClientRect();
    const row = current.getBoundingClientRect();
    if (row.top < bounds.top) panel.scrollTop += row.top - bounds.top;
    else if (row.bottom > bounds.bottom) panel.scrollTop += row.bottom - bounds.bottom;
  }, [activeHref, open]);

  function jumpTo(groupId: NavGroup['id']) {
    setQuery('');
    selectSection(groupId === 'dashboard' ? null : groupId);
    requestAnimationFrame(() => {
      const container = navigation.current;
      const section = container?.querySelector<HTMLElement>(`[data-nav-section="${groupId}"]`);
      if (container && section) container.scrollTo({ top: section.offsetTop });
    });
  }

  function selectSection(group: NavGroup['id'] | null) {
    setSelection({
      href: activeHref,
      group,
      folder:
        group === selection.group
          ? selection.folder
          : group === activeSection
            ? (activeFolder?.id ?? null)
            : null,
    });
  }

  function followLink() {
    setQuery('');
    onNavigate();
  }

  function selectFolder(folder: string, toggle = false) {
    setSelection((current) => {
      const nextFolder = toggle ? toggleSection(current.folder, folder) : folder;
      return current.folder === nextFolder ? current : { ...current, folder: nextFolder };
    });
  }

  function renderLink(link: NavLink, groupId: NavGroup['id']) {
    return (
      <Link
        key={link.href}
        href={link.href}
        data-testid={link.testId}
        aria-current={activeHref === link.href ? 'page' : undefined}
        onClick={followLink}
      >
        <Icon name={linkIcon(link.testId, groupId)} size={17} />
        <span>{link.label}</span>
      </Link>
    );
  }

  const visibleShortcuts = shortcutLinks.filter(({ link }) => isMatch(link));

  return (
    <aside className="sidebar" id="app-drawer" data-open={open}>
      <div className="sidebar-rail">
        <Link href={homeHref} className="sidebar-mark-link" aria-label={labels.brand} onClick={followLink}>
          <Brand variant="symbol" tone="white" width={32} />
        </Link>
        <div className="sidebar-shortcuts">
          {groups
            .filter(
              (group) => group.id === 'dashboard' || sections.some((section) => section.id === group.id),
            )
            .map((group) => (
              <button
                type="button"
                key={group.id}
                className="sidebar-rail-button"
                aria-label={group.label}
                aria-current={activeSection === group.id ? 'true' : undefined}
                title={group.label}
                data-testid={`tab-${group.id}`}
                onClick={() => jumpTo(group.id)}
              >
                <Icon name={groupIcon(group.id)} size={20} />
              </button>
            ))}
        </div>
      </div>
      <div className="sidebar-panel">
        <header className="sidebar-heading">
          <Link href={homeHref} className="sidebar-brand" onClick={followLink}>
            {/* The supplied brand drawing is a static SVG. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className="company-wordmark"
              src="/brand/svg/kayas-wordmark-forest.svg"
              alt="KAYAS"
              width={80}
              height={19}
            />
            <span>{labels.descriptor}</span>
          </Link>
          <button type="button" className="sidebar-close" aria-label={labels.close} onClick={onClose}>
            ×
          </button>
        </header>
        <label className="search sidebar-search">
          <Icon name="search" size={17} />
          <input
            ref={searchRef}
            type="search"
            value={query}
            placeholder={labels.navigationSearch}
            aria-label={labels.navigationSearch}
            aria-keyshortcuts="/"
            data-testid="sidebar-search"
            onChange={(event) => setQuery(event.target.value)}
          />
          <kbd aria-hidden="true">/</kbd>
        </label>
        <nav ref={navigation} className="sidebar-navigation" aria-label={labels.mainNav}>
          {visibleShortcuts.length > 0 && (
            <section
              className="sidebar-main-links"
              data-nav-section="dashboard"
              aria-labelledby="nav-title-dashboard"
            >
              <h2 id="nav-title-dashboard">{labels.mainNav}</h2>
              {visibleShortcuts.map(({ link, groupId }) => renderLink(link, groupId))}
            </section>
          )}
          {sections.map((section) => {
            const items = section.links.filter(isMatch);
            if (items.length === 0) return null;

            const id = `sidebar-section-${section.id}`;
            const expanded = Boolean(matching) || selection.group === section.id;
            const folders = section.folders ?? [];
            const directLinks = items.filter(
              (link) => !folders.some((folder) => folder.linkIds.includes(link.testId)),
            );

            return (
              <section
                key={section.id}
                className="sidebar-section"
                data-nav-section={section.id}
                data-current={activeSection === section.id}
                aria-labelledby={`${id}-title`}
              >
                <h2 id={`${id}-title`}>
                  <FolderHeading
                    id={id}
                    label={section.label}
                    icon={groupIcon(section.id)}
                    expanded={expanded}
                    searching={Boolean(matching)}
                    onToggle={() => selectSection(expanded ? null : section.id)}
                  />
                </h2>
                <div id={`${id}-links`} className="sidebar-folder-links" hidden={!expanded}>
                  {directLinks.map((link) => renderLink(link, section.id))}
                  {folders.map((folder) => {
                    const folderItems = items.filter((link) => folder.linkIds.includes(link.testId));
                    if (folderItems.length === 0) return null;

                    const folderId = `sidebar-folder-${section.id}-${folder.id}`;
                    const folderExpanded = Boolean(matching) || selection.folder === folder.id;
                    return (
                      <div key={folder.id} data-nav-folder={folder.id}>
                        <h3>
                          <FolderHeading
                            id={folderId}
                            label={folder.label}
                            icon="folder"
                            expanded={folderExpanded}
                            searching={Boolean(matching)}
                            onHover={() => selectFolder(folder.id)}
                            onToggle={() => selectFolder(folder.id, true)}
                          />
                        </h3>
                        <div
                          id={`${folderId}-links`}
                          className="sidebar-folder-links"
                          hidden={!folderExpanded}
                        >
                          {folderItems.map((link) => renderLink(link, section.id))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
          {matching?.size === 0 && (
            <p className="sidebar-empty" role="status">
              {labels.noMatch}
            </p>
          )}
        </nav>
        <div className="profile">
          <Avatar />
          <div>
            <strong>{accountName}</strong>
            <small data-testid="signed-in-role">{roleLabel}</small>
          </div>
        </div>
      </div>
    </aside>
  );
}
