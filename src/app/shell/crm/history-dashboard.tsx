import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { clientsHref } from '@/i18n/client-paths';
import { StatusPill, type PillStatus } from '@/ui';
import type { HistoryDashboardData } from './history-dashboard-data';
import { Icon } from './icons';
import { dashboardLabels, formatDate, formatNumber, periods, type Period } from './presentation';

type HistoryLabels = Awaited<ReturnType<typeof getTranslations<'historyImport.dashboard'>>>;

const statusStyles = {
  delivered: 'ontrack',
  unverified: 'due',
  cancelled: 'cancelled',
} satisfies Record<HistoryDashboardData['recentDeliveries'][number]['status'], PillStatus>;

function VolumeTrend({
  data,
  locale,
  period,
  label,
  empty,
}: {
  data: HistoryDashboardData['trend'];
  locale: string;
  period: Period;
  label: string;
  empty: string;
}) {
  const rows = 16;
  const cellHeight = 11;
  const plotHeight = rows * cellHeight;
  const plotWidth = 620;
  const left = 66;
  const top = 10;
  const bottom = top + plotHeight;
  const slot = plotWidth / Math.max(data.length, 1);
  const cells = Math.max(1, Math.floor(slot / 10));
  const cellWidth = slot / cells;
  const maximum = Math.max(1, ...data.map(({ volumeL }) => volumeL));
  const tick = Math.max(250, 10 ** Math.floor(Math.log10(maximum)) / 2);
  const limit = Math.ceil(maximum / tick) * tick;
  const labelInterval = Math.max(1, Math.ceil(data.length / (period === 'year' ? 12 : 8)));

  return (
    <section className="panel trend-panel">
      <header className="panel-title">
        <h2>{label}</h2>
      </header>
      {!data.some(({ volumeL }) => volumeL > 0) ? (
        <p className="empty-orders">{empty}</p>
      ) : (
        <div className="trend-body">
          <div className="matrix-view" dir="ltr">
            <svg viewBox="0 0 696 220" role="img" aria-label={`${label} (m³)`}>
              <defs>
                <pattern
                  id="history-volume-cells"
                  x={left}
                  y={top}
                  width={cellWidth}
                  height={cellHeight}
                  patternUnits="userSpaceOnUse"
                >
                  <rect width={cellWidth - 1.5} height={cellHeight - 1.5} fill="var(--chart-grid)" />
                </pattern>
              </defs>
              <rect
                x={left}
                y={top}
                width={plotWidth}
                height={plotHeight}
                fill="url(#history-volume-cells)"
              />
              {Array.from({ length: 5 }, (_, index) => (
                <text key={index} x={left - 7} y={top + (plotHeight * index) / 4 + 5} textAnchor="end">
                  {formatNumber(locale, (limit * (4 - index)) / 4000, limit < 4000 ? 2 : 0)}
                </text>
              ))}
              {data.map(({ date, volumeL }, index) => {
                const x = left + index * slot;
                const height = volumeL > 0 ? Math.max(1, Math.round((volumeL / limit) * rows)) : 0;
                return (
                  <g key={date}>
                    <title>
                      {formatDate(
                        locale,
                        date,
                        period === 'year'
                          ? { month: 'long', year: 'numeric' }
                          : { day: 'numeric', month: 'long', year: 'numeric' },
                      )}
                      {' · '}
                      {formatNumber(locale, volumeL / 1000, 3)} m³
                    </title>
                    {Array.from({ length: height }, (_, row) =>
                      Array.from({ length: cells }, (_, column) => (
                        <rect
                          key={`${row}-${column}`}
                          x={x + column * cellWidth}
                          y={bottom - (row + 1) * cellHeight}
                          width={cellWidth - 1.5}
                          height={cellHeight - 1.5}
                          fill="var(--chart-green)"
                        />
                      )),
                    )}
                    <rect x={x} y={top} width={slot} height={plotHeight} fill="transparent" />
                    {index % labelInterval === 0 && (
                      <text x={x + slot / 2} y={bottom + 22} textAnchor="middle">
                        {formatDate(
                          locale,
                          date,
                          period === 'year' ? { month: 'short' } : { day: 'numeric', month: 'short' },
                        )}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      )}
    </section>
  );
}

function ProductVolumes({
  products,
  locale,
  t,
}: {
  products: HistoryDashboardData['products'];
  locale: string;
  t: HistoryLabels;
}) {
  const visible = products.slice(0, 6).map(({ label, volumeL }) => ({
    label: label || t('unknownProduct'),
    volumeL,
  }));
  if (products.length > 6) {
    visible.push({
      label: t('otherProducts'),
      volumeL: products.slice(6).reduce((total, product) => total + product.volumeL, 0),
    });
  }
  const maxVolume = Math.max(1, ...visible.map(({ volumeL }) => volumeL));

  return (
    <section className="panel revenue-panel">
      <header className="panel-title">
        <h2>{t('byProduct')}</h2>
      </header>
      {visible.length === 0 ? (
        <p className="empty-orders">{t('empty')}</p>
      ) : (
        <ul className="space-y-2.5 p-4">
          {visible.map(({ label, volumeL }, index) => (
            <li key={index} className="space-y-1">
              <div className="flex justify-between gap-3 text-xs">
                <span className="truncate" title={label}>
                  {label}
                </span>
                <strong className="shrink-0 tabular-nums">
                  {formatNumber(locale, volumeL / 1000, 1)} m³
                </strong>
              </div>
              <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-[var(--chart-grid)]">
                <div
                  className="h-full rounded-full bg-[var(--chart-green)]"
                  style={{ width: `${(volumeL / maxVolume) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export async function HistoryDashboard({
  data,
  locale,
  showLiveLink = true,
}: {
  data: HistoryDashboardData;
  locale: string;
  showLiveLink?: boolean;
}) {
  const [t, archive, plants] = await Promise.all([
    getTranslations('historyImport.dashboard'),
    getTranslations('historyImport.archive'),
    getTranslations('historyImport.pilot.plants'),
  ]);
  const controls = dashboardLabels(locale);
  const path = `/${locale}`;
  const clients = clientsHref(locale);
  const dateLabel = (date: string) => formatDate(locale, date, { dateStyle: 'medium' });
  const {
    deliveries,
    unverifiedDeliveries,
    cancelledDeliveries,
    volumeL,
    invoiceTtcCentimes,
    documentedInvoices,
    paymentMentions,
  } = data.counts;
  const metrics = [
    {
      key: 'deliveries',
      label: t('deliveries'),
      value: formatNumber(locale, deliveries),
      caption: [
        t('deliveryReview', { count: unverifiedDeliveries }),
        cancelledDeliveries > 0 ? t('deliveryCancelled', { count: cancelledDeliveries }) : '',
      ]
        .filter(Boolean)
        .join(' · '),
    },
    {
      key: 'volume',
      label: t('volume'),
      value: formatNumber(locale, volumeL / 1000, 1),
      unit: 'm³',
      caption: t('volumeCaption'),
    },
    {
      key: 'invoices',
      label: t('invoiceTtc'),
      value: invoiceTtcCentimes === null ? '—' : formatNumber(locale, invoiceTtcCentimes / 100, 2),
      unit: invoiceTtcCentimes === null ? undefined : 'MAD',
      caption: t('invoiceCount', { count: documentedInvoices }),
    },
    {
      key: 'payments',
      label: t('payments'),
      value: formatNumber(locale, paymentMentions),
      caption: t('paymentsCaption'),
    },
  ];

  return (
    <div className="crm-dashboard" data-testid="history-dashboard">
      <div className="dashboard-heading" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <div className="min-w-0">
          <h1>{t('title')}</h1>
          <p className="mt-1 text-xs text-muted">
            {t('coverage', { from: dateLabel(data.archiveFrom), to: dateLabel(data.archiveTo) })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={clients} className="control" prefetch={false}>
            {t('clients')}
          </Link>
          {showLiveLink && (
            <Link href={{ pathname: path, query: { source: 'live' } }} className="control" prefetch={false}>
              {t('live')}
            </Link>
          )}
        </div>
      </div>
      <div className="dashboard-heading" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <p className="text-muted" data-testid="history-dashboard-period">
          {t('selection', { from: dateLabel(data.from), to: dateLabel(data.date) })}
        </p>
        <form method="get" action={path} className="dashboard-controls" key={`${data.period}:${data.date}`}>
          <label className="select-control control">
            <select name="period" aria-label={controls.periodLabel} defaultValue={data.period}>
              {periods.map((period) => (
                <option key={period} value={period}>
                  {controls.periods[period]}
                </option>
              ))}
            </select>
            <Icon name="down" size={13} />
          </label>
          <input
            type="date"
            className="control"
            name="date"
            aria-label={controls.date}
            defaultValue={data.date}
            required
          />
          <button type="submit" className="control primary">
            {t('apply')}
          </button>
        </form>
      </div>
      <div className="kpis">
        {metrics.map(({ key, label, value, unit, caption }) => (
          <section key={key} className="kpi" data-testid={`history-kpi-${key}`}>
            <div className="kpi-main !pe-3">
              <h2>{label}</h2>
              <div className="metric">
                <strong>
                  <bdi>{value}</bdi>
                </strong>
                {unit && <span>{unit}</span>}
              </div>
            </div>
            <p className="kpi-footer !whitespace-normal">{caption}</p>
          </section>
        ))}
      </div>
      <div className="analytics">
        <ProductVolumes products={data.products} locale={locale} t={t} />
        <VolumeTrend
          data={data.trend}
          locale={locale}
          period={data.period}
          label={t('trend')}
          empty={t('empty')}
        />
      </div>
      <section className="panel orders-panel" data-testid="history-recent-deliveries">
        <header className="panel-title">
          <h2>{t('recent')}</h2>
        </header>
        <div className="table-scroll">
          <table aria-label={t('recent')}>
            <thead>
              <tr>
                <th scope="col">{archive('reference')}</th>
                <th scope="col">{archive('date')}</th>
                <th scope="col">{t('client')}</th>
                <th scope="col">{archive('plant')}</th>
                <th scope="col">{archive('type')}</th>
                <th scope="col">m³</th>
                <th scope="col">{archive('evidence')}</th>
              </tr>
            </thead>
            <tbody>
              {data.recentDeliveries.map((entry) => (
                <tr key={`${entry.plant}:${entry.bl}:${entry.date}`}>
                  <td>
                    {entry.clientKey ? (
                      <Link
                        className="font-medium text-[var(--crm-accent)]"
                        href={{ pathname: clients, query: { record: entry.clientKey, tab: 'deliveries' } }}
                        aria-label={`${entry.bl} · ${t('openRecord')}`}
                        prefetch={false}
                      >
                        <bdi>{entry.bl}</bdi>
                      </Link>
                    ) : (
                      <bdi>{entry.bl}</bdi>
                    )}
                  </td>
                  <td>
                    <time dateTime={entry.date}>{dateLabel(entry.date)}</time>
                  </td>
                  <td>
                    <bdi>{entry.client ?? '—'}</bdi>
                  </td>
                  <td>{plants(entry.plant)}</td>
                  <td>
                    <bdi>{entry.concreteType ?? '—'}</bdi>
                  </td>
                  <td>
                    <bdi>{entry.volumeL === null ? '—' : formatNumber(locale, entry.volumeL / 1000, 1)}</bdi>
                  </td>
                  <td>
                    <StatusPill status={statusStyles[entry.status]}>{archive(entry.status)}</StatusPill>
                  </td>
                </tr>
              ))}
              {data.recentDeliveries.length === 0 && (
                <tr>
                  <td colSpan={7} className="empty-orders">
                    {t('empty')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
