import Link from 'next/link';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { getPool } from '@/lib/db/pools';
import { listSupplierInvoices } from '@/modules/ledger';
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
import { SupplierInvoiceRecord } from './[id]/supplier-invoice-record';

/** The supplier invoices: our code and the supplier's, the order they are for, dates and amounts, and where each stands. Owner and support. */
export default async function SupplierInvoicesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const query = await searchParams;
  setRequestLocale(locale);
  const user = await requirePagePermission(locale, 'supplier_invoices.read');
  const pool = getPool('app');
  await recordMoneyView(pool, user, 'screen:supplier-invoices');
  const invoices = await listSupplierInvoices(pool, user);
  const [t, tl, list] = await Promise.all([
    getTranslations('ledger.supplierInvoices'),
    getTranslations('recordList'),
    getTranslations('list'),
  ]);
  const path = `/${locale}/supplier-invoices`;
  const selected = invoices.find((record) => record.id === query.record);
  const approved = invoices.filter((invoice) => invoice.state === 'approved').length;
  const rejected = invoices.filter((invoice) => invoice.state === 'rejected').length;
  const search = (Array.isArray(query.q) ? query.q[0] : query.q)?.trim().slice(0, 100) ?? '';
  const needle = search.toLowerCase();
  const filtered = invoices.filter((invoice) =>
    [invoice.code, invoice.supplierInvoiceNo, invoice.supplierName, invoice.purchaseCode].some((value) =>
      value.toLowerCase().includes(needle),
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
              canActor(user, 'supplier_invoices.write') && (
                <CreateButton href={`${path}/new`} label={t('newTitle')} />
              )
            }
          />
        }
      />
      <ModuleSummary
        items={[
          { label: tl('total'), value: invoices.length, icon: 'records' },
          { label: tl('awaitingDecision'), value: invoices.length - approved - rejected, icon: 'pending' },
          { label: t('states.approved'), value: approved, icon: 'active' },
          { label: t('states.rejected'), value: rejected, icon: 'archived' },
        ]}
      />
      {invoices.length === 0 ? (
        <EmptyState title={t('none')} data-testid="si-none" />
      ) : page.total === 0 ? (
        <EmptyState title={list('noMatch')} />
      ) : (
        <Table data-testid="si-list">
          <thead>
            <tr>
              <Th>{t('code')}</Th>
              <Th>{t('supplierNo')}</Th>
              <Th>{t('supplier')}</Th>
              <Th>{t('purchase')}</Th>
              <Th>{t('invoiceDate')}</Th>
              <Th>{t('dueDate')}</Th>
              <Th numeric>{t('totalTtc')}</Th>
              <Th>{t('state')}</Th>
            </tr>
          </thead>
          <tbody>
            {page.rows.map((i) => (
              <tr key={i.id} className="record-row" data-testid={`si-${i.code}`}>
                <Td>
                  <RecordTrigger href={recordHref(path, query, i.id)} testId={`si-open-${i.code}`}>
                    <bdi dir="ltr">{i.code}</bdi>
                  </RecordTrigger>
                </Td>
                <Td>
                  <bdi dir="ltr">{i.supplierInvoiceNo}</bdi>
                </Td>
                <Td>{i.supplierName}</Td>
                <Td>
                  <Link href={`/${locale}/purchases/${i.purchaseId}`} className="underline">
                    <bdi dir="ltr">{i.purchaseCode}</bdi>
                  </Link>
                </Td>
                <Td>
                  <bdi dir="ltr">{i.invoiceDate}</bdi>
                </Td>
                <Td>
                  <bdi dir="ltr">{i.dueDate}</bdi>
                </Td>
                <Td numeric>
                  <Money centimes={i.totalTtcCentimes} />
                </Td>
                <Td>
                  <StatusPill
                    status={i.state === 'approved' ? 'paid' : i.state === 'rejected' ? 'cancelled' : 'due'}
                    data-testid={`si-state-${i.code}`}
                  >
                    {t(`states.${i.state}`)}
                  </StatusPill>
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
      {selected && (
        <SupplierInvoiceRecord locale={locale} id={selected.id} closeHref={recordHref(path, query)} />
      )}
    </div>
  );
}
