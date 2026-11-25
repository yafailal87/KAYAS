import pg from 'pg';
import { getEnv } from '../server-env';
import { databaseConnectionOptions, hostedDatabaseTls } from './connection-options';

export type PoolRole = 'app' | 'auth' | 'system' | 'publicArchive';

const URL_OF = {
  app: 'DATABASE_URL_APP',
  auth: 'DATABASE_URL_AUTH',
  system: 'DATABASE_URL_SYSTEM',
  publicArchive: 'DATABASE_URL_PUBLIC_ARCHIVE',
} as const;

const pools = new Map<PoolRole, pg.Pool>();

/** One lazily created pool per runtime database role (the migrator never runs inside the app). */
export function getPool(role: PoolRole): pg.Pool {
  let pool = pools.get(role);
  if (!pool) {
    const onVercel = process.env.VERCEL === '1';
    const connectionString = getEnv()[URL_OF[role]];
    if (!connectionString) throw new Error('Database login is not configured for ' + role);
    pool = new pg.Pool({
      ...databaseConnectionOptions(connectionString, hostedDatabaseTls()),
      max: onVercel ? 2 : 10,
      ...(onVercel ? { idleTimeoutMillis: 5000, allowExitOnIdle: true } : {}),
    });
    pool.on('error', () => console.error('Idle database connection failed', role));
    pools.set(role, pool);
  }
  return pool;
}
