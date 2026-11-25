import type pg from 'pg';
import { inRequest, require as requirePermission, type SessionUser } from '@/modules/platform-security';

export async function loadWorkingClientIds(
  pool: pg.Pool,
  user: SessionUser,
  { clientIds, today }: { clientIds: readonly string[]; today: string },
): Promise<Set<string>> {
  await requirePermission(pool, user, 'parties.read');
  if (clientIds.length === 0) return new Set();

  const { rows } = await inRequest(pool, user, (tx) =>
    tx.query<{ client_id: string }>('select client_id from public.working_client_ids($1::uuid[], $2::date)', [
      clientIds,
      today,
    ]),
  );
  return new Set(rows.map((row) => row.client_id));
}
