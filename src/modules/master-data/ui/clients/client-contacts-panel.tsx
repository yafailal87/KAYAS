'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import type { ClientContact } from '../../domain/client';
import { mutateClientContactAction } from './actions';

export function ClientContactsPanel({
  clientId,
  contacts,
  editable,
}: {
  clientId: string;
  contacts: ClientContact[];
  editable: boolean;
}) {
  const t = useTranslations('masterData.clients.contacts');
  const router = useRouter();
  const [editor, setEditor] = useState<ClientContact | 'new' | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<'saved' | 'error' | 'invalid' | null>(null);
  const editing = editor === 'new' ? null : editor;

  function openEditor(next: ClientContact | 'new') {
    setMessage(null);
    setRemoving(null);
    setEditor(next);
  }

  async function changeContact(input: unknown) {
    setPending(true);
    setMessage(null);
    try {
      const result = await mutateClientContactAction(clientId, input);
      if (!result.ok) {
        setMessage(result.error === 'INVALID' ? 'invalid' : 'error');
        return;
      }
      setEditor(null);
      setRemoving(null);
      setMessage('saved');
      router.refresh();
    } catch {
      setMessage('error');
    } finally {
      setPending(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const values = Object.fromEntries(fields);
    void changeContact(
      editing ? { operation: 'edit', id: editing.id, values } : { operation: 'add', values },
    );
  }

  return (
    <section className="space-y-3" data-testid="client-contacts">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium">{t('title')}</h3>
        {editable && !editor && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={pending}
            onClick={() => openEditor('new')}
          >
            {t('add')}
          </button>
        )}
      </div>
      {contacts.length === 0 && !editor && <p className="text-sm text-muted">{t('empty')}</p>}
      {contacts.length > 0 && (
        <ul className="divide-y divide-rule">
          {contacts.map((contact) => (
            <li key={contact.id} className="flex flex-wrap items-start justify-between gap-2 py-2 text-sm">
              <div className="min-w-0 break-words">
                <p className="font-medium">
                  <bdi>{contact.name}</bdi>
                </p>
                <div className="flex flex-wrap gap-x-3 text-muted">
                  {contact.role && <bdi>{contact.role}</bdi>}
                  {contact.phone && (
                    <a href={`tel:${contact.phone}`} dir="ltr" className="underline">
                      {contact.phone}
                    </a>
                  )}
                  {contact.email && (
                    <a href={`mailto:${contact.email}`} dir="ltr" className="underline">
                      {contact.email}
                    </a>
                  )}
                </div>
              </div>
              {editable && (
                <div className="flex flex-wrap items-center gap-2">
                  {removing === contact.id ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={pending}
                        onClick={() => void changeContact({ operation: 'remove', id: contact.id })}
                      >
                        {t('confirmRemove')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={pending}
                        onClick={() => setRemoving(null)}
                      >
                        {t('cancel')}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={pending}
                        onClick={() => openEditor(contact)}
                      >
                        {t('edit')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={pending}
                        onClick={() => {
                          setEditor(null);
                          setRemoving(contact.id);
                        }}
                      >
                        {t('remove')}
                      </button>
                    </>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {editable && editor && (
        <form
          key={editing?.id ?? 'new'}
          className="space-y-3"
          onSubmit={submit}
          data-testid="client-contact-form"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="field-label">{t('name')}</span>
              <input
                name="name"
                defaultValue={editing?.name}
                maxLength={120}
                required
                className="input mt-1"
              />
            </label>
            <label className="block">
              <span className="field-label">{t('role')}</span>
              <input name="role" defaultValue={editing?.role ?? ''} maxLength={120} className="input mt-1" />
            </label>
            <label className="block">
              <span className="field-label">{t('phone')}</span>
              <input
                name="phone"
                defaultValue={editing?.phone ?? ''}
                type="tel"
                maxLength={20}
                dir="ltr"
                className="input mt-1"
              />
            </label>
            <label className="block">
              <span className="field-label">{t('email')}</span>
              <input
                name="email"
                defaultValue={editing?.email ?? ''}
                type="email"
                maxLength={254}
                dir="ltr"
                className="input mt-1"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" disabled={pending} className="btn btn-primary btn-sm">
              {t('save')}
            </button>
            <button
              type="button"
              disabled={pending}
              className="btn btn-secondary btn-sm"
              onClick={() => setEditor(null)}
            >
              {t('cancel')}
            </button>
          </div>
        </form>
      )}
      {message && (
        <p className="text-sm" role={message === 'saved' ? 'status' : 'alert'}>
          {t(message)}
        </p>
      )}
    </section>
  );
}
