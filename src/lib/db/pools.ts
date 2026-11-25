import pg from 'pg';
import { getEnv } from '../server-env';
import { databaseConnectionOptions, hostedDatabaseTls } from './connection-options';

export type PoolRole = 'app' | 'auth' | 'system';

const URL_OF = {
  app: 'DATABASE_URL_APP',
  auth: 'DATABASE_URL_AUTH',
  system: 'DATABASE_URL_SYSTEM',
} as const;

const pools = new Map<PoolRole, pg.Pool>();

/** One lazily created pool per runtime database role (the migrator never runs inside the app). */
export function getPool(role: PoolRole): pg.Pool {
  let pool = pools.get(role);
  if (!pool) {
    const onVercel = process.env.VERCEL === '1';
    pool = new pg.Pool({
      ...databaseConnectionOptions(getEnv()[URL_OF[role]], hostedDatabaseTls()),
      max: onVercel ? 2 : 10,
      ...(onVercel ? { idleTimeoutMillis: 5000, allowExitOnIdle: true } : {}),
    });
    pool.on('error', () => console.error('Idle database connection failed', role));
    pools.set(role, pool);
  }
  return pool;
}
