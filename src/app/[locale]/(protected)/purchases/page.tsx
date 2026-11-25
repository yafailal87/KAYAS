import { getTranslations, setRequestLocale } from 'next-intl/server';
import { getRequestClock } from '@/app/request-clock';
import { getPool } from '@/lib/db/pools';
import { listPurchases } from '@/modules/ledger';
import { canActor, recordMoneyView } from '@/modules/platform-security';
import { requirePagePermission } from '@/modules/platform-security/next';
import {
  CreateButton,
  EmptyState,
  ListSearch,
  ModuleSummary,
  Money,
  PageHeader,
  paginate,
  Pagination,
  recordHref,
  RecordTrigger,
  StatusPill,
  Table,
  Td,
  Th,
} from '@/ui';
import type { SearchParams } from '@/ui/list-model';
import { PurchaseRecord } from './[id]/purchase-record';

/** The purchases: supplier, invoice, due date (law 69-21), total, whether the goods came in. Owner and support (money). */
export default async function PurchasesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const query = await searchParams;
  setRequestLocale(locale);
  const user = await requirePagePermission(locale, 'purchases.read_money');
  const pool = getPool('app');
  await recordMoneyView(pool, user, 'screen:purchases');
  const [purchases, clock] = await Promise.all([listPurchases(pool, user), getRequestClock()]);
  const today = clock.today();
  const [t, tl, list] = await Promise.all([
    getTranslations('ledger.purchases'),
    getTranslations('recordList'),
    getTranslations('list'),
  ]);
  const path = `/${locale}/purchases`;
  const selected = purchases.find((record) => record.id === query.record);
  const received = purchases.filter((purchase) => purchase.received && !purchase.reversed).length;
  const cancelled = purchases.filter((purchase) => purchase.reversed).length;
  const search = (Array.isArray(query.q) ? query.q[0] : query.q)?.trim().slice(0, 100) ?? '';
  const needle = search.toLowerCase();
  const filtered = purchases.filter((purchase) =>
    [purchase.code, purchase.supplierName, purchase.supplierInvoiceNo].some((value) =>
      value?.toLowerCase().includes(needle),
    ),
  );
  const page = paginate(filtered, query);
  return (
    <div>
      <PageHeader
        title={t('title')}
        actions={
          <ListSearch
            query={search}
            resetHref={path}
            actions={
              canActor(user, 'purchases.write') && <CreateButton href={`${path}/new`} label={t('newTitle')} />
            }
          />
        }
      />
      <ModuleSummary
        items={[
          { label: tl('total'), value: purchases.length, icon: 'records' },
          { label: t('open'), value: purchases.length - received - cancelled, icon: 'pending' },
          { label: t('received'), value: received, icon: 'active' },
          { label: t('cancelled'), value: cancelled, icon: 'archived' },
        ]}
      />
      {purchases.length === 0 ? (
        <EmptyState title={t('none')} data-testid="purchases-none" />
      ) : page.total === 0 ? (
        <EmptyState title={list('noMatch')} />
      ) : (
        <Table data-testid="purchases-list">
          <thead>
            <tr>
              <Th>{t('code')}</Th>
              <Th>{t('supplier')}</Th>
              <Th>{t('invoiceNo')}</Th>
              <Th>{t('orderDate')}</Th>
              <Th>{t('dueDate')}</Th>
              <Th numeric>{t('totalTtc')}</Th>
              <Th>{t('state')}</Th>
            </tr>
          </thead>
          <tbody>
            {page.rows.map((p) => (
              <tr key={p.id} className="record-row" data-testid={`purchase-${p.code}`}>
                <Td>
                  <RecordTrigger href={recordHref(path, query, p.id)}>
                    <bdi dir="ltr">{p.code}</bdi>
                  </RecordTrigger>
                </Td>
                <Td>{p.supplierName}</Td>
                <Td>
                  <bdi dir="ltr">{p.supplierInvoiceNo ?? '—'}</bdi>
                </Td>
                <Td>
                  <bdi dir="ltr">{p.orderDate}</bdi>
                </Td>
                <Td>
                  <bdi dir="ltr">{p.dueDate}</bdi>
                  {!p.reversed && p.dueDate < today && <StatusPill status="late">{t('overdue')}</StatusPill>}
                </Td>
                <Td numeric>
                  <Money centimes={p.totalTtcCentimes} />
                </Td>
                <Td>
                  {p.reversed ? (
                    <StatusPill status="cancelled">{t('cancelled')}</StatusPill>
                  ) : p.received ? (
                    <StatusPill status="paid">{t('received')}</StatusPill>
                  ) : (
                    <StatusPill status="due">{t('open')}</StatusPill>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {page.pages > 1 && (
        <Pagination
          page={page}
          path={path}
          q={query}
          labels={{
            prev: list('prev'),
            next: list('next'),
            nav: list('pageNav'),
            range: list('range', { from: page.from, to: page.to, total: page.total }),
          }}
        />
      )}
      {selected && <PurchaseRecord locale={locale} id={selected.id} closeHref={recordHref(path, query)} />}
    </div>
  );
}
