'use client';

import { type KeyboardEvent, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { Icon } from './crm/icons';

async function switchRole(locale: string, account: string, destination?: string) {
  const response = await fetch('/api/local-role', {
    method: 'POST',
    body: new URLSearchParams({ locale, account }),
  });
  if (!response.ok) throw new Error('Demo sign-in failed');
  const { path } = (await response.json()) as { path: string };
  window.location.replace(destination ?? path);
}

export function LocalAutoSignIn({
  locale,
  destination,
  label,
}: {
  locale: string;
  destination?: string;
  label: string;
}) {
  const started = useRef(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void switchRole(locale, 'default', destination).catch(() => setFailed(true));
  }, [locale, destination]);

  return failed ? (
    <p role="alert" className="text-center text-sm">
      Connexion démo indisponible.
    </p>
  ) : (
    <div className="local-sign-in-progress" role="progressbar" aria-label={label} />
  );
}

const subscribeToHydration = () => () => {};

type RoleOption = { label: string; index: number };
type RoleSearchLabels = { search: string; empty: string; error: string };
const normalizeRole = (value: string) =>
  value.trim().normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();

function RoleSearch({
  options,
  current,
  disabled,
  labels,
  onSelect,
}: {
  options: RoleOption[];
  current?: number;
  disabled: boolean;
  labels: RoleSearchLabels;
  onSelect: (index: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);
  const id = useId();
  const currentLabel = options.find((option) => option.index === current)?.label;
  const currentLabelId = currentLabel ? `${id}-current` : undefined;
  const term = normalizeRole(query);
  const matches = options.filter((option) => normalizeRole(option.label).includes(term));
  const activeOption = open ? matches[active] : undefined;
  const activeId = activeOption ? `${id}-${activeOption.index}` : undefined;

  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);

  function close() {
    setOpen(false);
    setQuery('');
    setActive(-1);
  }

  function select(option: RoleOption) {
    close();
    if (option.index !== current) onSelect(option.index);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      const last = matches.length - 1;
      setActive((index) => {
        if (event.key === 'ArrowDown') return Math.min(index + 1, last);
        return index < 0 ? last : Math.max(index - 1, 0);
      });
    } else if (event.key === 'Enter' && open) {
      const option = activeOption ?? (term ? matches[0] : undefined);
      if (option) {
        event.preventDefault();
        select(option);
      }
    }
  }

  return (
    <>
      <input
        className="input demo-role-input"
        role="combobox"
        aria-label={labels.search}
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={activeId}
        aria-describedby={currentLabelId}
        autoComplete="off"
        spellCheck={false}
        value={query}
        placeholder={open ? labels.search : (currentLabel ?? labels.search)}
        disabled={disabled}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={close}
        onKeyDown={handleKeyDown}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
          setActive(-1);
        }}
      />
      {currentLabel && (
        <span id={currentLabelId} className="sr-only">
          {currentLabel}
        </span>
      )}
      <span className="demo-role-chevron">
        <Icon name="down" size={13} />
      </span>
      {open && (
        <div className="demo-role-popover">
          <ul id={id} role="listbox" aria-label={labels.search}>
            {matches.map((option) => (
              <li
                key={option.index}
                id={`${id}-${option.index}`}
                role="option"
                aria-selected={option.index === current}
                data-active={option.index === activeOption?.index}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => select(option)}
              >
                {option.label}
              </li>
            ))}
          </ul>
          {matches.length === 0 && <p role="status">{labels.empty}</p>}
        </div>
      )}
    </>
  );
}

export function LocalRoleSwitch({
  locale,
  options,
  current,
  searchLabels,
}: {
  locale: string;
  options: RoleOption[];
  current?: number;
  searchLabels?: RoleSearchLabels;
}) {
  const ready = useSyncExternalStore(
    subscribeToHydration,
    () => true,
    () => false,
  );
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function changeRole(account: string) {
    setPending(true);
    setFailed(false);
    try {
      await switchRole(locale, account);
    } catch {
      setFailed(true);
      setPending(false);
    }
  }

  return (
    <div className={searchLabels ? 'demo-role-switch' : undefined}>
      {searchLabels ? (
        <RoleSearch
          options={options}
          current={current}
          disabled={!ready || pending}
          labels={searchLabels}
          onSelect={(index) => void changeRole(String(index))}
        />
      ) : (
        <select
          aria-label="Rôle démo"
          className="input max-w-32 text-graphite sm:max-w-48"
          value={current ?? ''}
          disabled={!ready || pending}
          onChange={(event) => void changeRole(event.target.value)}
        >
          <option value="" disabled>
            Rôle démo
          </option>
          {options.map(({ label, index }) => (
            <option key={index} value={index}>
              {label}
            </option>
          ))}
        </select>
      )}
      {failed && (
        <p role="alert" className={searchLabels ? 'demo-role-error' : 'text-sm'}>
          {searchLabels?.error ?? 'Connexion démo indisponible.'}
        </p>
      )}
    </div>
  );
}
