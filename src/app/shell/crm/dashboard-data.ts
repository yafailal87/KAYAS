import 'server-only';
import { getPool } from '@/lib/db/pools';
import {
  addDaysIso,
  isRealDate,
  listInvoices,
  listInvoicedRevenueByProduct,
  listOrders,
  listQuotes,
  type OrderRow,
} from '@/modules/ledger';
import { can, recordMoneyView, type SessionUser } from '@/modules/platform-security';
import { periods, type Period } from './presentation';

export interface DashboardOrder {
  id: string;
  code: string;
  client: string;
  product: string;
  status: number;
  litres: number;
  unit: number;
  total: number;
}

export interface TrendPoint {
  date: string;
  newClient: number;
  existing: number;
}

export interface DashboardData {
  date: string;
  productTo: string;
  period: Period;
  metrics: ReadonlyArray<{ value: number | null; previous: number | null }>;
  trend: Record<Period, TrendPoint[]>;
  products: { label: string; amount: number }[];
  orders: DashboardOrder[];
}

const dateString = (date: Date) => date.toISOString().slice(0, 10);
const daysBetween = (start: string, end: string) => (Date.parse(end) - Date.parse(start)) / 86_400_000;

function startOf(date: string, period: Period) {
  if (period === 'year') return `${date.slice(0, 4)}-01-01`;
  if (period === 'month') return `${date.slice(0, 7)}-01`;
  const day = new Date(date).getUTCDay();
  return addDaysIso(date, -((day + 6) % 7));
}

function nextMonth(date: string) {
  const next = new Date(date);
  next.setUTCMonth(next.getUTCMonth() + 1, 1);
  return dateString(next);
}

export function canSeeCrmDashboard(user: SessionUser) {
  return (
    can(user.role, 'orders.read_money') &&
    can(user.role, 'invoices.read') &&
    can(user.role, 'quotes.read') &&
    can(user.role, 'analytics.read') &&
    can(user.role, 'analytics.money')
  );
}

export async function loadCrmDashboard(
  user: SessionUser,
  today: string,
  query: { date?: string; period?: string; productTo?: string },
): Promise<DashboardData | null> {
  if (!canSeeCrmDashboard(user)) return null;

  const date = typeof query.date === 'string' && isRealDate(query.date) ? query.date : today;
  const productTo =
    typeof query.productTo === 'string' && isRealDate(query.productTo) ? query.productTo : date;
  const period = periods.find((candidate) => candidate === query.period) ?? 'year';
  const from = startOf(date, period);
  const previousEnd = addDaysIso(from, -1);
  const previousFrom = startOf(previousEnd, period);
  const comparableEnd = addDaysIso(
    previousFrom,
    Math.min(daysBetween(from, date), daysBetween(previousFrom, previousEnd)),
  );
  const yearStart = startOf(date, 'year');
  const pool = getPool('app');

  await recordMoneyView(pool, user, 'screen:crm-dashboard');
  const [orders, invoices, quotes, products] = await Promise.all([
    listOrders(pool, user, { today }),
    listInvoices(pool, user),
    listQuotes(pool, user),
    listInvoicedRevenueByProduct(pool, user, startOf(productTo, 'year'), productTo),
  ]);

  const firstInvoice = new Map<string, string>();
  for (const invoice of invoices) {
    if (!invoice.creditNoteOf && !invoice.cancelled) {
      const previous = firstInvoice.get(invoice.clientId);
      if (!previous || invoice.invoiceDate < previous)
        firstInvoice.set(invoice.clientId, invoice.invoiceDate);
    }
  }
  const netInvoices = invoices.filter((invoice) => !invoice.cancelled && !invoice.creditNoteOf);
  const datedOrders = orders.filter((order) => order.orderDate >= from && order.orderDate <= date);

  function metrics(start: string, end: string) {
    const within = (value: string) => value >= start && value <= end;
    const validOrders = orders.filter((order) => !order.cancelled && within(order.orderDate));
    const validQuotes = quotes.filter((quote) => within(quote.quoteDate));
    const codes = new Set(
      orders.filter((order) => !order.cancelled && order.orderDate <= end).map((order) => order.code),
    );
    return [
      netInvoices.reduce(
        (total, invoice) => total + (within(invoice.invoiceDate) ? invoice.totalHtCentimes : 0),
        0,
      ),
      validOrders.length,
      [...firstInvoice.values()].filter(within).length,
      validQuotes.length
        ? (100 *
            validQuotes.filter((quote) => quote.convertedOrderCode && codes.has(quote.convertedOrderCode))
              .length) /
          validQuotes.length
        : null,
    ];
  }

  const previous = metrics(previousFrom, comparableEnd);
  const trend = {} as DashboardData['trend'];
  for (const bucket of periods) {
    const points = new Map<string, TrendPoint>();
    const start =
      bucket === 'week'
        ? addDaysIso(startOf(date, 'week'), -51 * 7)
        : bucket === 'month'
          ? yearStart
          : `${Number(date.slice(0, 4)) - 4}-01-01`;
    const end = bucket === 'month' ? `${date.slice(0, 4)}-12-31` : date;
    for (
      let cursor = start;
      cursor <= end;
      cursor =
        bucket === 'week'
          ? addDaysIso(cursor, 7)
          : bucket === 'month'
            ? nextMonth(cursor)
            : `${Number(cursor.slice(0, 4)) + 1}-01-01`
    ) {
      points.set(cursor, { date: cursor, newClient: 0, existing: 0 });
    }
    for (const invoice of netInvoices) {
      if (invoice.invoiceDate > date) continue;
      const point = points.get(startOf(invoice.invoiceDate, bucket));
      if (!point) continue;
      const first = firstInvoice.get(invoice.clientId);
      if (first && startOf(first, bucket) === point.date) point.newClient += invoice.totalHtCentimes;
      else point.existing += invoice.totalHtCentimes;
    }
    trend[bucket] = [...points.values()];
  }

  return {
    date,
    productTo,
    period,
    metrics: metrics(from, date).map((value, index) => ({ value, previous: previous[index] ?? null })),
    trend,
    products,
    orders: datedOrders.map(toDashboardOrder),
  };
}

export function toDashboardOrder(order: OrderRow): DashboardOrder {
  return {
    id: order.id,
    code: order.code,
    client: order.clientName,
    product: order.typeCode,
    status: order.cancelled ? 3 : order.deliveredL >= order.volumeL ? 0 : order.deliveredL > 0 ? 1 : 2,
    litres: order.volumeL,
    unit: order.unitPriceHtCentimes,
    total: order.totalTtcCentimes,
  };
}
