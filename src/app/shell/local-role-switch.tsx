'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

async function switchRole(locale: string, account: string, destination?: string) {
  const response = await fetch('/api/local-role', {
    method: 'POST',
    body: new URLSearchParams({ locale, account }),
  });
  if (!response.ok) throw new Error('Demo sign-in failed');
  const { path } = (await response.json()) as { path: string };
  window.location.replace(destination ?? path);
}

export function LocalAutoSignIn({ locale, destination }: { locale: string; destination?: string }) {
  const started = useRef(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void switchRole(locale, 'default', destination).catch(() => setFailed(true));
  }, [locale, destination]);

  return failed ? <p role="alert">Connexion démo indisponible.</p> : null;
}

const subscribeToHydration = () => () => {};

export function LocalRoleSwitch({
  locale,
  options,
  current,
}: {
  locale: string;
  options: { label: string; index: number }[];
  current?: number;
}) {
  const ready = useSyncExternalStore(
    subscribeToHydration,
    () => true,
    () => false,
  );
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  return (
    <div>
      <select
        aria-label="Rôle démo"
        className="input max-w-32 text-graphite sm:max-w-48"
        value={current ?? ''}
        disabled={!ready || pending}
        onChange={async (event) => {
          setPending(true);
          setFailed(false);
          try {
            await switchRole(locale, event.target.value);
          } catch {
            setFailed(true);
            setPending(false);
          }
        }}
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
      {failed && (
        <p role="alert" className="text-sm">
          Connexion démo indisponible.
        </p>
      )}
    </div>
  );
}
