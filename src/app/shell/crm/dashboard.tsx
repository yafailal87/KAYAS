'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Icon } from './icons';
import { dashboardLabels, formatDate, formatNumber, periods, type Period } from './presentation';
import { exportDashboardOrders } from './dashboard-actions';
import type { DashboardData, DashboardOrder } from './dashboard-data';

type Labels = ReturnType<typeof dashboardLabels>;

function Info() {
  return (
    <span className="info" aria-hidden="true">
      i
    </span>
  );
}

function PanelTitle({ label, children }: { label: string; children?: React.ReactNode }) {
  return (
    <header className="panel-title">
      <h2>{label}</h2>
      <Info />
      {children}
    </header>
  );
}

function Menu({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <details className="menu">
      <summary className="icon-button" aria-label={label}>
        <Icon name="more" />
      </summary>
      <div className="popover">{children}</div>
    </details>
  );
}

function DateControl({
  locale,
  label,
  value,
  onChange,
  start,
}: {
  locale: string;
  label: string;
  value: string;
  onChange: (date: string) => void;
  start?: string;
}) {
  return (
    <label className={start ? 'date-control range-date' : 'date-control control'}>
      <Icon name="calendar" size={16} />
      <span>
        {start && `${formatDate(locale, start, { day: 'numeric', month: 'short' })} – `}
        {formatDate(locale, value, { day: 'numeric', month: 'short', year: 'numeric' })}
      </span>
      {start && <Icon name="down" size={12} />}
      <input
        type="date"
        aria-label={label}
        value={value}
        onChange={(event) => {
          if (event.target.value) onChange(event.target.value);
        }}
      />
    </label>
  );
}

function SalesTrend({ trend, locale, t }: { trend: DashboardData['trend']; locale: string; t: Labels }) {
  const [period, setPeriod] = useState<Period>('month');
  const [visible, setVisible] = useState([true, true]);
  const [hovered, setHovered] = useState<number | null>(null);
  const data = trend[period];
  const maximum = Math.max(1, ...data.map((point) => point.newClient + point.existing));
  const power = 10 ** Math.floor(Math.log10(maximum));
  const top = Math.ceil(maximum / power) * power;
  const count = 18;
  const rowHeight = 10.4;
  const plotHeight = count * rowHeight;
  const plotBottom = 1 + plotHeight;
  const slot = 666 / data.length;
  const labelGutter = 34;
  const viewWidth = 720 + labelGutter;
  const units = period === 'week' ? 1 : period === 'month' ? 3 : 5;
  const sum = data.reduce((total, point) => total + point.newClient + point.existing, 0);
  const labelOf = (date: string) =>
    formatDate(
      locale,
      date,
      period === 'year'
        ? { year: 'numeric' }
        : period === 'week'
          ? { day: 'numeric', month: 'short' }
          : { month: 'short' },
    );
  const point = hovered === null ? undefined : data[hovered];
  const currentX = hovered === null ? 0 : 52 + (hovered + 0.5) * slot;

  return (
    <section className="panel trend-panel">
      <PanelTitle label={t.trend}>
        <Menu label={t.trend}>
          <button
            onClick={() => {
              setPeriod('month');
              setVisible([true, true]);
              setHovered(null);
            }}
          >
            {t.reset}
          </button>
        </Menu>
      </PanelTitle>
      <div className="trend-body">
        <div className="trend-toolbar">
          <div className="revenue-caption">
            {t.revenue} <strong>{formatNumber(locale, sum / 100, 2)} MAD</strong>
          </div>
          <div className="legend">
            {[t.newClient, t.existing].map((label, index) => (
              <button
                key={label}
                aria-pressed={visible[index]}
                onClick={() =>
                  setVisible((previous) => previous.map((value, i) => (i === index ? !value : value)))
                }
              >
                <i />
                {label}
              </button>
            ))}
          </div>
          <div className="segments">
            {periods.map((value) => (
              <button
                key={value}
                aria-pressed={period === value}
                onClick={() => {
                  setPeriod(value);
                  setHovered(null);
                }}
              >
                {t.periods[value]}
              </button>
            ))}
          </div>
        </div>
        <div className="matrix-view" dir="ltr">
          <svg
            viewBox={`${-labelGutter} -12 ${viewWidth} ${plotHeight + 48}`}
            role="img"
            aria-label={t.trend}
            onPointerLeave={() => setHovered(null)}
          >
            <defs>
              <pattern
                id="crm-cells"
                x="52"
                y="1"
                width="11.1"
                height={rowHeight}
                patternUnits="userSpaceOnUse"
              >
                <rect width="9.2" height="8.7" fill="var(--chart-grid)" />
              </pattern>
            </defs>
            <rect x="52" y="1" width="666" height={plotHeight} fill="url(#crm-cells)" />
            {Array.from({ length: 8 }, (_, index) => (
              <g key={index}>
                <text x="44" y={5 + (index * plotHeight) / 7} textAnchor="end">
                  {new Intl.NumberFormat(locale === 'fr' ? 'fr-FR' : 'ar-MA', {
                    notation: 'compact',
                    maximumFractionDigits: 1,
                  }).format((top * (7 - index)) / 700)}
                </text>
              </g>
            ))}
            {data.map(({ date, newClient, existing }, i) => {
              const left = 52 + i * slot;
              const base = visible[0] ? Math.round((newClient / top) * count) : 0;
              const height = Math.min(count, base + (visible[1] ? Math.round((existing / top) * count) : 0));
              return (
                <g key={date}>
                  {Array.from({ length: height }, (_, row) =>
                    Array.from({ length: units }, (_, col) => (
                      <rect
                        key={`${row}-${col}`}
                        x={left + (slot - units * 11.1) / 2 + col * 11.1}
                        y={plotBottom - (row + 1) * rowHeight}
                        width="9.2"
                        height="8.7"
                        fill={row < base ? 'var(--chart-green)' : 'var(--chart-green-soft)'}
                      />
                    )),
                  )}
                  {(period !== 'week' || i % 5 === 0) && (
                    <text x={left + slot / 2} y={plotBottom + 24} textAnchor="middle">
                      {labelOf(date).toUpperCase()}
                    </text>
                  )}
                  <rect
                    x={left}
                    y="1"
                    width={slot}
                    height={plotHeight}
                    fill="transparent"
                    onPointerEnter={() => setHovered(i)}
                  />
                </g>
              );
            })}
            {point && (
              <g pointerEvents="none">
                <path d={`M${currentX} 1v${plotHeight}`} stroke="var(--chart-green)" strokeDasharray="2 3" />
                <circle
                  cx={currentX}
                  cy={
                    plotBottom -
                    (plotHeight * ((visible[0] ? point.newClient : 0) + (visible[1] ? point.existing : 0))) /
                      top
                  }
                  r="4.5"
                  fill="var(--crm-accent)"
                  stroke="white"
                  strokeWidth="2"
                />
              </g>
            )}
          </svg>
          {point && (
            <aside
              className="chart-tooltip"
              style={{ left: `${Math.min(((currentX + labelGutter) * 100) / viewWidth + 2, 65)}%` }}
            >
              <div>{labelOf(point.date)}</div>
              {visible[0] && (
                <p>
                  {t.newClient} <strong>{formatNumber(locale, point.newClient / 100, 2)} MAD</strong>
                </p>
              )}
              {visible[1] && (
                <p>
                  {t.existing} <strong>{formatNumber(locale, point.existing / 100, 2)} MAD</strong>
                </p>
              )}
            </aside>
          )}
        </div>
        <input
          className="visually-hidden chart-focus"
          type="range"
          aria-label={t.trend}
          min="0"
          max={data.length - 1}
          value={hovered ?? 0}
          onFocus={() => setHovered(0)}
          onBlur={() => setHovered(null)}
          onChange={(e) => setHovered(Number(e.target.value))}
        />
      </div>
    </section>
  );
}

function ProductRevenue({
  products,
  locale,
  t,
  to,
  changeDate,
}: {
  products: DashboardData['products'];
  locale: string;
  t: Labels;
  to: string;
  changeDate: (date: string) => void;
}) {
  const max = Math.max(1, ...products.map((product) => Math.abs(product.amount)));
  const sum = products.reduce((total, product) => total + product.amount, 0);
  const start = `${to.slice(0, 4)}-01-01`;
  const visible = products.slice(0, 13);
  const baseline = 134;
  return (
    <section className="panel revenue-panel">
      <PanelTitle label={t.breakdown}>
        <Menu label={t.breakdown}>
          <Link href={{ pathname: `/${locale}/analytics`, query: { from: start, to, by: 'type' } }}>
            {t.analysis}
          </Link>
        </Menu>
      </PanelTitle>
      <div className="breakdown-body">
        <div className="breakdown-meta">
          <div>
            {t.breakdownAmount}
            <strong>{formatNumber(locale, sum / 100, 2)} MAD</strong>
          </div>
          <DateControl
            locale={locale}
            label={`${t.date} · ${t.breakdown}`}
            value={to}
            start={start}
            onChange={changeDate}
          />
        </div>
        <Link
          className="analysis-action"
          href={{ pathname: `/${locale}/analytics`, query: { from: start, to, by: 'type' } }}
        >
          <Icon name="trend" size={15} />
          {t.analysis}
          <Icon name="right" size={14} />
        </Link>
        {visible.length ? (
          <svg className="revenue-chart" viewBox="0 0 340 160" role="img" aria-label={t.breakdownAmount}>
            {Array.from({ length: 7 }, (_, i) => (
              <path key={i} d={`M1 ${10 + i * 20}H337`} stroke="var(--chart-rule)" strokeDasharray="2 3" />
            ))}
            {visible.map((product, i) => {
              const x = ((i + 0.5) * 338) / visible.length;
              const height = (Math.abs(product.amount) / max) * 112;
              return (
                <g key={i} strokeLinecap="round" strokeWidth="4.2">
                  <title>{`${product.label} · ${formatNumber(locale, product.amount / 100, 2)} MAD`}</title>
                  <path stroke="var(--chart-rule)" d={`M${x} ${baseline - 2}v-120`} />
                  <path
                    stroke={product.amount < 0 ? '#777' : 'var(--chart-green)'}
                    d={`M${x} ${baseline - 2}v-${height}`}
                  />
                </g>
              );
            })}
            <path d={`M0 ${baseline}H338`} stroke="var(--chart-rule)" />
            <text x="2" y={baseline + 22}>
              {formatDate(locale, start, { day: 'numeric', month: 'short' }).toUpperCase()}
            </text>
            <text x="337" y={baseline + 22} textAnchor="end">
              {formatDate(locale, to, { day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase()}
            </text>
          </svg>
        ) : (
          <p className="empty-orders">{t.noData}</p>
        )}
      </div>
    </section>
  );
}

const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();

function orderCells(order: DashboardOrder, locale: string, t: Labels) {
  return [
    order.code,
    order.client,
    order.product,
    t.status[order.status]!,
    formatNumber(locale, order.litres / 1000, 1),
    formatNumber(locale, order.unit / 100, 2),
    formatNumber(locale, order.total / 100, 2),
  ];
}

function download(rows: DashboardOrder[], locale: string, t: Labels) {
  const csv = [t.columns, ...rows.map((order) => orderCells(order, locale, t))]
    .map((row) =>
      row
        .map((cell) => {
          const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(cell) ? `'${cell}` : cell;
          return `"${safe.replaceAll('"', '""')}"`;
        })
        .join(';'),
    )
    .join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'commandes-kayas.csv';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function CrmDashboard({
  data,
  locale,
  canCreate,
}: {
  data: DashboardData;
  locale: string;
  canCreate: boolean;
}) {
  const t = dashboardLabels(locale);
  const router = useRouter();
  const pathname = usePathname();
  const query = useSearchParams();
  const [search, setSearch] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportFailed, setExportFailed] = useState(false);
  const [status, setStatus] = useState<number | null>(null);
  const [sort, setSort] = useState<{ index: number; asc: boolean } | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [page, setPage] = useState(0);
  const values = [t.revenue, t.count, t.clients, t.conversion];

  function replace(name: string, value: string) {
    const params = new URLSearchParams(query);
    params.set(name, value);
    setPage(0);
    setSelected([]);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }

  async function exportRows(rows: DashboardOrder[]) {
    setExporting(true);
    setExportFailed(false);
    try {
      const current = await exportDashboardOrders(rows.map((row) => row.id));
      if (!current) setExportFailed(true);
      else download(current, locale, t);
    } catch {
      setExportFailed(true);
    } finally {
      setExporting(false);
    }
  }

  const term = normalize(search);
  const rows = data.orders.filter(
    (order) =>
      (status === null || status === order.status) &&
      [order.code, order.product, order.client].some((value) => normalize(value).includes(term)),
  );
  if (sort)
    rows.sort((a, b) => {
      const key = ['code', 'client', 'product', 'status', 'litres', 'unit', 'total'][
        sort.index
      ] as keyof DashboardOrder;
      const left = a[key];
      const right = b[key];
      const order =
        typeof left === 'number' && typeof right === 'number'
          ? left - right
          : String(left).localeCompare(String(right), locale);
      return sort.asc ? order : -order;
    });
  const shown = rows.slice(page * 4, page * 4 + 4);
  const shownIds = new Set(shown.map((row) => row.id));
  const checked = shown.length > 0 && shown.every((row) => selected.includes(row.id));

  return (
    <div className="crm-dashboard">
      <div className="dashboard-heading">
        <div className="dashboard-controls">
          <label className="select-control control">
            <select
              aria-label={t.periodLabel}
              value={data.period}
              onChange={(event) => replace('period', event.target.value)}
            >
              {periods.map((value) => (
                <option key={value} value={value}>
                  {t.periods[value]}
                </option>
              ))}
            </select>
            <Icon name="down" size={13} />
          </label>
          <DateControl
            locale={locale}
            label={t.date}
            value={data.date}
            onChange={(date) => replace('date', date)}
          />
          <button
            className="control primary"
            disabled={!rows.length || exporting}
            onClick={() => void exportRows(rows)}
          >
            <Icon name="file" />
            {t.export}
          </button>
        </div>
      </div>
      {exportFailed && <p role="alert">{t.exportFailed}</p>}
      <div className="kpis">
        {data.metrics.map(({ value, previous }, index) => {
          const delta =
            value === null || previous === null || (index !== 3 && previous === 0)
              ? null
              : index === 3
                ? value - previous
                : (100 * (value - previous)) / previous;
          const max = Math.max(value ?? 0, previous ?? 0, 1);
          return (
            <section className="kpi" key={values[index]}>
              <div className="kpi-main">
                <h2>{values[index]}</h2>
                <div className="metric">
                  <strong>
                    {value === null
                      ? '—'
                      : formatNumber(
                          locale,
                          index === 0 ? value / 100 : value,
                          index === 0 ? 2 : index === 3 ? 1 : 0,
                        )}
                  </strong>
                  {value !== null && (index === 0 || index === 3) && <span>{index === 0 ? 'MAD' : '%'}</span>}
                </div>
                <svg className="spark" viewBox="0 0 56 46" aria-hidden="true">
                  <path
                    d={`M29 43v-${((previous ?? 0) / max) * 33}`}
                    stroke="var(--chart-green-soft)"
                    strokeWidth="2.2"
                  />
                  <path
                    d={`M39 43v-${((value ?? 0) / max) * 41}`}
                    stroke="var(--chart-green)"
                    strokeWidth="2.2"
                  />
                </svg>
              </div>
              <div className="kpi-footer">
                <Info />
                <span>
                  {delta === null ? (
                    '—'
                  ) : (
                    <strong data-negative={delta < 0}>
                      {delta > 0 ? '+' : ''}
                      {formatNumber(locale, delta, 1)} {index === 3 ? 'pt' : '%'}
                    </strong>
                  )}{' '}
                  {t.prior}
                </span>
              </div>
            </section>
          );
        })}
      </div>
      <div className="analytics">
        <ProductRevenue
          products={data.products}
          locale={locale}
          t={t}
          to={data.productTo}
          changeDate={(date) => replace('productTo', date)}
        />
        <SalesTrend trend={data.trend} locale={locale} t={t} />
      </div>
      <section className="panel orders-panel">
        <PanelTitle label={t.recent}>
          <div className="table-tools">
            <label className="search">
              <Icon name="search" size={16} />
              <input
                type="search"
                aria-label={t.search}
                placeholder={t.search}
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(0);
                }}
              />
            </label>
            {canCreate && (
              <Link className="control new-order" href={`/${locale}/orders/new`}>
                <Icon name="plus" size={15} />
                {t.newOrder}
              </Link>
            )}
            <Menu label={t.filters}>
              <button
                onClick={() => {
                  setStatus(null);
                  setPage(0);
                }}
              >
                {t.all}
                {status === null && ' ✓'}
              </button>
              {t.status.map((label, index) => (
                <button
                  key={label}
                  onClick={() => {
                    setStatus(index);
                    setPage(0);
                  }}
                >
                  {label}
                  {status === index && ' ✓'}
                </button>
              ))}
              <button
                disabled={exporting || !rows.some((row) => selected.includes(row.id))}
                onClick={() =>
                  download(
                    rows.filter((row) => selected.includes(row.id)),
                    locale,
                    t,
                  )
                }
              >
                {t.selected}
              </button>
            </Menu>
          </div>
        </PanelTitle>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    aria-label={t.selectAll}
                    checked={checked}
                    disabled={!shown.length}
                    ref={(node) => {
                      if (node)
                        node.indeterminate = !checked && shown.some((row) => selected.includes(row.id));
                    }}
                    onChange={() =>
                      setSelected((previous) =>
                        checked
                          ? previous.filter((id) => !shownIds.has(id))
                          : [...new Set([...previous, ...shownIds])],
                      )
                    }
                  />
                </th>
                {t.columns.map((label, index) => (
                  <th
                    key={label}
                    aria-sort={sort?.index === index ? (sort.asc ? 'ascending' : 'descending') : undefined}
                  >
                    <button
                      onClick={() => {
                        setSort({ index, asc: sort?.index !== index || !sort.asc });
                        setPage(0);
                      }}
                    >
                      {label}
                      <Icon name="sort" size={12} />
                    </button>
                  </th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody>
              {shown.map((order) => (
                <tr key={order.id} data-checked={selected.includes(order.id)}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={order.code}
                      checked={selected.includes(order.id)}
                      onChange={() =>
                        setSelected((previous) =>
                          previous.includes(order.id)
                            ? previous.filter((id) => id !== order.id)
                            : [...previous, order.id],
                        )
                      }
                    />
                  </td>
                  {orderCells(order, locale, t).map((value, index) => (
                    <td key={index}>
                      {index === 0 ? (
                        <Link className="order-id" href={`/${locale}/orders/${order.id}`}>
                          {value}
                        </Link>
                      ) : index === 3 ? (
                        <span className="status" data-status={order.status}>
                          <i />
                          {value}
                        </span>
                      ) : index === 6 ? (
                        <strong>{value}</strong>
                      ) : (
                        value
                      )}
                    </td>
                  ))}
                  <td>
                    <Menu label={t.open + ' ' + order.code}>
                      <Link href={`/${locale}/orders/${order.id}`}>{t.open}</Link>
                      <button disabled={exporting} onClick={() => void exportRows([order])}>
                        {t.export}
                      </button>
                    </Menu>
                  </td>
                </tr>
              ))}
              {!shown.length && (
                <tr>
                  <td colSpan={9} className="empty-orders">
                    {t.empty}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {rows.length > 4 && (
          <div className="page-controls">
            <button
              className="control"
              aria-label={locale === 'fr' ? 'Page précédente' : 'الصفحة السابقة'}
              disabled={!page}
              onClick={() => setPage(page - 1)}
            >
              ‹
            </button>
            <span>
              {page + 1} / {Math.ceil(rows.length / 4)}
            </span>
            <button
              className="control"
              aria-label={locale === 'fr' ? 'Page suivante' : 'الصفحة التالية'}
              disabled={(page + 1) * 4 >= rows.length}
              onClick={() => setPage(page + 1)}
            >
              ›
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
