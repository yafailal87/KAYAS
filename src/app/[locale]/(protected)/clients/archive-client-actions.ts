'use server';

import { randomUUID } from 'node:crypto';
import { loadKayasHistory } from '@/app/shell/crm/local-pilot-data';
import { getPool } from '@/lib/db/pools';
import { kayasPublicEditorEnabled } from '@/lib/kayas-archive-profile';
import { singleTransactionPool } from '@/modules/importer/service/tx-pool';
import { createClient, findClientByIce } from '@/modules/master-data';
import type { ClientActionResult } from '@/modules/master-data/ui/clients/actions';
import { authorize, ForbiddenError, inRequest } from '@/modules/platform-security';
import { currentAuthState } from '@/modules/platform-security/next';

// @permission parties.write — identify an archive client before creating its operational fiche.
export async function linkArchivedClientAction(key: unknown, input: unknown): Promise<ClientActionResult> {
  if (!kayasPublicEditorEnabled()) return { ok: false, error: 'FORBIDDEN' };
  if (typeof key !== 'string' || !/^[0-9a-f]{32}$/.test(key)) return { ok: false, error: 'INVALID' };
  const pool = getPool('app');
  const allowed = await authorize('parties.write', { getState: currentAuthState, appPool: pool });
  if (!allowed.ok) return { ok: false, error: allowed.reason };
  const { user } = allowed;
  const history = await loadKayasHistory(user);
  if (!history?.clients.some((client) => client.key === key)) return { ok: false, error: 'NOT_FOUND' };
  try {
    const result = await inRequest(pool, user, async (tx): Promise<ClientActionResult> => {
      await tx.query("select pg_advisory_xact_lock(hashtextextended('kayas:archive-client:' || $1, 0))", [
        key,
      ]);
      const existing = await tx.query<{ client_id: string }>(
        'select client_id from history.archive_client_map where id = $1',
        [key],
      );
      // A second click or retry opens the same live fiche, without overwriting the first save.
      if (existing.rows[0]) return { ok: true, id: existing.rows[0].client_id, similar: [] };

      const created = await createClient(singleTransactionPool(tx, randomUUID()), user, input);
      if (!created.ok) return { ok: false, error: created.error };
      const { client, similar } = created.value;
      await tx.query('insert into history.archive_client_map (id, client_id) values ($1, $2)', [
        key,
        client.id,
      ]);
      return { ok: true, id: client.id, similar };
    });
    if (result.ok || result.error !== 'DUPLICATE_ICE') return result;
    const ice = typeof input === 'object' && input !== null ? (input as { ice?: unknown }).ice : undefined;
    const existing = typeof ice === 'string' ? await findClientByIce(pool, user, ice) : null;
    return { ...result, ...(existing ? { existing } : {}) };
  } catch (error) {
    if (error instanceof ForbiddenError) return { ok: false, error: 'FORBIDDEN' };
    throw error;
  }
}
