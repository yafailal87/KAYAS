import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Fragment } from 'react';
import {
  findOriginalDocuments,
  findPublicOriginalDocuments,
  originalDocumentHref,
} from '@/app/shell/crm/original-documents';
import { clientsHref } from '@/i18n/client-paths';
import type { KayasHistory, KayasHistoryClient, KayasHistoryDocument } from '@/lib/kayas-history';
import { normalizeName } from '@/modules/master-data';
import { ClientForm, EMPTY_CLIENT } from '@/modules/master-data/ui/clients/client-form';
import { formatM3 } from '@/modules/operations/ui/format';
import type { SessionUser } from '@/modules/platform-security';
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
import { linkArchivedClientAction } from './archive-client-actions';

type SourceLinks = ReadonlyMap<string, string>;
type ClientEdit = { zones: { id: string; name: string }[]; canOverride: boolean };

function sourceReferences(source: string) {
  return source.split(' | ').map((label) => {
    // Deliveries and sales preserve different workbook/row separators in their original provenance.
    const path = /^(.+?\.(?:xlsx|xls|pdf))(?:#.+:\d+| · .+ · ligne \d+)$/iu.exec(label)?.[1];
    return { label, path: path?.normalize('NFC') };
  });
}

function HistorySource({ source, links }: { source: string; links: SourceLinks }) {
  return (
    <bdi className="client-history-source">
      {sourceReferences(source).map(({ label, path }, index) => {
        const href = path ? links.get(path) : undefined;
        return (
          <Fragment key={label}>
            {index > 0 && ' | '}
            {href ? (
              <a href={href} className="underline" download>
                {label}
              </a>
            ) : (
              label
            )}
          </Fragment>
        );
      })}
    </bdi>
  );
}

async function loadSourceLinks(
  locale: string,
  user: SessionUser | null,
  rows: readonly { source?: string | null }[],
): Promise<SourceLinks> {
  const sourcePaths = new Set<string>();
  for (const { source } of rows) {
    if (!source) continue;
    for (const { path } of sourceReferences(source)) {
      if (path) sourcePaths.add(path);
    }
  }
  const paths = [...sourcePaths];
  const originals = user
    ? await findOriginalDocuments(user, paths)
    : await findPublicOriginalDocuments(paths);
  return new Map(
    originals.map(({ id, relativePath }) => [
      relativePath.normalize('NFC'),
      originalDocumentHref(locale, id),
    ]),
  );
}

export async function KayasHistoryClients({
  locale,
  query,
  review,
  user,
  showLiveLink = false,
}: {
  locale: string;
  query: SearchParams;
  review: KayasHistory;
  user: SessionUser | null;
  showLiveLink?: boolean;
}) {
  const [t, list, archive, pilot, sites] = await Promise.all([
    getTranslations('masterData.clients'),
    getTranslations('list'),
    getTranslations('historyImport.archive'),
    getTranslations('historyImport.pilot'),
    getTranslations('masterData.sites'),
  ]);
  const path = clientsHref(locale);
  const search = typeof query.q === 'string' ? query.q.slice(0, 100) : '';
  const withinArchive =
    query.view === 'unmatched' ? 'unmatched' : query.view === 'purchases' ? 'purchases' : null;
  const filters = { q: search, page: query.page, view: withinArchive ?? undefined };
  const term = normalizeName(search);
  const matches = (...values: (string | null | undefined)[]) =>
    values.some((value) => normalizeName(value ?? '').includes(term));
  const clients = review.clients.filter(({ name, code }) => matches(name, code));
  const documents = review.unmatched.filter(
    (entry) =>
      (withinArchive === 'purchases' ? !!entry.supplier : !entry.supplier) &&
      matches(entry.client, entry.supplier, entry.number, entry.date),
  );
  const clientPage = paginate(clients, filters);
  const documentPage = paginate(documents, filters);
  const page = withinArchive ? documentPage : clientPage;
  const selected = review.clients.find(({ key }) => key === query.record);
  const sourceLinks = withinArchive ? await loadSourceLinks(locale, user, documentPage.rows) : new Map();

  return (
    <div className="clients-directory space-y-3" data-testid="kayas-client-history">
      <PageHeader
        title={withinArchive ? archive(withinArchive) : t('title')}
        actions={
          <>
            <ListSearch
              query={search}
              resetHref={hrefWith(path, {}, { view: withinArchive })}
              inputTestId="clients-search"
            />
            {withinArchive && (
              <Link href={path} className="text-sm underline" prefetch={false}>
                {t('title')}
              </Link>
            )}
            {showLiveLink && (
              <Link
                href={hrefWith(path, {}, { view: 'live' })}
                className="text-sm underline"
                prefetch={false}
              >
                {pilot('live')}
              </Link>
            )}
          </>
        }
      />
      {!withinArchive && (
        <ModuleSummary
          items={[
            { label: t('title'), value: review.stats.clients, icon: 'records' },
            { label: sites('title'), value: review.stats.sites, icon: 'business' },
            { label: archive('deliveries'), value: review.stats.deliveries, icon: 'active' },
            { label: archive('period'), value: `${review.stats.from} – ${review.stats.to}`, icon: 'pending' },
          ]}
        />
      )}
      {page.total === 0 ? (
        <EmptyState title={list('noMatch')} />
      ) : withinArchive ? (
        <HistoryDocuments documents={documentPage.rows} sourceLinks={sourceLinks} counterparty />
      ) : (
        <Table
          aria-label={t('title')}
          className="client-table kayas-history-table"
          data-testid="clients-table"
        >
          <thead>
            <tr>
              <Th>{t('code')}</Th>
              <Th className="client-name-column">{t('name')}</Th>
              <Th>{archive('plant')}</Th>
              <Th numeric>{sites('title')}</Th>
              <Th numeric>{archive('deliveries')}</Th>
            </tr>
          </thead>
          <tbody>
            {clientPage.rows.map((client) => (
              <tr key={client.key} className="record-row">
                <Td>
                  <bdi dir="ltr" className="client-code">
                    {client.code ?? '—'}
                  </bdi>
                </Td>
                <Td className="client-name-column">
                  <RecordTrigger href={recordHref(path, filters, client.key)}>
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
      )}
      {page.pages > 1 && (
        <Pagination
          page={page}
          path={path}
          q={filters}
          labels={{
            prev: list('prev'),
            next: list('next'),
            nav: list('pageNav'),
            range: list('range', { from: page.from, to: page.to, total: page.total }),
          }}
        />
      )}
      {selected && !withinArchive && (
        <KayasArchivedClientRecord
          key={selected.key}
          locale={locale}
          client={selected}
          user={user}
          filters={filters}
          query={query}
        />
      )}
    </div>
  );
}

async function HistoryDocuments({
  documents,
  sourceLinks,
  counterparty = false,
}: {
  documents: KayasHistoryDocument[];
  sourceLinks: SourceLinks;
  counterparty?: boolean;
}) {
  const t = await getTranslations('historyImport.archive');
  const history = await getTranslations('historyImport');
  if (!documents.length) return <EmptyState title={t('noDocuments')} />;
  return (
    <Table aria-label={t('documents')}>
      <thead>
        <tr>
          <Th>{t('type')}</Th>
          <Th>{t('reference')}</Th>
          <Th>{t('date')}</Th>
          {counterparty && <Th>{t('counterparty')}</Th>}
          <Th numeric>{history('amount')}</Th>
          <Th>{t('evidence')}</Th>
          <Th>{t('source')}</Th>
        </tr>
      </thead>
      <tbody>
        {documents.map((entry) => (
          <tr key={`${entry.kind}:${entry.source}:${entry.number ?? ''}`}>
            <Td>{t(entry.supplier ? 'purchase' : entry.kind)}</Td>
            <Td>
              <bdi dir="ltr">{entry.number ?? entry.invoiceNumber ?? '—'}</bdi>
            </Td>
            <Td>
              <bdi dir="ltr">{entry.date ?? '—'}</bdi>
            </Td>
            {counterparty && <Td>{entry.supplier ?? entry.client ?? '—'}</Td>}
            <Td numeric>{entry.amountCentimes === null ? '—' : <Money centimes={entry.amountCentimes} />}</Td>
            <Td>
              <StatusPill status={entry.confirmed ? 'ontrack' : 'due'}>
                {t(entry.confirmed ? 'documented' : 'review')}
              </StatusPill>
            </Td>
            <Td>
              <HistorySource source={entry.source} links={sourceLinks} />
            </Td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

export async function KayasArchivedClientRecord({
  locale,
  client,
  user,
  filters,
  query,
  edit,
  embedded = false,
}: {
  locale: string;
  client: KayasHistoryClient;
  user: SessionUser | null;
  filters: SearchParams;
  query: SearchParams;
  edit?: ClientEdit;
  embedded?: boolean;
}) {
  const path = clientsHref(locale);
  const [t, archive, pilot, sites, sourceLinks] = await Promise.all([
    getTranslations('masterData.clients'),
    getTranslations('historyImport.archive'),
    getTranslations('historyImport.pilot'),
    getTranslations('masterData.sites'),
    loadSourceLinks(locale, user, [client, ...client.sites, ...client.documents, ...client.deliveries]),
  ]);
  const activeSite = client.sites.find(
    ({ key }) => (embedded ? query.archiveSite : query.clientOpsSite) === key,
  );
  const deliveries = activeSite
    ? client.deliveries.filter((entry) =>
        activeSite.code
          ? entry.siteCode === activeSite.code
          : entry.site && normalizeName(entry.site) === normalizeName(activeSite.name),
      )
    : client.deliveries;
  const payments = client.documents.filter(({ kind }) => kind === 'payment');
  const documents = client.documents.filter(({ kind }) => kind !== 'payment');
  const record = { ...filters, record: client.key };
  const deliveryTab: Record<string, string> = embedded
    ? { tab: 'source-history', archiveTab: 'deliveries' }
    : { tab: 'deliveries' };
  const siteFilter = embedded ? 'archiveSite' : 'clientOpsSite';
  const details = [
    [t('name'), client.name],
    [archive('plant'), pilot(`plants.${client.plant}`)],
    [t('code'), client.code],
    [t('phone'), client.phone],
    [t('ice'), client.ice],
    [t('billingAddress'), client.address],
  ];
  const tabs = [
    {
      id: 'details',
      label: archive('details'),
      content: edit ? (
        <ClientForm
          initial={{
            ...EMPTY_CLIENT,
            name: client.name,
            phone: client.phone ?? '',
            ice: client.ice ?? '',
            billingAddress: client.address ?? '',
          }}
          zones={edit.zones}
          submitLabel={t('save')}
          canOverride={edit.canOverride}
          onSubmit={linkArchivedClientAction.bind(null, client.key)}
          testId="client-edit"
          compact
          requireKindSelection
        />
      ) : (
        <dl className="client-record-fields">
          {details.map(([label, value], index) => (
            <div key={label} className={index === 0 ? 'client-record-name-field' : undefined}>
              <dt className="text-sm text-muted">{label}</dt>
              <dd>
                <bdi>{value ?? '—'}</bdi>
              </dd>
            </div>
          ))}
          {client.source && (
            <div className="client-record-wide-field">
              <dt className="text-sm text-muted">{archive('source')}</dt>
              <dd>
                <HistorySource source={client.source} links={sourceLinks} />
              </dd>
            </div>
          )}
        </dl>
      ),
    },
    {
      id: 'sites',
      label: sites('title'),
      content:
        client.sites.length > 0 ? (
          <Table aria-label={sites('title')}>
            <thead>
              <tr>
                <Th>{sites('label')}</Th>
                <Th>{t('code')}</Th>
                <Th>{archive('source')}</Th>
              </tr>
            </thead>
            <tbody>
              {client.sites.map((site) => (
                <tr key={site.key}>
                  <Td>
                    <Link
                      className="underline"
                      prefetch={false}
                      scroll={false}
                      href={hrefWith(path, record, { ...deliveryTab, [siteFilter]: site.key }, siteFilter)}
                    >
                      {site.name}
                    </Link>
                  </Td>
                  <Td>
                    <bdi dir="ltr">{site.code ?? '—'}</bdi>
                  </Td>
                  <Td>{site.source ? <HistorySource source={site.source} links={sourceLinks} /> : '—'}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <EmptyState title={sites('empty')} />
        ),
    },
    {
      id: 'deliveries',
      label: archive('deliveries'),
      content: (
        <>
          {activeSite && (
            <Link
              className="mb-3 inline-block text-sm underline"
              prefetch={false}
              scroll={false}
              href={hrefWith(path, record, deliveryTab)}
            >
              {archive('allDeliveries')}
            </Link>
          )}
          {deliveries.length === 0 ? (
            <EmptyState title={archive('noDocuments')} />
          ) : (
            <Table aria-label={archive('deliveries')}>
              <thead>
                <tr>
                  <Th>{archive('reference')}</Th>
                  <Th>{archive('date')}</Th>
                  <Th>{sites('label')}</Th>
                  <Th>{archive('type')}</Th>
                  <Th numeric>m³</Th>
                  <Th>{t('status')}</Th>
                  <Th>{archive('source')}</Th>
                </tr>
              </thead>
              <tbody>
                {deliveries.map((entry) => (
                  <tr key={`${entry.plant}:${entry.bl}`}>
                    <Td>
                      <bdi dir="ltr">{entry.bl}</bdi>
                    </Td>
                    <Td>
                      <bdi dir="ltr">{entry.date}</bdi>
                    </Td>
                    <Td>{entry.site ?? '—'}</Td>
                    <Td>{entry.concreteType ?? '—'}</Td>
                    <Td numeric>{entry.volumeL === null ? '—' : formatM3(entry.volumeL)}</Td>
                    <Td>
                      <StatusPill
                        status={
                          entry.status === 'unverified'
                            ? 'due'
                            : entry.status === 'cancelled'
                              ? 'cancelled'
                              : 'ontrack'
                        }
                      >
                        {archive(entry.status)}
                      </StatusPill>
                    </Td>
                    <Td>
                      <HistorySource source={entry.source} links={sourceLinks} />
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </>
      ),
    },
    {
      id: 'documents',
      label: archive('documents'),
      content: <HistoryDocuments documents={documents} sourceLinks={sourceLinks} />,
    },
    {
      id: 'finance',
      label: pilot('finance'),
      content: (
        <div className="space-y-3">
          <p className="text-sm text-muted">{archive('balanceUnverified')}</p>
          <HistoryDocuments documents={payments} sourceLinks={sourceLinks} />
        </div>
      ),
    },
  ];
  const initialTab = embedded ? query.archiveTab : query.tab;
  const content = (
    <ClientRecordTabs
      label={t('recordTabs.label')}
      tabs={tabs}
      links={null}
      summary={null}
      initialTab={typeof initialTab === 'string' ? initialTab : 'details'}
    />
  );
  if (embedded) return content;
  return (
    <RecordDialog
      className="client-record-dialog"
      title={<bdi>{client.name}</bdi>}
      closeHref={recordHref(path, filters)}
    >
      {content}
    </RecordDialog>
  );
}
