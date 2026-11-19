'use server';

import { getRequestClock } from '@/app/request-clock';
import { getPool } from '@/lib/db/pools';
import { listOrders } from '@/modules/ledger';
import { recordMoneyExport } from '@/modules/platform-security';
import { authorize } from '@/modules/platform-security/auth/guards';
import { currentAuthState } from '@/modules/platform-security/auth/request-state';
import { toDashboardOrder } from './dashboard-data';

export async function exportDashboardOrders(ids: string[]) {
  if (!Array.isArray(ids) || !ids.length || ids.some((id) => typeof id !== 'string')) return null;
  const pool = getPool('app');
  const access = await authorize('orders.read_money', { appPool: pool, getState: currentAuthState });
  if (!access.ok) return null;

  const today = (await getRequestClock()).today();
  const orders = await listOrders(pool, access.user, { today });
  const byId = new Map(orders.map((order) => [order.id, order]));
  const rows = [...new Set(ids)].flatMap((id) => {
    const order = byId.get(id);
    return order ? [toDashboardOrder(order)] : [];
  });
  if (!rows.length) return null;
  await recordMoneyExport(pool, access.user, 'export:crm-orders');
  return rows;
}
