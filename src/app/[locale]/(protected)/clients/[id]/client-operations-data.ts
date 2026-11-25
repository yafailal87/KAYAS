import type pg from 'pg';
import { getEnv } from '@/lib/server-env';
import { can, inRequest, require as requirePermission, type SessionUser } from '@/modules/platform-security';

export interface ClientOrder {
  id: string;
  code: string;
  clientPo: string | null;
  orderDate: string;
  deliveryDate: string;
  siteId: string | null;
  siteLabel: string | null;
  typeCode: string;
  orderedL: number;
  deliveredL: number;
  cancelled: boolean;
}

export interface ClientDelivery {
  id: string;
  blNo: string;
  orderId: string;
  orderCode: string;
  siteId: string | null;
  siteLabel: string | null;
  loadDate: string;
  deliveredAt: string | null;
  volumeL: number;
  hasScan: boolean;
  status: 'loaded' | 'delivered' | 'refused' | 'cancelled';
}

export interface ClientHistoricalDelivery {
  id: string;
  blNo: string | null;
  plantName: string | null;
  siteLabel: string | null;
  date: string;
  volumeL: number;
}

export interface ClientIncident {
  id: string;
  caseNo: number;
  orderCode: string;
  blNo: string | null;
  status: 'open' | 'decided';
  decision: string | null;
  openedAt: string;
}

function readOrders(pool: pg.Pool, user: SessionUser, clientId: string): Promise<ClientOrder[]> {
  return inRequest(pool, user, async (tx) => {
    const { rows } = await tx.query<Omit<ClientOrder, 'deliveredL'> & { deliveredL: string }>(
      `select id, code, client_po as "clientPo", site_id as "siteId", site_label as "siteLabel", type_code as "typeCode",
              to_char(order_date, 'YYYY-MM-DD') as "orderDate", to_char(delivery_date, 'YYYY-MM-DD') as "deliveryDate",
              ordered_l as "orderedL", delivered_l::text as "deliveredL", cancelled
         from public.client_order_operations($1)
        order by delivery_date desc, code desc`,
      [clientId],
    );
    return rows.map((order) => ({ ...order, deliveredL: Number(order.deliveredL) }));
  });
}

function readDeliveries(pool: pg.Pool, user: SessionUser, orders: ClientOrder[]): Promise<ClientDelivery[]> {
  if (orders.length === 0) return Promise.resolve([]);
  const sites = new Map(orders.map((order) => [order.id, order.siteId]));
  const includeScan = can(user.role, 'delivery_files.read');
  return inRequest(pool, user, async (tx) => {
    const { rows } = await tx.query<Omit<ClientDelivery, 'siteId'>>(
      `select d.id, n.bl_no as "blNo", d.order_id as "orderId", n.order_code as "orderCode", n.site_label as "siteLabel",
              to_char(n.load_date, 'YYYY-MM-DD') as "loadDate", n.volume_l as "volumeL",
              to_char(g.at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as "deliveredAt",
              ($2::boolean and exists (select 1 from delivery_file f where f.delivery_id = d.id)) as "hasScan",
              case when d.reverses_id is not null or exists (select 1 from delivery r where r.reverses_id = d.id) then 'cancelled'
                   when loss.volume_l >= d.volume_l then 'refused'
                   when n.cancelled then 'cancelled'
                   when g.at is not null then 'delivered'
                   else 'loaded' end as status
         from delivery d
         cross join lateral public.delivery_note(d.id) n
         left join delivery_delivered g on g.delivery_id = d.id
         left join delivery_loss loss on loss.delivery_id = d.id
        where d.order_id = any($1::uuid[])
        order by n.load_date desc, n.bl_no desc`,
      [orders.map((order) => order.id), includeScan],
    );
    return rows.map((delivery) => ({ ...delivery, siteId: sites.get(delivery.orderId) ?? null }));
  });
}

function readHistoricalDeliveries(
  pool: pg.Pool,
  user: SessionUser,
  clientId: string,
): Promise<ClientHistoricalDelivery[]> {
  return inRequest(pool, user, async (tx) => {
    const { rows } = await tx.query<ClientHistoricalDelivery>(
      `select d.id, d.bl_raw as "blNo", p.name as "plantName", d.site_raw as "siteLabel",
              to_char(d.delivery_date, 'YYYY-MM-DD') as date, d.volume_l as "volumeL"
         from history.delivery d
         join history.batch b on b.id = d.batch_id and b.status = 'applied'
         left join public.plant p on p.id = d.plant_id
        where d.client_id = $1
        order by d.delivery_date desc, d.bl_raw desc nulls last, d.id desc`,
      [clientId],
    );
    return rows;
  });
}

function readIncidents(pool: pg.Pool, user: SessionUser, orderIds: string[]): Promise<ClientIncident[]> {
  if (orderIds.length === 0) return Promise.resolve([]);
  return inRequest(pool, user, async (tx) => {
    const { rows } = await tx.query<ClientIncident>(
      `select c.id, c.case_no as "caseNo", o.code as "orderCode", d.bl_no as "blNo", c.status, c.decision,
              to_char(c.opened_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as "openedAt"
         from cancellation_case c
         join sales_order_ops o on o.id = c.order_id
         left join delivery d on d.id = c.delivery_id
        where c.order_id = any($1::uuid[])
        order by c.opened_at desc, c.id desc`,
      [orderIds],
    );
    return rows;
  });
}

export async function loadClientOperations(
  pool: pg.Pool,
  user: SessionUser,
  { clientId, today }: { clientId: string; today: string },
) {
  await requirePermission(pool, user, 'parties.read');
  const ordersRead = can(user.role, 'orders.chain')
    ? readOrders(pool, user, clientId)
    : Promise.resolve(null);
  const [orders, deliveries, historicalDeliveries, unbilledBlCount, incidents] = await Promise.all([
    ordersRead,
    can(user.role, 'deliveries.read')
      ? ordersRead.then((orders) => (orders ? readDeliveries(pool, user, orders) : null))
      : null,
    can(user.role, 'history.read') ? readHistoricalDeliveries(pool, user, clientId) : [],
    can(user.role, 'invoices.queue')
      ? inRequest(pool, user, async (tx) => {
          const { rows } = await tx.query<{ count: number }>(
            'select count(*)::integer as count from public.invoice_queue() where client_id = $1',
            [clientId],
          );
          return rows[0]?.count ?? 0;
        })
      : null,
    getEnv().CANCELLATIONS_ENABLED && can(user.role, 'cancellations.read') && can(user.role, 'orders.read')
      ? ordersRead.then((orders) =>
          orders
            ? readIncidents(
                pool,
                user,
                orders.map((order) => order.id),
              )
            : null,
        )
      : null,
  ]);
  const nextDeliveryDate =
    orders?.findLast(
      (order) => !order.cancelled && order.deliveredL < order.orderedL && order.deliveryDate >= today,
    )?.deliveryDate ?? null;

  return {
    orders,
    orderDetailAllowed: can(user.role, 'orders.read_money'),
    deliveries,
    historicalDeliveries,
    unbilledBlCount,
    nextDeliveryDate,
    incidents,
    openIncidentsCount: incidents?.filter((incident) => incident.status === 'open').length ?? null,
  };
}
