'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button, Input, recordHref, RecordTrigger, Table, Td, Th } from '@/ui';
import type { SearchParams } from '@/ui/list-model';
import { normalizeName } from '../../domain/party';
import { createClientAction } from './actions';
import { ClientForm, EMPTY_CLIENT } from './client-form';

export interface ClientListRow {
  id: string;
  code: string;
  name: string;
  kind: 'company' | 'person';
  status: 'active' | 'archived';
}

export function ClientsManager({
  clients,
  zones,
  path,
  q,
  canCreate,
  canOverride,
}: {
  clients: ClientListRow[];
  zones: { id: string; name: string }[];
  path: string;
  q: SearchParams;
  canCreate: boolean;
  canOverride: boolean;
}) {
  const t = useTranslations('masterData.clients');
  const list = useTranslations('list');
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const query = normalizeName(search);
  const visible = clients.filter((client) =>
    [client.name, client.code].some((value) => normalizeName(value).includes(query)),
  );

  return (
    <div className="clients-directory space-y-3">
      <div className="module-surface p-3">
        <div className="clients-toolbar">
          <Input
            type="search"
            className="clients-query"
            value={search}
            placeholder={t('directorySearch')}
            aria-label={t('directorySearch')}
            onChange={(event) => setSearch(event.target.value)}
            data-testid="clients-search"
          />
          <p className="clients-count" role="status">
            {t('directoryCount', { count: visible.length })}
          </p>
          {canCreate && (
            <Button
              onClick={() => setCreating(!creating)}
              aria-expanded={creating}
              aria-controls="client-create-panel"
              data-testid="client-add"
            >
              <span aria-hidden="true">+</span> {t('new')}
            </Button>
          )}
        </div>
        {canCreate && (
          <div id="client-create-panel" hidden={!creating}>
            {creating && (
              <div className="mt-4 border-t border-rule pt-4">
                <ClientForm
                  initial={EMPTY_CLIENT}
                  zones={zones}
                  submitLabel={t('add')}
                  canOverride={canOverride}
                  onSubmit={createClientAction}
                  onSaved={() => setSearch('')}
                  testId="client-new"
                />
              </div>
            )}
          </div>
        )}
      </div>
      {visible.length > 0 ? (
        <Table aria-label={t('title')} className="client-table" data-testid="clients-table">
          <thead>
            <tr>
              <Th>{t('name')}</Th>
              <Th>{t('code')}</Th>
              <Th>{t('kind')}</Th>
              <Th>{t('status')}</Th>
            </tr>
          </thead>
          <tbody>
            {visible.map((client) => (
              <tr className="record-row" key={client.id} data-testid={`client-${client.name}`}>
                <Td>
                  <RecordTrigger href={recordHref(path, q, client.id)}>
                    <bdi>{client.name}</bdi>
                  </RecordTrigger>
                </Td>
                <Td>
                  <bdi dir="ltr" className="client-code">
                    {client.code}
                  </bdi>
                </Td>
                <Td>{client.kind === 'company' ? t('kindCompany') : t('kindPerson')}</Td>
                <Td>
                  <span
                    className="client-state"
                    data-state={client.status}
                    data-testid={client.status === 'archived' ? 'client-archived' : undefined}
                  >
                    {client.status === 'archived' ? t('archivedBadge') : t('activeBadge')}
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
