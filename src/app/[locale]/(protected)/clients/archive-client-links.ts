import 'server-only';

import { getPool } from '@/lib/db/pools';
import { inRequest, type SessionUser } from '@/modules/platform-security';

export function listArchiveClientLinks(user: SessionUser): Promise<Map<string, string>> {
  return inRequest(getPool('app'), user, async (tx) => {
    const { rows } = await tx.query<{ id: string; client_id: string }>(
      'select id, client_id from history.archive_client_map',
    );
    return new Map(rows.map(({ id, client_id }) => [id, client_id]));
  });
}
