// Applies db/migrations as the migrator role.
//   corepack pnpm db:migrate
import { existsSync, readFileSync } from 'node:fs';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { databaseConnectionOptions, hostedDatabaseTls } from '../src/lib/db/connection-options';
import { installJobQueue } from '../src/modules/clock/service/job-scheduler.ts';
import { handleHelp } from './cli-help';

export const MIGRATIONS_FOLDER = 'db/migrations';

export const SEED_ROLE_GRANTS_FILE = 'db/seed/seed-role.sql';

/** The pilot seed gets its idempotent grants only where the seed role can log in. */
export async function applySeedRoleGrants(pool: pg.Pool | pg.PoolClient): Promise<boolean> {
  const { rowCount } = await pool.query(
    `select 1 from pg_roles where rolname = 'belgobeton_seed' and rolcanlogin`,
  );
  if (!rowCount) return false;
  await pool.query(readFileSync(SEED_ROLE_GRANTS_FILE, 'utf8'));
  return true;
}

export async function runMigrations(migratorUrl: string, hosted = false): Promise<void> {
  if (hosted) {
    const url = new URL(migratorUrl);
    if (url.port === '6543') throw new Error('Use a direct or session PostgreSQL URL for migrations.');
    if (!/^belgobeton_migrator(?:\.[a-z0-9]+)?$/.test(decodeURIComponent(url.username))) {
      throw new Error('Use the dedicated belgobeton_migrator role for hosted migrations.');
    }
  }
  const pool = new pg.Pool({ ...databaseConnectionOptions(migratorUrl, hosted), max: 1 });
  const client = await pool.connect().catch(async (error: unknown) => {
    await pool.end();
    throw error;
  });
  try {
    // Both concurrent maintenance runs and an interrupted rollout must preserve one migration journal.
    await client.query('select pg_advisory_lock(714121, 32401)');
    await migrate(drizzle(client), { migrationsFolder: MIGRATIONS_FOLDER });
    if (!hosted) await applySeedRoleGrants(client);
    // R17-03: on every run (not only the one that applied 0212): their sessions are revoked, and a usable reserved-role account stops it.
    // R18-03: the revocation is its OWN committed statement, so the refusal that follows cannot roll it back.
    await client.query('select public.revoke_reserved_sessions()');
    await client.query('select public.admit_no_reserved_accounts()');
  } finally {
    client.release(true); // Discard the connection and its session advisory lock.
    await pool.end();
  }
  // pg-boss owns its schema (T23); it is installed with the migrator and handed to the system role.
  if (!hosted) await installJobQueue(migratorUrl);
}

if (import.meta.main) {
  handleHelp(import.meta.url);
  if (!hostedDatabaseTls() && existsSync('.env.local')) process.loadEnvFile('.env.local');
  const { loadMaintenanceEnv } = await import('../src/lib/env.ts');
  const hosted = hostedDatabaseTls();
  if (hosted && process.env.VERCEL === '1') {
    throw new Error('Run database migrations from the maintenance environment, outside Vercel.');
  }
  await runMigrations(loadMaintenanceEnv(process.env).DATABASE_URL_MIGRATOR, hosted);
  console.log('Migrations applied');
}
