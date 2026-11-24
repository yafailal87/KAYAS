import type { KayasHistory, KayasHistoryDocument } from '@/lib/kayas-history';
import { addDaysIso, isRealDate } from '@/modules/ledger/domain/dates';
import { periods, type Period } from './presentation';

export type HistoryDashboardDelivery = Pick<
  KayasHistory['unassignedDeliveries'][number],
  'bl' | 'date' | 'client' | 'plant' | 'concreteType' | 'volumeL' | 'status'
> & { clientKey: string | null };

export interface HistoryDashboardData {
  date: string;
  from: string;
  archiveFrom: string;
  archiveTo: string;
  period: Period;
  counts: {
    deliveries: number;
    unverifiedDeliveries: number;
    cancelledDeliveries: number;
    volumeL: number;
    invoiceTtcCentimes: number | null;
    documentedInvoices: number;
    paymentMentions: number;
  };
  trend: { date: string; volumeL: number }[];
  products: { label: string; volumeL: number }[];
  recentDeliveries: HistoryDashboardDelivery[];
}

function startOf(date: string, period: Period) {
  if (period === 'year') return `${date.slice(0, 4)}-01-01`;
  if (period === 'month') return `${date.slice(0, 7)}-01`;
  const weekday = new Date(date).getUTCDay();
  return addDaysIso(date, -((weekday + 6) % 7));
}

function nextBucket(date: string, period: Period) {
  const next = new Date(date);
  if (period === 'year') next.setUTCMonth(next.getUTCMonth() + 1, 1);
  else next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

function recentDelivery(
  { bl, date, client, plant, concreteType, volumeL, status }: KayasHistory['unassignedDeliveries'][number],
  reference?: { key: string; name: string },
): HistoryDashboardDelivery {
  return {
    bl,
    date,
    plant,
    concreteType,
    volumeL,
    status,
    client: reference?.name ?? client,
    clientKey: reference?.key ?? null,
  };
}

export function buildHistoryDashboard(
  history: KayasHistory,
  today: string,
  query: { date?: string; period?: string },
): HistoryDashboardData {
  const { from: archiveFrom, to: archiveTo } = history.stats;
  const archiveEnd = today < archiveTo ? today : archiveTo;
  const date = typeof query.date === 'string' && isRealDate(query.date) ? query.date : archiveEnd;
  const period = periods.find((candidate) => candidate === query.period) ?? 'year';
  const from = startOf(date, period);
  const inPeriod = (day: string) => day >= from && day <= date;
  const lastBucket = period === 'year' ? startOf(date, 'month') : date;
  const trendVolumes = new Map<string, number>();
  for (let day = from; ; day = nextBucket(day, period)) {
    trendVolumes.set(day, 0);
    if (day === lastBucket) break;
  }

  const deliveries = [
    ...history.clients.flatMap((client) =>
      client.deliveries.map((delivery) => recentDelivery(delivery, client)),
    ),
    ...history.unassignedDeliveries.map((delivery) => recentDelivery(delivery)),
  ].filter((delivery) => inPeriod(delivery.date));

  const volumesByProduct = new Map<string, number>();
  let volumeL = 0;
  let unverifiedDeliveries = 0;
  let cancelledDeliveries = 0;
  for (const delivery of deliveries) {
    if (delivery.status === 'unverified') unverifiedDeliveries += 1;
    if (delivery.status === 'cancelled') cancelledDeliveries += 1;
    if (delivery.status !== 'delivered' || delivery.volumeL === null || delivery.volumeL <= 0) continue;

    const bucket = period === 'year' ? startOf(delivery.date, 'month') : delivery.date;
    const product = delivery.concreteType ?? '';
    volumeL += delivery.volumeL;
    trendVolumes.set(bucket, (trendVolumes.get(bucket) ?? 0) + delivery.volumeL);
    volumesByProduct.set(product, (volumesByProduct.get(product) ?? 0) + delivery.volumeL);
  }

  const documents = [...history.clients.flatMap((client) => client.documents), ...history.unmatched];
  const seenDocuments = new Set<string>();
  let paymentMentions = 0;
  let documentedInvoices = 0;
  let invoiceTtcCentimes = 0;
  for (const document of documents) {
    if (document.date === null || !inPeriod(document.date)) continue;
    const key = `${document.kind}:${document.source}`;
    if (seenDocuments.has(key)) continue;
    seenDocuments.add(key);

    if (document.kind === 'payment') paymentMentions += 1;
    if (isDocumentedInvoice(document)) {
      documentedInvoices += 1;
      invoiceTtcCentimes += document.amountCentimes;
    }
  }

  return {
    date,
    from,
    archiveFrom,
    archiveTo,
    period,
    counts: {
      deliveries: deliveries.length,
      unverifiedDeliveries,
      cancelledDeliveries,
      volumeL,
      invoiceTtcCentimes: documentedInvoices === 0 ? null : invoiceTtcCentimes,
      documentedInvoices,
      paymentMentions,
    },
    trend: Array.from(trendVolumes, ([date, volumeL]) => ({ date, volumeL })),
    products: Array.from(volumesByProduct, ([label, volumeL]) => ({ label, volumeL })).sort(
      (left, right) => right.volumeL - left.volumeL || left.label.localeCompare(right.label),
    ),
    recentDeliveries: deliveries
      .sort(
        (left, right) =>
          right.date.localeCompare(left.date) ||
          left.plant.localeCompare(right.plant) ||
          right.bl.localeCompare(left.bl, 'fr', { numeric: true }),
      )
      .slice(0, 8),
  };
}

function isDocumentedInvoice(
  row: KayasHistoryDocument,
): row is KayasHistoryDocument & { amountCentimes: number } {
  return row.kind === 'invoice' && row.confirmed && row.amountCentimes !== null;
}
