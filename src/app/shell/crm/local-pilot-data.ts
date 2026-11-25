import 'server-only';

import type pg from 'pg';
import { readPublicArchive } from '@/lib/db/public-archive';
import { getPool } from '@/lib/db/pools';
import { kayasHistorySchema, type KayasHistory } from '@/lib/kayas-history';
import { localPilotEnabled } from '@/lib/local-pilot';
import { localPilotReviewSchema, type LocalPilotReview } from '@/lib/local-pilot-review';
import { can, inRequest, type SessionUser } from '@/modules/platform-security';
import { canReadKayasHistory } from './archive-access';

export type { LocalPilotClient, LocalPilotReview } from '@/lib/local-pilot-review';

export async function loadKayasHistory(user: SessionUser): Promise<KayasHistory | null> {
  if (user.publicEditor) return loadPublicKayasHistory();
  if (!canReadKayasHistory(user)) return null;

  return inRequest(getPool('app'), user, readKayasHistory);
}

export function loadPublicKayasHistory(): Promise<KayasHistory | null> {
  return readPublicArchive(readKayasHistory);
}

async function readKayasHistory(tx: pg.PoolClient): Promise<KayasHistory | null> {
  const { rows: relations } = await tx.query<{ archive: string | null }>(
    "SELECT to_regclass('history.source_archive') AS archive",
  );
  if (!relations[0]?.archive) return null;

  const { rows } = await tx.query<{ payload: unknown }>(
    'SELECT payload FROM history.source_archive ORDER BY imported_at DESC, id DESC LIMIT 1',
  );
  return rows[0] ? kayasHistorySchema.parse(rows[0].payload) : null;
}

export async function loadLocalPilot(user: SessionUser): Promise<LocalPilotReview | null> {
  if (!localPilotEnabled() || !can(user.role, 'parties.read') || !can(user.role, 'statements.client')) {
    return null;
  }

  return inRequest(getPool('app'), user, async (tx) => {
    const { rows: relations } = await tx.query<{ review: string | null }>(
      "SELECT to_regclass('local_pilot.client_review') AS review",
    );
    if (!relations[0]?.review) return null;

    const { rows } = await tx.query<{ payload: unknown }>(
      'SELECT payload FROM local_pilot.client_review WHERE id = 1',
    );
    if (!rows[0]) return null;
    const result = localPilotReviewSchema.safeParse(rows[0].payload);
    if (!result.success) throw new Error('Le lot du CRM local est dans un format invalide.');
    return result.data;
  });
}
