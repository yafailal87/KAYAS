import { getTranslations, setRequestLocale } from 'next-intl/server';
import { getRequestClock } from '@/app/request-clock';
import { getPool } from '@/lib/db/pools';
import { listInvoicePage } from '@/modules/ledger';
import { CancelInvoice } from '@/modules/ledger/ui/invoices/cancel-invoice';
import { canActor, INVOICE_ITEM, recordMoneyView, seesBalances } from '@/modules/platform-security';
import { requirePagePermission } from '@/modules/platform-security/next';
import {
  CreateButton,
  EmptyState,
  ListSearch,
  ModuleSummary,
  Money,
  PageHeader,
  Pagination,
  recordHref,
  RecordTrigger,
  StatusPill,
  Table,
  Td,
  Th,
} from '@/ui';
import type { SearchParams } from '@/ui/list-model';
import { InvoiceRecord } from './[id]/invoice-record';
import { cancelInvoiceAction } from './actions';

/** Invoices and credit notes: number, order, client, ICE, dates with the issue deadline of law 69-21, amounts. Owner and support. */
export default async function InvoicesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const { record, ...query } = await searchParams;
  setRequestLocale(locale);
  const user = await requirePagePermission(locale, 'invoices.read');
  const pool = getPool('app');
  await recordMoneyView(pool, user, 'screen:invoices');
  const search = (Array.isArray(query.q) ? query.q[0] : query.q)?.trim().slice(0, 100) ?? '';
  const [register, clock, t, tl, list] = await Promise.all([
    listInvoicePage(pool, user, {
      page: Array.isArray(query.page) ? query.page[0] : query.page,
      record: typeof record === 'string' ? record : undefined,
      search,
    }),
    getRequestClock(),
    getTranslations('ledger.invoices'),
    getTranslations('recordList'),
    getTranslations('list'),
  ]);
  const { page, credits, cancelled, selectedId } = register;
  const today = clock.today();
  const canCancel = canActor(user, 'ledger.reverse');
  // F09: "overdue" is a balance statement; a role that does not see balances (the accountant) gets the invoice, not its payment standing.
  const showStanding = seesBalances(user.role, INVOICE_ITEM);
  const path = `/${locale}/invoices`;
  return (
    <div>
      <PageHeader
        title={t('title')}
        actions={
          <ListSearch
            query={search}
            resetHref={path}
            actions={
              canActor(user, 'invoices.write') && <CreateButton href={`${path}/new`} label={t('newTitle')} />
            }
          />
        }
      />
      <ModuleSummary
        items={[
          { label: tl('total'), value: page.total, icon: 'records' },
          { label: t('issued'), value: page.total - credits - cancelled, icon: 'active' },
          { label: t('creditNote'), value: credits, icon: 'money' },
          { label: t('cancelled'), value: cancelled, icon: 'archived' },
        ]}
      />
      {page.rows.length === 0 ? (
        <EmptyState title={search ? list('noMatch') : t('none')} data-testid="invoices-none" />
      ) : (
        <Table data-testid="invoices-list">
          <thead>
            <tr>
              <Th>{t('number')}</Th>
              <Th>{t('order')}</Th>
              <Th>{t('client')}</Th>
              <Th>{t('invoiceDate')}</Th>
              <Th>{t('issueDeadline')}</Th>
              <Th>{t('dueDate')}</Th>
              <Th numeric>{t('totalHt')}</Th>
              <Th numeric>{t('totalVat')}</Th>
              <Th numeric>{t('totalTtc')}</Th>
              <Th>{t('state')}</Th>
            </tr>
          </thead>
          <tbody>
            {page.rows.map((i) => (
              <tr key={i.id} className="record-row" data-testid={`invoice-${i.number}`}>
                <Td>
                  <RecordTrigger href={recordHref(path, query, i.id)} testId={`invoice-open-${i.number}`}>
                    <bdi dir="ltr">{i.number}</bdi>
                  </RecordTrigger>
                </Td>
                <Td>
                  <bdi dir="ltr">{i.orderCodes.join(', ')}</bdi>
                </Td>
                <Td>
                  {i.clientName}
                  {i.clientIce && (
                    <>
                      <br />
                      <bdi dir="ltr" className="text-sm text-muted">
                        ICE {i.clientIce}
                      </bdi>
                    </>
                  )}
                </Td>
                <Td>
                  <bdi dir="ltr">{i.invoiceDate}</bdi>
                </Td>
                <Td>
                  <bdi dir="ltr">{i.issueDeadline}</bdi>
                  {!i.creditNoteOf && i.invoiceDate > i.issueDeadline && (
                    <StatusPill status="late">{t('issuedLate')}</StatusPill>
                  )}
                </Td>
                <Td>
                  <bdi dir="ltr">{i.dueDate}</bdi>
                  {showStanding && !i.creditNoteOf && !i.cancelled && i.dueDate < today && (
                    <StatusPill status="late">{t('overdue')}</StatusPill>
                  )}
                </Td>
                <Td numeric>
                  <Money centimes={i.totalHtCentimes} />
                </Td>
                <Td numeric>
                  <Money centimes={i.totalVatCentimes} />{' '}
                  <span className="text-sm text-muted">({i.vatRateBp / 100} %)</span>
                </Td>
                <Td numeric>
                  <Money centimes={i.totalTtcCentimes} />
                </Td>
                <Td>
                  {i.creditNoteOf ? (
                    <StatusPill status="cancelled">{t('creditNote')}</StatusPill>
                  ) : i.cancelled ? (
                    <StatusPill status="cancelled">{t('cancelled')}</StatusPill>
                  ) : (
                    <div className="space-y-1">
                      {i.paymentState && (
                        <StatusPill
                          status={
                            i.paymentState === 'paid' ? 'paid' : i.paymentState === 'partial' ? 'due' : 'late'
                          }
                          data-testid={`invoice-payment-${i.number}`}
                        >
                          {t(`payment.${i.paymentState}`)}
                          {i.paymentState === 'partial' && (
                            <>
                              {' '}
                              (<Money centimes={i.paidCentimes} />)
                            </>
                          )}
                        </StatusPill>
                      )}
                      {canCancel ? (
                        <CancelInvoice invoiceId={i.id} number={i.number} cancel={cancelInvoiceAction} />
                      ) : (
                        <StatusPill status="ontrack">{t('issued')}</StatusPill>
                      )}
                    </div>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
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
      {selectedId && <InvoiceRecord locale={locale} id={selectedId} closeHref={recordHref(path, query)} />}
    </div>
  );
}
