import { getTranslations, setRequestLocale } from 'next-intl/server';
import { getRequestClock } from '@/app/request-clock';
import { getPool } from '@/lib/db/pools';
import { listQuotes, quoteIsOpen } from '@/modules/ledger';
import { formatM3 } from '@/modules/operations/ui/format';
import { recordMoneyView } from '@/modules/platform-security';
import { requirePagePermission } from '@/modules/platform-security/next';
import {
  EmptyState,
  ModuleSummary,
  Money,
  PageHeader,
  recordHref,
  RecordTrigger,
  StatusPill,
  Table,
  Td,
  Th,
} from '@/ui';
import type { SearchParams } from '@/ui/list-model';
import { QuoteRecord } from './[id]/quote-record';

/** The quotes: client, volume, total, validity, and the order each became. Owner and support (money). */
export default async function QuotesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const query = await searchParams;
  setRequestLocale(locale);
  const user = await requirePagePermission(locale, 'quotes.read');
  const pool = getPool('app');
  await recordMoneyView(pool, user, 'screen:quotes');
  const [quotes, clock] = await Promise.all([listQuotes(pool, user), getRequestClock()]);
  const today = clock.today();
  const t = await getTranslations('ledger.quotes');
  const tl = await getTranslations('recordList');
  const path = `/${locale}/quotes`;
  const selected = quotes.find((record) => record.id === query.record);
  const open = quotes.filter((quote) => quoteIsOpen(quote, today)).length;
  const converted = quotes.filter((quote) => quote.convertedOrderCode).length;
  return (
    <div>
      <PageHeader title={t('title')} description={t('intro')} />
      <ModuleSummary
        items={[
          { label: tl('total'), value: quotes.length, icon: 'records' },
          { label: t('open'), value: open, icon: 'pending' },
          { label: tl('converted'), value: converted, icon: 'active' },
          { label: t('expired'), value: quotes.length - open - converted, icon: 'archived' },
        ]}
      />
      {quotes.length === 0 ? (
        <EmptyState title={t('none')} data-testid="quotes-none" />
      ) : (
        <Table data-testid="quotes-list">
          <thead>
            <tr>
              <Th>{t('code')}</Th>
              <Th>{t('client')}</Th>
              <Th>{t('type')}</Th>
              <Th numeric>{t('volumeShort')}</Th>
              <Th>{t('validUntil')}</Th>
              <Th numeric>{t('totalTtc')}</Th>
              <Th>{t('state')}</Th>
            </tr>
          </thead>
          <tbody>
            {quotes.map((q) => (
              <tr key={q.id} className="record-row" data-testid={`quote-${q.code}`}>
                <Td>
                  <RecordTrigger href={recordHref(path, query, q.id)}>
                    <bdi dir="ltr">{q.code}</bdi>
                  </RecordTrigger>
                </Td>
                <Td>{q.clientName}</Td>
                <Td>
                  <bdi dir="ltr">{q.typeCode}</bdi>
                </Td>
                <Td numeric>{formatM3(q.volumeL)} m³</Td>
                <Td>
                  <bdi dir="ltr">{q.validUntil}</bdi>
                </Td>
                <Td numeric>
                  <Money centimes={q.totalTtcCentimes} />
                </Td>
                <Td>
                  {q.convertedOrderCode ? (
                    <StatusPill status="paid">
                      {t('converted')} <bdi dir="ltr">{q.convertedOrderCode}</bdi>
                    </StatusPill>
                  ) : quoteIsOpen(q, today) ? (
                    <StatusPill status="ontrack">{t('open')}</StatusPill>
                  ) : (
                    <StatusPill status="cancelled">{t('expired')}</StatusPill>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {selected && <QuoteRecord locale={locale} id={selected.id} closeHref={recordHref(path, query)} />}
    </div>
  );
}
