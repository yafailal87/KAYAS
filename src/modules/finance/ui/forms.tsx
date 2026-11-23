import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Button, CreateButton, Field, Input, Select } from '@/ui';
import type { financeLabels } from './labels';
type Labels = (typeof financeLabels)['fr'] | (typeof financeLabels)['ar'];
export const val = (d: FormData, k: string) => String(d.get(k) ?? '');
export function Form({
  id,
  title,
  createLabel,
  l,
  children,
  build,
  endpoint = '/api/finance',
  onResult,
}: {
  id: string;
  title: string;
  createLabel?: string;
  l: Labels;
  children: ReactNode;
  build: (d: FormData) => unknown;
  endpoint?: string;
  onResult?: (r: unknown) => void;
}) {
  const router = useRouter(),
    disclosureId = useId(),
    [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [pending, setPending] = useState<unknown>(null),
    [code, setCode] = useState('');
  async function send(input: unknown) {
    setBusy(true);
    setMessage('');
    try {
      const r = await fetch(endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(input),
        }),
        body = await r.json();
      if (body.error === 'STEP_UP_REQUIRED') {
        setPending(input);
        return;
      }
      if (!r.ok) throw new Error();
      setPending(null);
      setMessage((input as { action?: string })?.action === 'simulateSteel' ? l.simulate : l.saved);
      onResult?.(body);
      router.refresh();
    } catch {
      setMessage(l.refused);
    } finally {
      setBusy(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      void send(build(new FormData(e.currentTarget)));
    } catch {
      setMessage(l.refused);
    }
  }
  async function verify(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await fetch('/api/auth/two-factor/verify-totp', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      if (!r.ok) throw new Error();
      await send(pending);
    } catch {
      setMessage(l.refused);
    } finally {
      setBusy(false);
    }
  }
  const content = (
    <>
      <form data-testid={id} onSubmit={submit} className="mt-4 grid gap-4 sm:grid-cols-2">
        {children}
        <Button type="submit" disabled={busy}>
          {l.confirm}
        </Button>
      </form>
      {message && (
        <p role="status" className="mt-3">
          {message}
        </p>
      )}
      {pending !== null && (
        <form onSubmit={verify} className="mt-4 space-y-3">
          <p>{l.stepUp}</p>
          <Field label={l.code}>
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              autoComplete="one-time-code"
            />
          </Field>
          <Button type="submit" disabled={busy}>
            {l.verify}
          </Button>
          <Button onClick={() => setPending(null)} variant="secondary">
            {l.cancel}
          </Button>
        </form>
      )}
    </>
  );
  if (createLabel) {
    return (
      <div className="finance-operation border border-rule bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-medium">{title}</h2>
          <CreateButton
            label={createLabel}
            onClick={() => setOpen((shown) => !shown)}
            aria-controls={disclosureId}
            aria-expanded={open}
            data-testid={`${id}-add`}
          />
        </div>
        <div id={disclosureId} hidden={!open}>
          {content}
        </div>
      </div>
    );
  }
  return (
    <details className="finance-operation border border-rule bg-surface p-4">
      <summary className="cursor-pointer font-semibold">{title}</summary>
      {content}
    </details>
  );
}
export const TextField = ({
  name,
  label,
  required = true,
}: {
  name: string;
  label: string;
  required?: boolean;
}) => (
  <Field label={label}>
    <Input name={name} required={required} maxLength={160} />
  </Field>
);
export const Picker = ({
  name,
  label,
  options,
  empty,
}: {
  name: string;
  label: string;
  options: { id: string; label: string }[];
  empty?: string;
}) => (
  <Field label={label}>
    <Select name={name} required={!empty}>
      {empty && <option value="">{empty}</option>}
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.label}
        </option>
      ))}
    </Select>
  </Field>
);
