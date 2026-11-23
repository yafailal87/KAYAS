import 'server-only';

import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { getRequestClock } from '@/app/request-clock';
import { getPool } from '@/lib/db/pools';
import { subCentimes } from '@/lib/money';
import { getClientStatement, type InstrumentView } from '@/modules/ledger';
import { can, inRequest, recordMoneyView, type SessionUser } from '@/modules/platform-security';
import { ModuleSummary, Money, StatusPill, Table, Td, Th, type PillStatus } from '@/ui';

type ClientStatement = NonNullable<Awaited<ReturnType<typeof getClientStatement>>>['statement'];
type InvoiceRow = ClientStatement['commercial'][number] & { href: string | null };
type PaymentMethod = InstrumentView['method'];
type PaymentRow = ClientStatement['financial'][number] & {
  dueDate: string | null;
  method: PaymentMethod | null;
};

export interface ClientFinanceData {
  remainingCentimes: number | null;
  overdueCentimes: number | null;
  nextDueDate: string | null;
  clearedCentimes: number;
  pendingCentimes: number;
  today: string;
  invoices: InvoiceRow[];
  payments: PaymentRow[] | null;
}

const paymentStatus: Record<PaymentRow['status'], PillStatus> = {
  booked: 'neutral',
  cancelled: 'cancelled',
  received: 'due',
  deposited: 'due',
  issued: 'due',
  cleared: 'paid',
  bounced: 'late',
  regularized: 'neutral',
  disputed: 'late',
};

export async function loadClientFinance(
  user: SessionUser,
  clientId: string,
): Promise<ClientFinanceData | null> {
  if (!can(user.role, 'statements.client')) return null;

  const pool = getPool('app');
  await recordMoneyView(pool, user, 'screen:client-finance');
  const today = (await getRequestClock()).today();
  const result = await getClientStatement(
    pool,
    user,
    clientId,
    { types: ['invoice', 'credit_note', 'avoir', 'payment'] },
    { today },
  );
  if (!result) return null;

  const { statement } = result;
  const readPayments = can(user.role, 'instruments.read_in');
  const paymentDetails =
    readPayments && statement.financial.length > 0
      ? await inRequest(
          pool,
          user,
          async (tx) =>
            (
              await tx.query<{ id: string; due: string | null; method: PaymentMethod }>(
                `select id, method, to_char(coalesce(due_date, written_date), 'YYYY-MM-DD') as due
             from payment_instrument where client_id = $1 and direction = 'in'`,
                [clientId],
              )
            ).rows,
        )
      : [];
  const detailsByPayment = new Map(paymentDetails.map(({ id, ...detail }) => [`payment-${id}`, detail]));
  const openInvoices = can(user.role, 'invoices.read');
  const openAvoirs = can(user.role, 'avoirs.read');
  const invoices = statement.commercial
    .slice()
    .reverse()
    .map((row) => {
      let href = null;
      if (row.type === 'avoir') {
        if (openAvoirs) href = `/avoirs/${row.id.slice('avoir-'.length)}/pdf`;
      } else if (openInvoices) {
        href = `/invoices/${row.id.slice('invoice-'.length)}`;
      }
      return { ...row, href };
    });
  const payments = readPayments
    ? statement.financial
        .slice()
        .reverse()
        .map((row) => {
          const detail = detailsByPayment.get(row.id);
          return { ...row, method: detail?.method ?? null, dueDate: detail?.due ?? null };
        })
    : null;
  const remainingCentimes = Math.max(0, statement.closing);
  return {
    remainingCentimes,
    overdueCentimes: Math.min(remainingCentimes, statement.summary.late),
    nextDueDate: statement.summary.nextDueDate,
    clearedCentimes: statement.summary.paid,
    pendingCentimes: statement.summary.pending,
    today,
    invoices,
    payments,
  };
}

export async function ClientFinancePanel({
  locale,
  clientId,
  finance,
}: {
  locale: string;
  clientId: string;
  finance: ClientFinanceData;
}) {
  const [t, invoices, instruments, statements, payments] = await Promise.all([
    getTranslations('masterData.clients.finance'),
    getTranslations('ledger.invoices'),
    getTranslations('ledger.instruments'),
    getTranslations('ledger.statements'),
    getTranslations('ledger.payments'),
  ]);

  return (
    <section className="space-y-5" data-testid="client-finance">
      <h2 className="text-xl">{t('title')}</h2>
      <ModuleSummary
        items={[
          {
            label: t('cleared'),
            value: <Money centimes={finance.clearedCentimes} />,
            icon: 'money',
          },
          {
            label: t('pending'),
            value: <Money centimes={finance.pendingCentimes} />,
            icon: 'pending',
          },
          {
            label: t('nextDueDate'),
            value: finance.nextDueDate ? <bdi dir="ltr">{finance.nextDueDate}</bdi> : '—',
            icon: 'pending',
          },
        ]}
      />
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3>{invoices('title')}</h3>
          <Link
            href={`/${locale}/statements/client/${clientId}`}
            className="text-sm underline"
            prefetch={false}
          >
            {statements('link')}
          </Link>
        </div>
        {finance.invoices.length === 0 ? (
          <p className="client-record-empty">{t('noInvoices')}</p>
        ) : (
          <Table data-testid="client-finance-invoices">
            <thead>
              <tr>
                <Th>{invoices('number')}</Th>
                <Th>{invoices('invoiceDate')}</Th>
                <Th>{invoices('dueDate')}</Th>
                <Th numeric>{invoices('totalTtc')}</Th>
                <Th numeric>{t('cleared')}</Th>
                <Th numeric>{t('remaining')}</Th>
                <Th>{invoices('state')}</Th>
              </tr>
            </thead>
            <tbody>
              {finance.invoices.map((row) => (
                <tr key={row.id} data-testid={`client-finance-${row.id}`}>
                  <Td>
                    {row.href ? (
                      <Link href={`/${locale}${row.href}`} className="underline" prefetch={false}>
                        <bdi dir="ltr">{row.code}</bdi>
                      </Link>
                    ) : (
                      <bdi dir="ltr">{row.code ?? '—'}</bdi>
                    )}
                  </Td>
                  <Td>
                    <bdi dir="ltr">{row.date}</bdi>
                  </Td>
                  <Td>
                    <bdi dir="ltr">{row.invoiceTerms?.dueDate ?? '—'}</bdi>
                  </Td>
                  <Td numeric>
                    <Money centimes={row.amountCentimes} />
                  </Td>
                  <Td numeric>
                    {row.invoiceTerms?.paidCentimes === undefined ? (
                      '—'
                    ) : (
                      <Money centimes={row.invoiceTerms.paidCentimes} />
                    )}
                  </Td>
                  <Td numeric>
                    {row.invoiceTerms?.paidCentimes === undefined ? (
                      '—'
                    ) : (
                      <Money
                        centimes={Math.max(0, subCentimes(row.amountCentimes, row.invoiceTerms.paidCentimes))}
                      />
                    )}
                  </Td>
                  <Td>
                    {row.type === 'credit_note' || row.type === 'avoir' ? (
                      <StatusPill status="neutral">{statements(`types.${row.type}`)}</StatusPill>
                    ) : row.status === 'cancelled' ? (
                      <StatusPill status="cancelled">{invoices('cancelled')}</StatusPill>
                    ) : row.payment ? (
                      <>
                        <StatusPill
                          status={
                            row.payment === 'paid' ? 'paid' : row.payment === 'partial' ? 'due' : 'late'
                          }
                        >
                          {invoices(`payment.${row.payment}`)}
                        </StatusPill>
                        {row.payment !== 'paid' &&
                          row.invoiceTerms &&
                          row.invoiceTerms.dueDate < finance.today && (
                            <StatusPill status="late" className="ms-1">
                              {invoices('overdue')}
                            </StatusPill>
                          )}
                      </>
                    ) : (
                      <StatusPill status="ontrack">{invoices('issued')}</StatusPill>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </div>
      {finance.payments !== null && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3>{t('payments')}</h3>
            <Link href={`/${locale}/instruments`} className="text-sm underline" prefetch={false}>
              {instruments('link')}
            </Link>
          </div>
          {finance.payments.length === 0 ? (
            <p className="client-record-empty">{t('noPayments')}</p>
          ) : (
            <Table data-testid="client-finance-payments">
              <thead>
                <tr>
                  <Th>{statements('date')}</Th>
                  <Th>{instruments('method')}</Th>
                  <Th>{instruments('number')}</Th>
                  <Th>{invoices('dueDate')}</Th>
                  <Th numeric>{instruments('amount')}</Th>
                  <Th>{instruments('state')}</Th>
                </tr>
              </thead>
              <tbody>
                {finance.payments.map((row) => (
                  <tr
                    key={row.id}
                    data-testid={`client-finance-${row.id}`}
                    className={row.counted ? undefined : 'text-muted'}
                  >
                    <Td>
                      <bdi dir="ltr">{row.date}</bdi>
                    </Td>
                    <Td>{row.method ? payments(`methods.${row.method}`) : '—'}</Td>
                    <Td>
                      <bdi dir="ltr">{row.code ?? '—'}</bdi>
                    </Td>
                    <Td>
                      <bdi dir="ltr">{row.dueDate ?? '—'}</bdi>
                    </Td>
                    <Td numeric>
                      <Money centimes={Math.abs(row.amountCentimes)} />
                    </Td>
                    <Td>
                      <StatusPill status={paymentStatus[row.status]}>
                        {statements(`statuses.${row.status}`)}
                      </StatusPill>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </div>
      )}
    </section>
  );
}
