import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { ReactNode } from 'react';
import { getRequestClock } from '@/app/request-clock';
import { clientsHref } from '@/i18n/client-paths';
import { getPool } from '@/lib/db/pools';
import type { KayasHistoryClient } from '@/lib/kayas-history';
import {
  getClient,
  listSellingPrices,
  listSelectableConcreteTypes,
  listSites,
  listZones,
} from '@/modules/master-data';
import { getClientTerms, listClientAliases, listClientReminders, mayOpen } from '@/modules/ledger';
import { ClientSalesPanel } from '@/modules/ledger/ui/clients/client-sales-panel';
import { ClientDetail } from '@/modules/master-data/ui/clients/client-detail';
import { ClientContactsPanel } from '@/modules/master-data/ui/clients/client-contacts-panel';
import { OverridesPanel } from '@/modules/master-data/ui/selling-prices/overrides-panel';
import { SitesPanel } from '@/modules/master-data/ui/sites/sites-panel';
import { canActor, recordMoneyView } from '@/modules/platform-security';
import { requirePagePermission } from '@/modules/platform-security/next';
import { Money, PageHeader, RecordDialog } from '@/ui';
import type { SearchParams } from '@/ui/list-model';
import { KayasArchivedClientRecord } from '../kayas-history-clients';
import { loadClientDocuments } from './client-document-data';
import { ClientDocumentsPanel } from './client-documents';
import { ClientFinancePanel, loadClientFinance } from './client-finance';
import { ClientFollowUp } from './client-follow-up';
import { loadClientOperations } from './client-operations-data';
import {
  ClientDeliveriesPanel,
  ClientHistoricalDeliveriesPanel,
  ClientOrdersPanel,
} from './client-operations';
import { ClientRecordTabs } from './client-record-tabs';
import { addAliasAction, setTermsAction } from './sales-actions';

export async function ClientRecord({
  locale,
  id,
  closeHref,
  query = {},
  archive,
}: {
  locale: string;
  id: string;
  closeHref?: string;
  query?: SearchParams;
  archive?: { client: KayasHistoryClient; filters: SearchParams };
}) {
  setRequestLocale(locale);
  const user = await requirePagePermission(locale, 'parties.read');
  // Price overrides are money: only the owner and support read them (DECISIONS 81).
  const showOverrides = canActor(user, 'selling_prices.read');
  if (showOverrides) await recordMoneyView(getPool('app'), user, 'screen:client-overrides');
  const [client, zones, sites, types, prices] = await Promise.all([
    getClient(getPool('app'), user, id),
    listZones(getPool('app'), user),
    listSites(getPool('app'), user, id),
    listSelectableConcreteTypes(getPool('app'), user),
    showOverrides ? listSellingPrices(getPool('app'), user, { clientId: id }) : Promise.resolve([]),
  ]);
  if (!client) notFound();
  const pool = getPool('app');
  const canEdit = canActor(user, 'parties.write') && client.status === 'active';
  const [aliases, terms] = await Promise.all([
    canActor(user, 'parties.write') ? listClientAliases(getPool('app'), user, id) : Promise.resolve([]),
    getClientTerms(getPool('app'), user, id),
  ]);
  const typeCode = new Map(types.map((type) => [type.id, type.code]));
  const t = await getTranslations('masterData');
  const tStatements = await getTranslations('ledger.statements');
  const title = (
    <>
      <bdi dir="ltr" className="num">
        {client.code}
      </bdi>{' '}
      — <bdi>{client.name}</bdi>
    </>
  );
  const statement = canActor(user, 'statements.client') && (
    <Link
      href={`/${locale}/statements/client/${id}`}
      className="text-sm underline"
      data-testid="client-statement-link"
    >
      {tStatements('link')}
    </Link>
  );
  const details = (
    <>
      {client.iceOverrideReason && (
        <p className="mt-2 text-sm text-muted" data-testid="client-override-reason">
          {t('clients.overrideNote', { reason: client.iceOverrideReason })}
        </p>
      )}
      <ClientDetail
        id={client.id}
        initial={{
          name: client.name,
          kind: client.kind,
          ice: client.ice ?? '',
          phone: client.phone ?? '',
          contactName: client.contactName ?? '',
          billingEmail: client.billingEmail ?? '',
          billingAddress: client.billingAddress ?? '',
          defaultZoneId: client.defaultZoneId ?? '',
          paymentTermsDays: client.paymentTermsDays,
          notes: client.notes ?? '',
        }}
        archived={client.status === 'archived'}
        zones={zones.map(({ id: zoneId, name }) => ({ id: zoneId, name }))}
        canOverride={canActor(user, 'parties.ice_override')}
        canArchive={canActor(user, 'parties.archive')}
        compact={!!closeHref}
        canEdit={canEdit}
      />
      <ClientContactsPanel clientId={client.id} contacts={client.additionalContacts} editable={canEdit} />
    </>
  );
  const sitesPanel = (
    <SitesPanel
      clientId={client.id}
      sites={sites.map((s) => ({
        id: s.id,
        label: s.label,
        address: s.address ?? '',
        contact: s.contact ?? '',
        zoneId: s.zoneId ?? '',
      }))}
      zones={zones.map(({ id: zoneId, name }) => ({ id: zoneId, name }))}
      compact={!!closeHref}
      editable={canEdit}
    />
  );
  const salesPanel = canActor(user, 'parties.write') && terms && (
    <ClientSalesPanel
      clientId={client.id}
      aliases={aliases.map((a) => a.alias)}
      terms={terms}
      canEditTerms={canActor(user, 'client_terms.write')}
      addAlias={addAliasAction}
      setTerms={setTermsAction}
    />
  );
  const overridesPanel = showOverrides && (
    <OverridesPanel
      clientId={client.id}
      overrides={prices.map((p) => ({
        id: p.id,
        typeCode: typeCode.get(p.concreteTypeId) ?? '—',
        priceHtPerM3Centimes: p.priceHtPerM3Centimes,
        effectiveFrom: p.effectiveFrom,
        reason: p.reason ?? '',
      }))}
      types={types}
      editable={canActor(user, 'client_price_override.write') && client.status === 'active'}
    />
  );
  if (closeHref) {
    const today = (await getRequestClock()).today();
    const showDocuments = canActor(user, 'documents.read');
    const [operations, finance, documents, reminders] = await Promise.all([
      loadClientOperations(pool, user, { clientId: id, today }),
      loadClientFinance(user, id),
      loadClientDocuments(pool, user, locale, id, new Map(sites.map((s) => [s.id, s.label]))),
      canActor(user, 'reminders.read') ? listClientReminders(pool, user, id) : null,
    ]);
    const historicalFinanceUnverified =
      (operations.historicalDeliveries.length > 0 ||
        archive?.client.documents.some(({ kind }) => kind === 'invoice' || kind === 'payment')) &&
      finance !== null &&
      finance.remainingCentimes === 0 &&
      finance.clearedCentimes === 0 &&
      finance.pendingCentimes === 0 &&
      finance.invoices.length === 0 &&
      !finance.payments?.length;
    if (showDocuments) {
      if (mayOpen(user.role, 'bl')) {
        for (const delivery of operations.deliveries ?? []) {
          documents.push({
            key: `bl-${delivery.id}`,
            kind: 'bl',
            number: delivery.blNo,
            date: delivery.loadDate,
            sites: delivery.siteLabel ? [delivery.siteLabel] : [],
            href: `/${locale}/documents/bl/${delivery.id}`,
            scanHref: delivery.hasScan ? `/${locale}/deliveries/${delivery.id}/scan` : undefined,
          });
        }
      }
      for (const order of operations.orders ?? []) {
        if (!order.clientPo) continue;
        documents.push({
          key: `purchase-order-${order.id}`,
          kind: 'purchaseOrder',
          number: order.clientPo,
          date: order.orderDate,
          sites: order.siteLabel ? [order.siteLabel] : [],
          href: operations.orderDetailAllowed ? `/${locale}/orders/${order.id}` : undefined,
        });
      }
      documents.sort(
        (a, b) => (b.date ?? '').localeCompare(a.date ?? '') || b.number.localeCompare(a.number),
      );
    }
    const summaryItems: { id: string; label: string; value: ReactNode; attention?: boolean }[] = [];
    if (historicalFinanceUnverified) {
      summaryItems.push({
        id: 'remaining',
        label: t('clients.finance.remaining'),
        value: t('clients.finance.unverified'),
      });
    } else if (finance?.remainingCentimes != null && finance.overdueCentimes != null) {
      summaryItems.push(
        {
          id: 'remaining',
          label: t('clients.finance.remaining'),
          value: <Money centimes={finance.remainingCentimes} />,
        },
        {
          id: 'overdue',
          label: t('clients.finance.overdue'),
          value: <Money centimes={finance.overdueCentimes} />,
          attention: finance.overdueCentimes > 0,
        },
      );
    }
    if (operations.unbilledBlCount !== null) {
      summaryItems.push({
        id: 'unbilled',
        label: t('clients.summary.unbilled'),
        value: operations.unbilledBlCount,
      });
    }
    if (operations.orders !== null) {
      summaryItems.push({
        id: 'next-delivery',
        label: t('clients.summary.nextDelivery'),
        value: <bdi dir="ltr">{operations.nextDeliveryDate ?? '—'}</bdi>,
      });
    }
    const path = clientsHref(locale);
    const showOperations =
      operations.orders !== null ||
      operations.deliveries !== null ||
      operations.historicalDeliveries.length > 0;
    const legacyArchiveTab =
      archive &&
      query.record === archive.client.key &&
      typeof query.tab === 'string' &&
      ['sites', 'deliveries', 'finance', 'documents'].includes(query.tab);
    const archiveQuery = legacyArchiveTab
      ? { ...query, tab: 'source-history', archiveTab: query.tab, archiveSite: query.clientOpsSite }
      : query;
    const history = archive && (await getTranslations('historyImport'));
    return (
      <RecordDialog
        className="client-record-dialog"
        title={
          <>
            <bdi className="client-record-code" dir="ltr">
              {client.code}
            </bdi>
            <bdi>{client.name}</bdi>
          </>
        }
        closeHref={closeHref}
      >
        <ClientRecordTabs
          label={t('clients.recordTabs.label')}
          initialTab={typeof archiveQuery.tab === 'string' ? archiveQuery.tab : 'details'}
          summary={
            summaryItems.length > 0 && (
              <dl className="client-record-summary">
                {summaryItems.map(({ id: key, label, value, attention }) => (
                  <div
                    key={key}
                    data-attention={attention || undefined}
                    data-testid={`client-summary-${key}`}
                  >
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            )
          }
          tabs={[
            { id: 'details', label: t('clients.recordTabs.general'), content: details },
            { id: 'sites', label: t('sites.title'), content: sitesPanel },
            ...(showOperations
              ? [
                  {
                    id: 'operations',
                    label: t('clients.recordTabs.operations'),
                    content: (
                      <div className="client-record-sections">
                        <ClientOrdersPanel
                          locale={locale}
                          rows={operations.orders}
                          path={path}
                          query={query}
                          canOpenOrder={operations.orderDetailAllowed}
                        />
                        <ClientDeliveriesPanel
                          locale={locale}
                          rows={operations.deliveries}
                          path={path}
                          query={query}
                        />
                        <ClientHistoricalDeliveriesPanel
                          rows={operations.historicalDeliveries}
                          path={path}
                          query={query}
                        />
                      </div>
                    ),
                  },
                ]
              : []),
            ...(finance
              ? [
                  {
                    id: 'finance',
                    label: t('clients.finance.title'),
                    content: historicalFinanceUnverified ? (
                      <p className="client-record-empty">{t('clients.finance.historyUnverified')}</p>
                    ) : (
                      <ClientFinancePanel locale={locale} clientId={id} finance={finance} />
                    ),
                  },
                ]
              : []),
            ...(showDocuments
              ? [
                  {
                    id: 'documents',
                    label: t('clients.documents.title'),
                    content: <ClientDocumentsPanel documents={documents} />,
                  },
                ]
              : []),
            {
              id: 'follow-up',
              label: t('clients.followUp.title'),
              content: (
                <ClientFollowUp
                  locale={locale}
                  clientId={id}
                  clientCode={client.code}
                  notes={client.notes}
                  operations={operations}
                  finance={finance}
                  reminders={reminders}
                  canLogReminder={canActor(user, 'reminders.write')}
                />
              ),
            },
            ...(archive && history
              ? [
                  {
                    id: 'source-history',
                    label: history('link'),
                    content: (
                      <KayasArchivedClientRecord
                        locale={locale}
                        client={archive.client}
                        user={user}
                        filters={archive.filters}
                        query={archiveQuery}
                        embedded
                      />
                    ),
                  },
                ]
              : []),
            ...(salesPanel ? [{ id: 'sales', label: t('clients.sales.terms'), content: salesPanel }] : []),
            ...(overridesPanel
              ? [{ id: 'prices', label: t('clients.recordTabs.prices'), content: overridesPanel }]
              : []),
          ]}
          links={statement}
        />
      </RecordDialog>
    );
  }
  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-4">
        <Link href={clientsHref(locale)} className="text-sm text-muted underline">
          {t('clients.back')}
        </Link>
        {statement}
      </div>
      <PageHeader title={title} />
      {details}
      {sitesPanel}
      {salesPanel}
      {overridesPanel}
    </div>
  );
}
