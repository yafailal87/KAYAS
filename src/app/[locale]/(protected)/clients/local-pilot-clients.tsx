import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import type { LocalPilotClient, LocalPilotReview } from '@/app/shell/crm/local-pilot-data';
import { clientsHref } from '@/i18n/client-paths';
import { normalizeName } from '@/modules/master-data';
import { formatM3 } from '@/modules/operations/ui/format';
import {
  EmptyState,
  hrefWith,
  ListSearch,
  ModuleSummary,
  Money,
  PageHeader,
  paginate,
  Pagination,
  RecordDialog,
  recordHref,
  RecordTrigger,
  StatusPill,
  Table,
  Td,
  Th,
} from '@/ui';
import type { SearchParams } from '@/ui/list-model';
import { ClientRecordTabs } from './[id]/client-record-tabs';

export async function LocalPilotClients({
  locale,
  query,
  review,
  showFinance,
}: {
  locale: string;
  query: SearchParams;
  review: LocalPilotReview | null;
  showFinance: boolean;
}) {
  const [t, pilot, history, sites, list] = await Promise.all([
    getTranslations('masterData.clients'),
    getTranslations('historyImport.pilot'),
    getTranslations('historyImport'),
    getTranslations('masterData.sites'),
    getTranslations('list'),
  ]);
  const path = clientsHref(locale);
  const search = typeof query.q === 'string' ? query.q.slice(0, 100) : '';
  const listQuery = { q: search, page: query.page };
  const matchingName = normalizeName(search);
  const clients = review?.clients ?? [];
  const filtered = clients.filter(({ name, code }) =>
    [name, code ?? ''].some((value) => normalizeName(value).includes(matchingName)),
  );
  const page = paginate(filtered, listQuery);
  const selected = clients.find(({ key }) => key === query.record);
  return (
    <div className="clients-directory space-y-3" data-testid="local-pilot-clients">
      <PageHeader
        title={pilot('title')}
        actions={
          <>
            <ListSearch query={search} resetHref={path} inputTestId="clients-search" />
            <Link href={hrefWith(path, {}, { view: 'live' })} className="text-sm underline" prefetch={false}>
              {pilot('live')}
            </Link>
          </>
        }
      />
      {review && (
        <ModuleSummary
          items={[
            { label: t('title'), value: review.stats.clients, icon: 'records' },
            { label: sites('title'), value: review.stats.sites, icon: 'business' },
            { label: history('clientDeliveries'), value: review.stats.deliveries, icon: 'active' },
            ...(showFinance
              ? [
                  {
                    label: pilot('unresolvedInvoices'),
                    value: review.stats.unresolvedInvoices,
                    icon: 'warning' as const,
                  },
                ]
              : []),
          ]}
        />
      )}
      {!review ? (
        <EmptyState title={pilot('unavailable')} />
      ) : page.total === 0 ? (
        <EmptyState title={search ? list('noMatch') : history('none')} />
      ) : (
        <>
          <Table aria-label={t('title')} className="client-table" data-testid="clients-table">
            <thead>
              <tr>
                <Th>{t('code')}</Th>
                <Th>{t('name')}</Th>
                <Th>{history('recon.plant')}</Th>
                <Th numeric>{sites('title')}</Th>
                <Th numeric>{t('operations.deliveriesTitle')}</Th>
              </tr>
            </thead>
            <tbody>
              {page.rows.map((client) => (
                <tr key={client.key} className="record-row">
                  <Td>
                    <bdi dir="ltr" className="client-code">
                      {client.code ?? '—'}
                    </bdi>
                  </Td>
                  <Td>
                    <RecordTrigger href={recordHref(path, listQuery, client.key)}>
                      <bdi>{client.name}</bdi>
                    </RecordTrigger>
                    {client.provisional && <p className="text-sm text-muted">{pilot('provisional')}</p>}
                  </Td>
                  <Td>{pilot(`plants.${client.plant}`)}</Td>
                  <Td numeric>{client.sites.length}</Td>
                  <Td numeric>{client.deliveries.length}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
          {page.pages > 1 && (
            <Pagination
              page={page}
              path={path}
              q={listQuery}
              labels={{
                prev: list('prev'),
                next: list('next'),
                nav: list('pageNav'),
                range: list('range', { from: page.from, to: page.to, total: page.total }),
              }}
            />
          )}
        </>
      )}
      {selected && (
        <LocalPilotClientRecord
          key={selected.key}
          client={selected}
          path={path}
          listQuery={listQuery}
          query={query}
          showFinance={showFinance}
        />
      )}
    </div>
  );
}

async function LocalPilotClientRecord({
  client,
  path,
  listQuery,
  query,
  showFinance,
}: {
  client: LocalPilotClient;
  path: string;
  listQuery: SearchParams;
  query: SearchParams;
  showFinance: boolean;
}) {
  const [t, site, history, delivery, note, loads, invoice, pilot] = await Promise.all([
    getTranslations('masterData.clients'),
    getTranslations('masterData.sites'),
    getTranslations('historyImport'),
    getTranslations('operations.deliveries'),
    getTranslations('operations.note'),
    getTranslations('operations.loads'),
    getTranslations('ledger.invoices'),
    getTranslations('historyImport.pilot'),
  ]);
  const sitesByKey = new Map(client.sites.map((item) => [item.key, item.name]));
  const filteredSite = client.sites.find(({ key }) => key === query.clientOpsPilotSite);
  const deliveries = filteredSite
    ? client.deliveries.filter(({ siteKey }) => siteKey === filteredSite.key)
    : client.deliveries;
  const recordUrl = { ...listQuery, record: client.key };
  const sitesPanel =
    client.sites.length > 0 ? (
      <Table aria-label={site('title')}>
        <thead>
          <tr>
            <Th>{site('label')}</Th>
            <Th>{t('code')}</Th>
          </tr>
        </thead>
        <tbody>
          {client.sites.map((item) => (
            <tr key={item.key}>
              <Td>
                <Link
                  href={hrefWith(
                    path,
                    recordUrl,
                    { tab: 'deliveries', clientOpsPilotSite: item.key },
                    'clientOpsPilotSite',
                  )}
                  prefetch={false}
                  scroll={false}
                  className="underline"
                >
                  <bdi>{item.name}</bdi>
                </Link>
              </Td>
              <Td>
                <bdi dir="ltr">{item.code ?? '—'}</bdi>
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    ) : (
      <EmptyState title={site('empty')} />
    );
  const deliveriesPanel = (
    <div className="space-y-3">
      {filteredSite && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>{filteredSite.name}</span>
          <Link
            href={hrefWith(
              path,
              { ...recordUrl, tab: 'deliveries' },
              { clientOpsPilotSite: null },
              'clientOpsPilotSite',
            )}
            prefetch={false}
            scroll={false}
            className="text-sm underline"
          >
            {history('showAll')}
          </Link>
        </div>
      )}
      {deliveries.length > 0 ? (
        <Table aria-label={history('clientDeliveries')}>
          <thead>
            <tr>
              <Th>{delivery('bl')}</Th>
              <Th>{loads('date')}</Th>
              <Th>{site('label')}</Th>
              <Th>{note('type')}</Th>
              <Th numeric>{delivery('volume')}</Th>
            </tr>
          </thead>
          <tbody>
            {deliveries.map((row) => (
              <tr key={`${row.date}:${row.bl}`}>
                <Td>
                  <bdi dir="ltr">{row.bl}</bdi>
                </Td>
                <Td>
                  <bdi dir="ltr">{row.date}</bdi>
                </Td>
                <Td>{row.siteKey === null ? '—' : (sitesByKey.get(row.siteKey) ?? '—')}</Td>
                <Td>{row.concreteType || '—'}</Td>
                <Td numeric>
                  <bdi dir="ltr">{formatM3(row.volumeL)} m³</bdi>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : (
        <EmptyState title={history('none')} />
      )}
    </div>
  );
  const invoicesPanel =
    client.invoices.length > 0 ? (
      <Table aria-label={invoice('title')}>
        <thead>
          <tr>
            <Th>{invoice('number')}</Th>
            <Th>{invoice('invoiceDate')}</Th>
            <Th numeric>{invoice('totalTtc')}</Th>
          </tr>
        </thead>
        <tbody>
          {client.invoices.map((row) => (
            <tr key={row.number}>
              <Td>
                <bdi dir="ltr">{row.number}</bdi>
              </Td>
              <Td>
                <bdi dir="ltr">{row.date}</bdi>
              </Td>
              <Td numeric>
                <Money centimes={row.amountCentimes} />
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    ) : (
      <EmptyState title={pilot('noMatchedInvoices')} />
    );

  return (
    <RecordDialog
      className="client-record-dialog"
      title={
        <>
          {client.code && (
            <bdi className="client-record-code" dir="ltr">
              {client.code}
            </bdi>
          )}
          <bdi>{client.name}</bdi>
        </>
      }
      closeHref={recordHref(path, listQuery)}
    >
      <ClientRecordTabs
        label={t('recordTabs.label')}
        initialTab={typeof query.tab === 'string' ? query.tab : 'sites'}
        links={null}
        summary={
          <dl className="client-record-summary">
            <div>
              <dt>{history('recon.plant')}</dt>
              <dd>{pilot(`plants.${client.plant}`)}</dd>
            </div>
            <div>
              <dt>{history('recon.month')}</dt>
              <dd>{pilot('october')}</dd>
            </div>
            {client.provisional && (
              <div>
                <dt>{t('status')}</dt>
                <dd>{pilot('provisional')}</dd>
              </div>
            )}
          </dl>
        }
        tabs={[
          { id: 'sites', label: site('title'), content: sitesPanel },
          { id: 'deliveries', label: delivery('bl'), content: deliveriesPanel },
          ...(showFinance
            ? [
                { id: 'invoices', label: invoice('title'), content: invoicesPanel },
                {
                  id: 'finance',
                  label: pilot('finance'),
                  content: (
                    <div className="space-y-4">
                      <ModuleSummary
                        items={[
                          {
                            label: t('finance.payments'),
                            value: <StatusPill status="due">{t('finance.unverified')}</StatusPill>,
                            icon: 'pending',
                          },
                          {
                            label: t('finance.remaining'),
                            value: <StatusPill status="due">{t('finance.unverified')}</StatusPill>,
                            icon: 'money',
                          },
                        ]}
                      />
                      <p className="client-record-empty">{t('finance.historyUnverified')}</p>
                    </div>
                  ),
                },
              ]
            : []),
        ]}
      />
    </RecordDialog>
  );
}
