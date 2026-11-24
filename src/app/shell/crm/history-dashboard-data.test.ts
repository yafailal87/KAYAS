import { describe, expect, it } from 'vitest';
import type { KayasHistory, KayasHistoryDocument } from '@/lib/kayas-history';
import { buildHistoryDashboard } from './history-dashboard-data';

type Delivery = KayasHistory['unassignedDeliveries'][number];

function delivery(bl: string, date: string, changes: Partial<Delivery> = {}): Delivery {
  return {
    plant: 'TETOUAN',
    bl,
    date,
    client: 'Libellé facture',
    clientCode: null,
    site: null,
    siteCode: null,
    volumeL: 1200,
    concreteType: 'B25',
    status: 'delivered',
    source: `registre BL ${bl}`,
    ...changes,
  };
}

function document(source: string, changes: Partial<KayasHistoryDocument> = {}): KayasHistoryDocument {
  return {
    kind: 'invoice',
    number: source,
    date: '2026-11-21',
    client: null,
    clientCode: null,
    plant: null,
    site: null,
    amountCentimes: 1000,
    confirmed: true,
    source,
    ...changes,
  };
}

const invoice = document('Facture 0001');
const history: KayasHistory = {
  clients: [
    {
      key: 'client-ref',
      name: 'Client référencé',
      code: '12',
      plant: 'TETOUAN',
      provisional: false,
      sites: [],
      deliveries: [
        delivery('1', '2026-01-04'),
        delivery('2', '2026-11-21'),
        delivery('3', '2026-11-21', { status: 'unverified', volumeL: 100_000 }),
        delivery('4', '2026-11-21', { status: 'cancelled', volumeL: 100_000 }),
      ],
      documents: [invoice],
    },
  ],
  unassignedDeliveries: [delivery('5', '2026-11-19', { plant: 'CHEFCHN', volumeL: 876, concreteType: null })],
  unassignedSites: [],
  unmatched: [
    invoice,
    document('Facture 0002', { amountCentimes: 300 }),
    document('Facture à vérifier', { confirmed: false, amountCentimes: 999_999 }),
    document('Facture sans montant', { amountCentimes: null }),
    document('Facture sans date', { date: null }),
    document('Récapitulatif paiement', { kind: 'payment', confirmed: false, amountCentimes: 999_999 }),
    document('Mention de paiement non datée', { kind: 'payment', date: null }),
    document('Ancienne mention de paiement', { kind: 'payment', date: '2026-11-08' }),
  ],
  stats: {
    from: '2026-01-04',
    to: '2026-11-21',
    clients: 1,
    sites: 0,
    deliveries: 5,
    quotes: 0,
    orders: 0,
    invoices: 5,
    payments: 3,
    confirmedPayments: 0,
    unresolvedInvoices: 3,
  },
};

describe('buildHistoryDashboard', () => {
  it('defaults to the archive end and reports only qualifying values in aggregates', () => {
    const data = buildHistoryDashboard(history, '2026-11-24', {});

    expect(data).toMatchObject({ date: '2026-11-21', from: '2026-01-01', period: 'year' });
    expect(data.counts).toEqual({
      deliveries: 5,
      unverifiedDeliveries: 1,
      cancelledDeliveries: 1,
      volumeL: 3276,
      invoiceTtcCentimes: 1300,
      documentedInvoices: 2,
      paymentMentions: 2,
    });
    expect(data.trend).toHaveLength(11);
    expect(data.trend[0]).toEqual({ date: '2026-01-01', volumeL: 1200 });
    expect(data.trend[1]).toEqual({ date: '2026-02-01', volumeL: 0 });
    expect(data.trend.at(-1)).toEqual({ date: '2026-11-01', volumeL: 2076 });
    expect(data.products).toEqual([
      { label: 'B25', volumeL: 2400 },
      { label: '', volumeL: 876 },
    ]);
    expect(data.recentDeliveries[0]).toMatchObject({
      bl: '4',
      clientKey: 'client-ref',
      client: 'Client référencé',
    });
    expect(data.recentDeliveries.find(({ bl }) => bl === '5')).toMatchObject({ clientKey: null });
  });

  it('uses the requested date inclusively and starts weekly reporting on Monday', () => {
    const data = buildHistoryDashboard(history, '2026-11-24', { period: 'week', date: '2026-11-19' });

    expect(data.from).toBe('2026-11-16');
    expect(data.trend).toHaveLength(4);
    expect(data.trend.at(-1)).toEqual({ date: '2026-11-19', volumeL: 876 });
    expect(data.counts).toMatchObject({ deliveries: 1, invoiceTtcCentimes: null, paymentMentions: 0 });
  });

  it('defaults an invalid date to the current day when the archive contains later dates', () => {
    const data = buildHistoryDashboard(history, '2026-11-08', { period: 'month', date: '2026-11-31' });

    expect(data).toMatchObject({ date: '2026-11-08', from: '2026-11-01', period: 'month' });
    expect(data.counts).toMatchObject({ deliveries: 0, invoiceTtcCentimes: null, paymentMentions: 1 });
  });

  it('returns an empty interval outside the archive without substituting another period', () => {
    const data = buildHistoryDashboard(history, '2026-11-24', { period: 'month', date: '2025-12-15' });

    expect(data.recentDeliveries).toEqual([]);
    expect(data.products).toEqual([]);
    expect(data.counts).toMatchObject({ deliveries: 0, volumeL: 0, invoiceTtcCentimes: null });
  });

  it('stops at the last bucket without advancing the calendar beyond a four-digit year', () => {
    const data = buildHistoryDashboard(history, '2026-11-24', { date: '9999-12-31' });

    expect(data.trend).toHaveLength(12);
    expect(data.trend.at(-1)).toEqual({ date: '9999-12-01', volumeL: 0 });
  });
});
