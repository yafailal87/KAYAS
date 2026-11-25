import 'server-only';

import type pg from 'pg';
import { kayasPublicArchiveEnabled, kayasPublicEditorEnabled } from '../kayas-archive-profile';
import { getPool } from './pools';

export async function readPublicArchive<T>(read: (tx: pg.PoolClient) => Promise<T>): Promise<T | null> {
  if (!kayasPublicArchiveEnabled() && !kayasPublicEditorEnabled()) return null;
  const client = await getPool('publicArchive').connect();
  try {
    await client.query('BEGIN READ ONLY');
    const result = await read(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
