'use client';

import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import {
  CreateButton,
  Input,
  Money,
  PageHeader,
  recordHref,
  RecordTrigger,
  Select,
  sortRows,
  type SortDir,
  Table,
  Td,
  Th,
} from '@/ui';
import type { SearchParams } from '@/ui/list-model';
import { normalizeName } from '../../domain/party';
import { createClientAction } from './actions';
import { ClientForm, EMPTY_CLIENT } from './client-form';

export interface ClientListRow {
  id: string;
  code: string;
  archiveCode?: string | null;
  name: string;
  kind: 'company' | 'person' | null;
  status: 'active' | 'archived' | null;
  activity?: 'ongoing' | 'dormant';
  revenueHtCentimes?: number;
  remainingCentimes?: number;
  hasOverduePayment?: boolean;
}

const activityFilters = ['ongoing', 'dormant'] as const;
const sortDirections = ['asc', 'desc'] as const;
const sortArrows = {
  asc: 'm3 7.5 3-3 3 3',
  desc: 'm3 4.5 3 3 3-3',
  none: 'm3 4.5 3-3 3 3m-6 3 3 3 3-3',
};
type ClientSortKey = 'code' | 'kind' | 'name' | 'revenue' | 'remaining' | 'status';
type ClientSort = { key: ClientSortKey; dir: SortDir };

export function ClientsManager({
  summary,
  clients,
  zones,
  path,
  q,
  canCreate,
  canOverride,
  showActivityFilters,
  showFinance,
}: {
  summary: ReactNode;
  clients: ClientListRow[];
  zones: { id: string; name: string }[];
  path: string;
  q: SearchParams;
  canCreate: boolean;
  canOverride: boolean;
  showActivityFilters: boolean;
  showFinance: boolean;
}) {
  const t = useTranslations('masterData.clients');
  const list = useTranslations('list');
  const [search, setSearch] = useState(typeof q.q === 'string' ? q.q : '');
  const [creating, setCreating] = useState(false);
  const [activityFilter, setActivityFilter] = useState<ClientListRow['activity']>();
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [sort, setSort] = useState<ClientSort | null>(null);
  const query = normalizeName(search);
  const filtered = clients.filter(
    (client) =>
      (!showActivityFilters || !activityFilter || client.activity === activityFilter) &&
      (!showFinance || !overdueOnly || client.hasOverduePayment) &&
      [client.name, client.code, client.archiveCode].some((value) =>
        normalizeName(value ?? '').includes(query),
      ),
  );
  const kindLabel = (row: ClientListRow) =>
    row.kind === null ? '—' : t(row.kind === 'company' ? 'kindCompany' : 'kindPerson');
  const statusLabel = (row: ClientListRow) =>
    row.status === null ? '—' : t(row.status === 'archived' ? 'archivedBadge' : 'activeBadge');
  const columns: { key: ClientSortKey; label: string; numeric?: boolean; hidden?: boolean }[] = [
    { key: 'code', label: t('code') },
    { key: 'kind', label: t('kind') },
    { key: 'name', label: t('name') },
    { key: 'revenue', label: t('finance.revenue'), numeric: true, hidden: !showFinance },
    { key: 'remaining', label: t('finance.remaining'), numeric: true, hidden: !showFinance },
    { key: 'status', label: t('status') },
  ];
  const visibleColumns = columns.filter(({ hidden }) => !hidden);
  const activeSort = sort && visibleColumns.some(({ key }) => key === sort.key) ? sort : null;
  const visible = sortRows(filtered, activeSort, {
    code: (row) => row.code,
    kind: kindLabel,
    name: (row) => row.name,
    revenue: (row) => row.revenueHtCentimes,
    remaining: (row) => row.remainingCentimes,
    status: statusLabel,
  });

  return (
    <div className="clients-directory space-y-3">
      <PageHeader
        title={t('title')}
        actions={
          <>
            <div className="record-list-controls">
              <Input
                type="search"
                className="module-search-input"
                value={search}
                placeholder={list('search')}
                aria-label={t('directorySearch')}
                onChange={(event) => setSearch(event.target.value)}
                data-testid="clients-search"
              />
              {canCreate && (
                <CreateButton
                  label={t('new')}
                  onClick={() => setCreating(!creating)}
                  aria-expanded={creating}
                  aria-controls="client-create-panel"
                  data-testid="client-add"
                />
              )}
            </div>
            {(showActivityFilters || showFinance) && (
              <div className="client-directory-filters" role="group" aria-label={t('directoryFilters.label')}>
                {showActivityFilters &&
                  activityFilters.map((filter) => (
                    <button
                      key={filter}
                      type="button"
                      aria-pressed={activityFilter === filter}
                      onClick={() =>
                        setActivityFilter((current) => (current === filter ? undefined : filter))
                      }
                      data-testid={`clients-filter-${filter}`}
                    >
                      {t(`directoryFilters.${filter}`)}
                    </button>
                  ))}
                {showFinance && (
                  <button
                    type="button"
                    aria-pressed={overdueOnly}
                    onClick={() => setOverdueOnly((current) => !current)}
                    data-testid="clients-filter-overdue"
                  >
                    {t('directoryFilters.overdue')}
                  </button>
                )}
              </div>
            )}
            <Select
              className="client-directory-sort md:hidden"
              aria-label={t('directorySort.label')}
              value={activeSort ? `${activeSort.key}:${activeSort.dir}` : ''}
              onChange={(event) => {
                const [key, dir] = event.target.value.split(':');
                const column = visibleColumns.find((candidate) => candidate.key === key);
                setSort(column ? { key: column.key, dir: dir === 'desc' ? 'desc' : 'asc' } : null);
              }}
            >
              <option value="">{t('directorySort.label')}</option>
              {visibleColumns.flatMap(({ key, label }) =>
                sortDirections.map((dir) => (
                  <option key={`${key}:${dir}`} value={`${key}:${dir}`}>
                    {label} · {t(`directorySort.${dir}`)}
                  </option>
                )),
              )}
            </Select>
            <p className="sr-only" role="status">
              {t('directoryCount', { count: visible.length })}
            </p>
          </>
        }
      />
      {summary}
      {canCreate && (
        <div id="client-create-panel" className="module-surface p-3" hidden={!creating}>
          {creating && (
            <ClientForm
              initial={EMPTY_CLIENT}
              zones={zones}
              submitLabel={t('add')}
              canOverride={canOverride}
              onSubmit={createClientAction}
              onSaved={() => setSearch('')}
              testId="client-new"
            />
          )}
        </div>
      )}
      {visible.length > 0 ? (
        <Table aria-label={t('title')} className="client-table" data-testid="clients-table">
          <thead>
            <tr>
              {visibleColumns.map(({ key, label, numeric }) => {
                const direction = activeSort?.key === key ? activeSort.dir : undefined;
                const nextDirection = direction === 'asc' || (!direction && numeric) ? 'desc' : 'asc';
                return (
                  <Th
                    key={key}
                    className={key === 'name' ? 'client-name-column' : undefined}
                    numeric={numeric}
                    aria-sort={direction && (direction === 'asc' ? 'ascending' : 'descending')}
                  >
                    <button
                      type="button"
                      className="client-sort-button"
                      aria-label={list('sortBy', { column: label })}
                      data-testid={`client-sort-${key}`}
                      onClick={() => setSort({ key, dir: nextDirection })}
                    >
                      {label}
                      <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
                        <path
                          d={sortArrows[direction ?? 'none']}
                          stroke="currentColor"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </button>
                  </Th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visible.map((client) => (
              <tr className="record-row" key={client.id} data-testid={`client-${client.name}`}>
                <Td>
                  <bdi dir="ltr" className="client-code">
                    {client.code || '—'}
                  </bdi>
                </Td>
                <Td>{kindLabel(client)}</Td>
                <Td className="client-name-column">
                  <RecordTrigger href={recordHref(path, q, client.id)}>
                    <bdi>{client.name}</bdi>
                  </RecordTrigger>
                </Td>
                {showFinance && (
                  <Td numeric data-testid="client-revenue">
                    {client.revenueHtCentimes === undefined ? (
                      '—'
                    ) : (
                      <Money centimes={client.revenueHtCentimes} />
                    )}
                  </Td>
                )}
                {showFinance && (
                  <Td numeric data-testid="client-remaining">
                    {client.remainingCentimes === undefined ? (
                      '—'
                    ) : (
                      <Money centimes={client.remainingCentimes} />
                    )}
                  </Td>
                )}
                <Td>
                  <span
                    className="client-state"
                    data-state={client.status ?? undefined}
                    data-testid={client.status === 'archived' ? 'client-archived' : undefined}
                  >
                    {statusLabel(client)}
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
    </div>
  );
}
