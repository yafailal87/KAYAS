'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState, useTransition } from 'react';
import {
  CreateButton,
  Input,
  ModuleSummary,
  PageHeader,
  RecordDialog,
  RecordTrigger,
  Table,
  Td,
  Th,
} from '@/ui';
import { normalizeName } from '../../domain/party';
import { SUPPLIER_CATEGORIES, type SupplierCategory } from '../../domain/supplier';
import { CancelButton, EditButton, type Message, Notice } from '../read-mode';
import {
  archiveSupplierAction,
  createSupplierAction,
  updateSupplierAction,
  type SupplierActionResult,
} from './actions';

export interface SupplierRow {
  id: string;
  code: string;
  name: string;
  category: SupplierCategory;
  ice: string;
  phone: string;
  paymentTermsDays: number;
  leadTimeDays: number | null;
  status: 'active' | 'archived';
}

const input = 'input mt-1';
type OpenView = { kind: 'new' } | { kind: 'details' | 'edit'; id: string } | null;

/** Office, owner and partner create and edit; owner and partner archive (the server checks again on every write). */
export function SuppliersManager({
  suppliers,
  canWrite,
  canArchive,
}: {
  suppliers: SupplierRow[];
  canWrite: boolean;
  canArchive: boolean;
}) {
  const t = useTranslations('masterData.suppliers');
  const labels = useTranslations('recordList');
  const list = useTranslations('list');
  const router = useRouter();
  const [message, setMessage] = useState<Message | null>(null);
  const [open, setOpen] = useState<OpenView>(null);
  const [search, setSearch] = useState('');
  const [pending, startTransition] = useTransition();
  const selected =
    open && open.kind !== 'new' ? suppliers.find((supplier) => supplier.id === open.id) : undefined;
  const query = normalizeName(search);
  const shown = suppliers.filter((supplier) =>
    [supplier.name, supplier.code].some((value) => normalizeName(value).includes(query)),
  );
  const active = suppliers.filter((supplier) => supplier.status === 'active').length;
  const status = (supplier: SupplierRow) =>
    supplier.status === 'archived' ? t('archivedBadge') : labels('activeStatus');

  function submit(
    id: string,
    event: FormEvent<HTMLFormElement>,
    action: (input: unknown) => Promise<SupplierActionResult>,
  ) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) ?? '');
    const value = {
      name: text('name'),
      category: text('category'),
      ice: text('ice'),
      phone: text('phone'),
      paymentTermsDays: text('paymentTermsDays') === '' ? undefined : Number(text('paymentTermsDays')),
      leadTimeDays: text('leadTimeDays') === '' ? null : Number(text('leadTimeDays')),
    };
    startTransition(async () => {
      const result = await action(value);
      if (result.ok) {
        setMessage({ id, text: t('saved'), ok: true });
        if (id === 'new') {
          setOpen((current) => (current?.kind === 'new' ? null : current));
          setSearch('');
        } else {
          setOpen((current) =>
            current?.kind === 'edit' && current.id === id ? { kind: 'details', id } : current,
          );
        }
        router.refresh();
        return;
      }
      setMessage({
        id,
        ok: false,
        text:
          result.error === 'DUPLICATE_ICE'
            ? t('duplicateIce')
            : result.error === 'INVALID'
              ? t('invalid')
              : t('error'),
      });
    });
  }

  function archive(id: string) {
    startTransition(async () => {
      const result = await archiveSupplierAction(id);
      setMessage({ id, text: result.ok ? t('saved') : t('error'), ok: result.ok });
      if (result.ok) router.refresh();
    });
  }

  const fields = (s?: SupplierRow) => (
    <>
      <label className="block">
        <span className="field-label">{t('name')}</span>
        <input name="name" defaultValue={s?.name} maxLength={120} required className={input} />
      </label>
      <label className="block">
        <span className="field-label">{t('category')}</span>
        <select name="category" defaultValue={s?.category ?? 'other'} className={input}>
          {SUPPLIER_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {t(`categories.${c}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="field-label">{t('ice')}</span>
        <input name="ice" defaultValue={s?.ice} inputMode="numeric" dir="ltr" className={input} />
      </label>
      <label className="block">
        <span className="field-label">{t('phone')}</span>
        <input name="phone" defaultValue={s?.phone} type="tel" dir="ltr" className={input} />
      </label>
      <label className="block">
        <span className="field-label">{t('paymentTerms')}</span>
        <input
          name="paymentTermsDays"
          type="number"
          min={0}
          max={365}
          defaultValue={s?.paymentTermsDays ?? 30}
          dir="ltr"
          className={input}
        />
      </label>
      <label className="block">
        <span className="field-label">{t('leadTime')}</span>
        <input
          name="leadTimeDays"
          type="number"
          min={0}
          max={120}
          defaultValue={s?.leadTimeDays ?? ''}
          dir="ltr"
          className={input}
          data-testid="supplier-lead-time"
        />
      </label>
    </>
  );

  const facts = selected && [
    {
      label: t('code'),
      value: (
        <bdi dir="ltr" className="record-code">
          {selected.code}
        </bdi>
      ),
    },
    { label: t('category'), value: t(`categories.${selected.category}`) },
    { label: labels('status'), value: status(selected) },
    { label: t('ice'), value: <bdi dir="ltr">{selected.ice || '—'}</bdi> },
    { label: t('phone'), value: <bdi dir="ltr">{selected.phone || '—'}</bdi> },
    { label: t('paymentTerms'), value: selected.paymentTermsDays },
    { label: t('leadTime'), value: selected.leadTimeDays ?? '—' },
  ];
  return (
    <div className="space-y-4">
      <PageHeader
        title={t('title')}
        actions={
          <div className="record-list-controls">
            <Input
              type="search"
              className="module-search-input"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={labels('search')}
              aria-label={labels('search')}
              data-testid="supplier-search"
            />
            {canWrite && open?.kind !== 'new' && (
              <CreateButton
                label={t('new')}
                onClick={() => setOpen({ kind: 'new' })}
                data-testid="supplier-add"
              />
            )}
          </div>
        }
      />
      <ModuleSummary
        items={[
          { label: labels('total'), value: suppliers.length, icon: 'records' },
          { label: labels('active'), value: active, icon: 'active' },
          { label: labels('archived'), value: suppliers.length - active, icon: 'archived' },
          {
            label: labels('categories'),
            value: new Set(suppliers.map((supplier) => supplier.category)).size,
            icon: 'business',
          },
        ]}
      />
      {!selected && <Notice message={message} testId="supplier-message" />}
      {open?.kind === 'new' && canWrite && (
        <section className="form-band">
          <h2 className="mb-3 text-xl">{t('new')}</h2>
          <form
            onSubmit={(e) => submit('new', e, createSupplierAction)}
            className="grid gap-3 sm:grid-cols-3"
            data-testid="supplier-new"
          >
            {fields()}
            <div className="flex items-end gap-3">
              <button type="submit" className="btn btn-primary btn-sm" disabled={pending}>
                {t('add')}
              </button>
              <CancelButton onClick={() => setOpen(null)} />
            </div>
            <Notice message={message} id="new" testId="supplier-message" />
          </form>
        </section>
      )}
      {shown.length > 0 ? (
        <Table aria-label={t('title')} data-testid="suppliers-table">
          <thead>
            <tr>
              <Th>{t('name')}</Th>
              <Th>{t('code')}</Th>
              <Th>{t('category')}</Th>
              <Th>{t('phone')}</Th>
              <Th>{labels('status')}</Th>
            </tr>
          </thead>
          <tbody>
            {shown.map((supplier) => (
              <tr className="record-row" key={supplier.id} data-testid={`supplier-${supplier.name}`}>
                <Td>
                  <RecordTrigger onClick={() => setOpen({ kind: 'details', id: supplier.id })}>
                    <bdi>{supplier.name}</bdi>
                  </RecordTrigger>
                </Td>
                <Td>
                  <bdi dir="ltr" className="record-code">
                    {supplier.code}
                  </bdi>
                </Td>
                <Td>{t(`categories.${supplier.category}`)}</Td>
                <Td>
                  <bdi dir="ltr">{supplier.phone || '—'}</bdi>
                </Td>
                <Td>
                  <span
                    className="rounded-full bg-band px-2 py-1 text-xs text-ink"
                    data-testid={supplier.status === 'archived' ? 'supplier-archived' : undefined}
                  >
                    {status(supplier)}
                  </span>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : (
        <p className="module-surface p-4 text-sm text-muted" role="status">
          {list('noMatch')}
        </p>
      )}
      {selected && facts && (
        <RecordDialog
          key={selected.id}
          title={<bdi>{selected.name}</bdi>}
          onClose={() => {
            setOpen(null);
            setMessage(null);
          }}
        >
          {open?.kind === 'edit' && canWrite && selected.status === 'active' ? (
            <form
              onSubmit={(event) =>
                submit(selected.id, event, (value) => updateSupplierAction(selected.id, value))
              }
              className="grid gap-3 sm:grid-cols-2"
              data-testid="supplier-edit-form"
            >
              {fields(selected)}
              <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                <button type="submit" className="btn btn-primary btn-sm" disabled={pending}>
                  {t('save')}
                </button>
                <CancelButton onClick={() => setOpen({ kind: 'details', id: selected.id })} />
              </div>
              <Notice message={message} id={selected.id} testId="supplier-message" />
            </form>
          ) : (
            <>
              <dl className="record-facts">
                {facts.map(({ label, value }) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              {selected.status === 'active' && (
                <div className="flex flex-wrap items-center gap-3">
                  {canWrite && (
                    <EditButton
                      onClick={() => setOpen({ kind: 'edit', id: selected.id })}
                      testId="supplier-edit"
                    />
                  )}
                  {canArchive && (
                    <button
                      type="button"
                      onClick={() => archive(selected.id)}
                      disabled={pending}
                      className="btn btn-danger btn-sm"
                      data-testid="supplier-archive"
                    >
                      {t('archive')}
                    </button>
                  )}
                </div>
              )}
              {message?.id === selected.id && (
                <p role={message.ok ? 'status' : 'alert'} className="text-sm" data-testid="supplier-message">
                  {message.text}
                </p>
              )}
            </>
          )}
        </RecordDialog>
      )}
    </div>
  );
}
