import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { formatM3 } from '@/modules/operations/ui/format';
import { EmptyState, FilterBar, Pagination, StatusPill, Table, Td, Th } from '@/ui';
import { hrefWith, paginate, type Page, type SearchParams } from '@/ui/list-model';
import type { ClientDelivery, ClientHistoricalDelivery, ClientOrder } from './client-operations-data';

const first = (value: SearchParams[string]) => (Array.isArray(value) ? value[0] : value) ?? '';
const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const orderStatus = (order: ClientOrder) => {
  if (order.cancelled) return 'cancelled';
  if (order.deliveredL >= order.orderedL) return 'delivered';
  return order.deliveredL > 0 ? 'partial' : 'pending';
};

const orderPills = { cancelled: 'cancelled', delivered: 'paid', partial: 'due', pending: 'neutral' } as const;
const deliveryPills = {
  cancelled: 'cancelled',
  refused: 'late',
  delivered: 'paid',
  loaded: 'neutral',
} as const;

const orderParams = { text: 'clientOpsOrderQ', status: 'clientOpsOrderStatus', page: 'clientOpsOrderPage' };
const deliveryParams = {
  text: 'clientOpsDeliveryQ',
  status: 'clientOpsDeliveryStatus',
  page: 'clientOpsDeliveryPage',
};

type PanelProps<T> = { locale: string; rows: T[] | null; path: string; query?: SearchParams };
type FilterParams = { text: string; status: string; page: string };

function filterOperations<T, K extends string>(
  rows: T[],
  query: SearchParams,
  keys: FilterParams,
  statuses: Record<K, string>,
  statusOf: (row: T) => K,
  contentOf: (row: T) => (string | null)[],
) {
  const text = normalize(first(query[keys.text]).trim());
  const requested = first(query[keys.status]);
  const status = Object.hasOwn(statuses, requested) ? requested : '';
  return paginate(
    rows.filter(
      (row) =>
        (!status || statusOf(row) === status) &&
        (!text || contentOf(row).some((field) => field && normalize(field).includes(text))),
    ),
    { page: query[keys.page] },
  );
}

async function OperationsFilters({
  path,
  query,
  keys,
  statuses,
  title,
}: {
  path: string;
  query: SearchParams;
  keys: FilterParams;
  statuses: Record<string, string>;
  title: string;
}) {
  const list = await getTranslations('list');
  const preserved = Object.entries(query).filter(
    ([key, value]) => !Object.values(keys).includes(key) && first(value),
  );
  const selectedStatus = first(query[keys.status]);
  return (
    <FilterBar
      label={`${list('filters')} · ${title}`}
      applyLabel={list('apply')}
      resetLabel={list('reset')}
      resetHref={hrefWith(
        path,
        query,
        { [keys.text]: null, [keys.status]: null, [keys.page]: null },
        keys.page,
      )}
      className="mb-3"
    >
      {preserved.map(([name, value]) => (
        <input key={name} name={name} value={first(value)} type="hidden" />
      ))}
      <label className="block sm:col-span-2">
        <span className="field-label">{list('search')}</span>
        <input className="input mt-1" type="search" name={keys.text} defaultValue={first(query[keys.text])} />
      </label>
      <label className="block">
        <span className="field-label">{list('status')}</span>
        <select
          className="input mt-1"
          name={keys.status}
          defaultValue={Object.hasOwn(statuses, selectedStatus) ? selectedStatus : ''}
        >
          <option value="">{list('statusAll')}</option>
          {Object.entries(statuses).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
    </FilterBar>
  );
}

async function OperationsPagination({
  page,
  path,
  query,
  pageParam,
}: {
  page: Page<unknown>;
  path: string;
  query: SearchParams;
  pageParam: string;
}) {
  if (page.pages === 1) return null;
  const list = await getTranslations('list');
  return (
    <Pagination
      page={page}
      pageParam={pageParam}
      path={path}
      q={query}
      labels={{
        prev: list('prev'),
        next: list('next'),
        nav: list('pageNav'),
        range: list('range', { from: page.from, to: page.to, total: page.total }),
      }}
    />
  );
}

export async function ClientOrdersPanel({
  locale,
  rows,
  path,
  query,
  canOpenOrder = false,
}: PanelProps<ClientOrder> & { canOpenOrder?: boolean }) {
  if (rows === null) return null;
  const [t, operation, list, note] = await Promise.all([
    getTranslations('ledger.orderList'),
    getTranslations('masterData.clients.operations'),
    getTranslations('list'),
    getTranslations('operations.note'),
  ]);
  const statuses = {
    pending: operation('pendingOrder'),
    partial: operation('partiallyDelivered'),
    delivered: operation('deliveredOrder'),
    cancelled: t('cancelled'),
  };
  const q = { ...query, tab: 'operations' };
  const page = filterOperations(rows, q, orderParams, statuses, orderStatus, (order) => [
    order.code,
    order.clientPo,
    order.typeCode,
    order.siteLabel,
  ]);

  return (
    <section aria-labelledby="client-orders-title" className="space-y-3" data-testid="client-orders-panel">
      <h2 id="client-orders-title">{t('title')}</h2>
      {rows.length === 0 ? (
        <EmptyState title={t('none')} />
      ) : (
        <>
          <OperationsFilters
            path={path}
            query={q}
            keys={orderParams}
            statuses={statuses}
            title={t('title')}
          />
          {page.total === 0 ? (
            <EmptyState title={list('noMatch')} />
          ) : (
            <Table data-testid="client-orders-list">
              <thead>
                <tr>
                  <Th>{t('code')}</Th>
                  <Th>{operation('clientPo')}</Th>
                  <Th>{operation('orderDate')}</Th>
                  <Th>{t('deliveryDate')}</Th>
                  <Th>{note('site')}</Th>
                  <Th>{t('type')}</Th>
                  <Th numeric>{t('delivered')}</Th>
                  <Th>{t('state')}</Th>
                </tr>
              </thead>
              <tbody>
                {page.rows.map((order) => {
                  const status = orderStatus(order);
                  return (
                    <tr key={order.id}>
                      <Td>
                        {canOpenOrder ? (
                          <Link className="underline" prefetch={false} href={`/${locale}/orders/${order.id}`}>
                            <bdi dir="ltr">{order.code}</bdi>
                          </Link>
                        ) : (
                          <bdi dir="ltr">{order.code}</bdi>
                        )}
                      </Td>
                      <Td>
                        <bdi>{order.clientPo ?? '—'}</bdi>
                      </Td>
                      <Td>
                        <bdi dir="ltr">{order.orderDate}</bdi>
                      </Td>
                      <Td>
                        <bdi dir="ltr">{order.deliveryDate}</bdi>
                      </Td>
                      <Td>{order.siteLabel ?? '—'}</Td>
                      <Td>
                        <bdi dir="ltr">{order.typeCode}</bdi>
                      </Td>
                      <Td numeric>
                        <bdi dir="ltr">
                          {formatM3(order.deliveredL)} / {formatM3(order.orderedL)} m³
                        </bdi>
                      </Td>
                      <Td>
                        <StatusPill status={orderPills[status]}>{statuses[status]}</StatusPill>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
          <OperationsPagination page={page} path={path} query={q} pageParam={orderParams.page} />
        </>
      )}
    </section>
  );
}

export async function ClientDeliveriesPanel({ locale, rows, path, query }: PanelProps<ClientDelivery>) {
  if (rows === null) return null;
  const [t, operation, list, stage, note] = await Promise.all([
    getTranslations('operations.deliveries'),
    getTranslations('masterData.clients.operations'),
    getTranslations('list'),
    getTranslations('ledger.orderChain.stages'),
    getTranslations('operations.note'),
  ]);
  const statuses = {
    loaded: stage('loaded'),
    delivered: t('delivered'),
    refused: t('refused'),
    cancelled: t('cancelled'),
  };
  const q = { ...query, tab: 'operations' };
  const page = filterOperations(
    rows,
    q,
    deliveryParams,
    statuses,
    (delivery) => delivery.status,
    (delivery) => [delivery.blNo, delivery.orderCode, delivery.siteLabel],
  );
  const title = operation('deliveriesTitle');

  return (
    <section
      aria-labelledby="client-deliveries-title"
      className="space-y-3"
      data-testid="client-deliveries-panel"
    >
      <h2 id="client-deliveries-title">{title}</h2>
      {rows.length === 0 ? (
        <EmptyState title={t('none')} />
      ) : (
        <>
          <OperationsFilters path={path} query={q} keys={deliveryParams} statuses={statuses} title={title} />
          {page.total === 0 ? (
            <EmptyState title={list('noMatch')} />
          ) : (
            <Table data-testid="client-deliveries-list">
              <thead>
                <tr>
                  <Th>{t('bl')}</Th>
                  <Th>{note('order')}</Th>
                  <Th>{note('site')}</Th>
                  <Th>{(await getTranslations('operations.loads'))('date')}</Th>
                  <Th numeric>{t('volume')}</Th>
                  <Th>{list('status')}</Th>
                </tr>
              </thead>
              <tbody>
                {page.rows.map((delivery) => (
                  <tr key={delivery.id}>
                    <Td>
                      <Link
                        className="underline"
                        prefetch={false}
                        href={`/${locale}/deliveries/${delivery.id}`}
                      >
                        <bdi dir="ltr">{delivery.blNo}</bdi>
                      </Link>
                    </Td>
                    <Td>
                      <bdi dir="ltr">{delivery.orderCode}</bdi>
                    </Td>
                    <Td>{delivery.siteLabel ?? '—'}</Td>
                    <Td>
                      <bdi dir="ltr">{delivery.loadDate}</bdi>
                    </Td>
                    <Td numeric>
                      <bdi dir="ltr">{formatM3(Math.abs(delivery.volumeL))} m³</bdi>
                    </Td>
                    <Td>
                      <StatusPill status={deliveryPills[delivery.status]}>
                        {statuses[delivery.status]}
                      </StatusPill>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          <OperationsPagination page={page} path={path} query={q} pageParam={deliveryParams.page} />
        </>
      )}
    </section>
  );
}

export async function ClientHistoricalDeliveriesPanel({
  rows,
  path,
  query,
}: Omit<PanelProps<ClientHistoricalDelivery>, 'locale'>) {
  if (!rows?.length) return null;
  const [t, history, loads, sites] = await Promise.all([
    getTranslations('operations.deliveries'),
    getTranslations('historyImport'),
    getTranslations('operations.loads'),
    getTranslations('masterData.sites'),
  ]);
  const pageParam = 'clientOpsHistoricalPage';
  const page = paginate(rows, { page: query?.[pageParam] });
  return (
    <section
      aria-labelledby="client-historical-deliveries-title"
      className="space-y-3"
      data-testid="client-historical-deliveries-panel"
    >
      <h2 id="client-historical-deliveries-title">{history('clientDeliveries')}</h2>
      <Table>
        <thead>
          <tr>
            <Th>{t('bl')}</Th>
            <Th>{history('recon.plant')}</Th>
            <Th>{sites('label')}</Th>
            <Th>{loads('date')}</Th>
            <Th numeric>{t('volume')}</Th>
          </tr>
        </thead>
        <tbody>
          {page.rows.map((delivery) => (
            <tr key={delivery.id}>
              <Td>
                <bdi dir="ltr">{delivery.blNo ?? '—'}</bdi>
              </Td>
              <Td>{delivery.plantName ?? '—'}</Td>
              <Td>{delivery.siteLabel ?? '—'}</Td>
              <Td>
                <bdi dir="ltr">{delivery.date}</bdi>
              </Td>
              <Td numeric>
                <bdi dir="ltr">{formatM3(delivery.volumeL)} m³</bdi>
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
      <OperationsPagination
        page={page}
        path={path}
        query={{ ...query, tab: 'operations' }}
        pageParam={pageParam}
      />
    </section>
  );
}
