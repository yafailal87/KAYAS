'use client';

import Link, { useLinkStatus } from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { matchLinks, type findCurrent } from '../drawer-model';
import type { NavGroup, NavLink } from '../nav-model';
import { Icon } from './icons';
import { linkIcon } from './navigation-icons';

const prefetch = process.env.NODE_ENV === 'development' ? false : undefined;

function LinkPending() {
  return useLinkStatus().pending ? <span data-nav-pending hidden /> : null;
}

interface TopNavigationProps {
  groups: NavGroup[];
  active: ReturnType<typeof findCurrent>;
  pathname: string;
  label: string;
  searchLabel: string;
  noMatch: string;
}

export function TopNavigation({ groups, active, pathname, label, searchLabel, noMatch }: TopNavigationProps) {
  const [selection, setSelection] = useState<{ groupId: NavGroup['id'] | 'search'; pathname: string } | null>(
    null,
  );
  const [query, setQuery] = useState('');
  const selectedId = selection?.pathname === pathname ? selection.groupId : null;
  const searchOpen = selectedId === 'search';
  const openGroup = groups.find((group) => group.id === selectedId);
  const openGroupId = openGroup?.id;
  const root = useRef<HTMLElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const focusPanel = useRef(false);
  const id = useId();
  const panelId = `${id}-links`;

  if (selection && selection.pathname !== pathname) setSelection(null);

  useEffect(() => {
    if (!selectedId) return;
    if (searchOpen) {
      searchInput.current?.focus();
    } else if (focusPanel.current) {
      panel.current?.querySelector('a')?.focus();
      focusPanel.current = false;
    }

    function onPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setSelection(null);
    }

    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [selectedId, searchOpen]);

  useEffect(() => {
    function openSearch(event: KeyboardEvent) {
      const editable =
        event.target instanceof Element &&
        event.target.closest('input, textarea, select, [contenteditable], dialog[open], [role="dialog"]');
      if (
        event.key !== '/' ||
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        editable
      )
        return;
      event.preventDefault();
      if (searchOpen) {
        searchInput.current?.focus();
      } else {
        setQuery('');
        setSelection({ groupId: 'search', pathname });
      }
    }
    window.addEventListener('keydown', openSearch);
    return () => window.removeEventListener('keydown', openSearch);
  }, [pathname, searchOpen]);

  function closeCurrentLink(href: string) {
    if (href === pathname) setSelection(null);
  }

  function renderLink(link: NavLink, group: NavGroup) {
    return (
      <li key={link.testId}>
        <Link
          href={link.href}
          prefetch={prefetch}
          aria-current={active?.link.href === link.href ? 'page' : undefined}
          data-testid={`top-nav-link-${link.testId}`}
          onClick={() => closeCurrentLink(link.href)}
        >
          <Icon name={linkIcon(link.testId, group.id)} size={16} />
          {link.label}
          <LinkPending />
        </Link>
      </li>
    );
  }

  const folders = openGroup ? (openGroup.folders ?? []) : [];
  const directLinks = openGroup
    ? openGroup.links.filter((link) => !folders.some((folder) => folder.linkIds.includes(link.testId)))
    : [];
  const matching =
    searchOpen && query.trim() ? new Set(matchLinks(groups, query).map((link) => link.testId)) : null;
  const results = searchOpen
    ? groups
        .map((group) => ({
          ...group,
          links: group.links.filter((link) => !matching || matching.has(link.testId)),
        }))
        .filter((group) => group.links.length > 0)
    : [];

  return (
    <nav
      ref={root}
      className="crm-top-navigation"
      aria-label={label}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setSelection(null);
      }}
      onKeyDown={(event) => {
        if (!selectedId || event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.querySelector<HTMLButtonElement>('[aria-expanded="true"]')?.focus();
        setSelection(null);
      }}
    >
      <div className="crm-top-categories">
        {groups.map((group) => {
          const current = active?.group.id === group.id;
          const expanded = group.id === openGroupId;
          const testId = `top-category-${group.id}`;
          const linkIds = group.links.map((link) => link.testId).join(' ');
          const direct = group.links.length === 1 && !group.folders?.length;

          return direct ? (
            <Link
              key={group.id}
              href={group.links[0]!.href}
              prefetch={prefetch}
              className="crm-top-category"
              data-current={current}
              data-testid={testId}
              data-nav-links={linkIds}
              aria-current={current ? 'page' : undefined}
              onClick={() => setSelection(null)}
            >
              {group.label}
              <LinkPending />
            </Link>
          ) : (
            <button
              key={group.id}
              id={`${id}-${group.id}`}
              type="button"
              className="crm-top-category"
              data-current={current}
              data-testid={testId}
              data-nav-links={linkIds}
              aria-expanded={expanded}
              aria-controls={expanded ? panelId : undefined}
              onClick={(event) => {
                focusPanel.current = !expanded && event.detail === 0;
                setSelection(expanded ? null : { groupId: group.id, pathname });
              }}
            >
              {group.label}
              <Icon name="down" size={12} />
            </button>
          );
        })}
      </div>
      <button
        id={`${id}-search`}
        type="button"
        className="crm-top-category crm-top-search"
        aria-label={searchLabel}
        title={searchLabel}
        aria-keyshortcuts="/"
        aria-expanded={searchOpen}
        aria-controls={searchOpen ? panelId : undefined}
        data-testid="top-navigation-search-button"
        onClick={() => {
          setQuery('');
          setSelection(searchOpen ? null : { groupId: 'search', pathname });
        }}
      >
        <Icon name="search" size={16} />
      </button>
      {openGroup && (
        <div
          ref={panel}
          className="crm-top-navigation-popover"
          id={panelId}
          role="group"
          aria-labelledby={`${id}-${openGroup.id}`}
        >
          {directLinks.length > 0 && (
            <ul className="crm-top-direct-links">{directLinks.map((link) => renderLink(link, openGroup))}</ul>
          )}
          {folders.length > 0 && (
            <div className="crm-top-folders">
              {folders.map((folder) => (
                <section key={folder.id} aria-labelledby={`${id}-${folder.id}`}>
                  <h2 id={`${id}-${folder.id}`}>{folder.label}</h2>
                  <ul>
                    {openGroup.links
                      .filter((link) => folder.linkIds.includes(link.testId))
                      .map((link) => renderLink(link, openGroup))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </div>
      )}
      {searchOpen && (
        <div
          className="crm-top-navigation-popover"
          id={panelId}
          role="group"
          aria-labelledby={`${id}-search`}
        >
          <label className="search crm-top-page-search">
            <Icon name="search" size={17} />
            <input
              ref={searchInput}
              type="search"
              aria-label={searchLabel}
              placeholder={searchLabel}
              value={query}
              data-testid="top-navigation-search"
              onChange={(event) => setQuery(event.target.value)}
            />
            <kbd aria-hidden="true">/</kbd>
          </label>
          {results.length ? (
            <div className="crm-top-folders" data-testid="top-navigation-results">
              {results.map((group) => (
                <section key={group.id} aria-labelledby={`${id}-result-${group.id}`}>
                  <h2 id={`${id}-result-${group.id}`}>{group.label}</h2>
                  <ul>{group.links.map((link) => renderLink(link, group))}</ul>
                </section>
              ))}
            </div>
          ) : (
            <p role="status" data-testid="top-navigation-no-match">
              {noMatch}
            </p>
          )}
        </div>
      )}
    </nav>
  );
}
