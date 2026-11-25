// Checks the restricted runtime connections, applied migrations and isolation of request context.
//   node --env-file=.env.hosted.ops --import ./scripts/register-ts-paths.mjs scripts/db-hosted-verify.ts
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { databaseConnectionOptions } from '../src/lib/db/connection-options';
import { loadEnv } from '../src/lib/env';
import { handleHelp } from './cli-help';

handleHelp(import.meta.url);

const env = loadEnv(process.env);
const actor = '00000000-0000-4000-8000-000000000001';
const migrations = JSON.parse(readFileSync('db/migrations/meta/_journal.json', 'utf8')).entries.length;
const connections = [
  { role: 'belgobeton_app', url: env.DATABASE_URL_APP },
  { role: 'belgobeton_auth', url: env.DATABASE_URL_AUTH },
  { role: 'belgobeton_system', url: env.DATABASE_URL_SYSTEM },
] as const;

for (const { role, url } of connections) {
  const client = new pg.Client(databaseConnectionOptions(url, true));
  await client.connect();
  try {
    const { rows } = await client.query<{ role: string; restricted: boolean }>(`
      select current_user as role, not (
        rolsuper or rolreplication or rolbypassrls or rolcreaterole or rolcreatedb
        or has_schema_privilege(current_user, 'public', 'CREATE')
        or exists (select 1 from pg_auth_members where member = pg_roles.oid)
      ) as restricted from pg_roles where rolname = current_user
    `);
    if (rows[0]?.role !== role || !rows[0].restricted) throw new Error(`Unsafe database login: ${role}.`);
    const { rowCount: exposedSecrets } = await client.query(`
      select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where (n.nspname, c.relname) in (
        ('vault', 'decrypted_secrets'), ('net', 'http_request_queue'), ('net', '_http_response')
      ) and has_schema_privilege(current_user, n.oid, 'USAGE')
        and has_table_privilege(current_user, c.oid, 'SELECT')
    `);
    if (exposedSecrets) throw new Error(`Extension infrastructure is readable by ${role}.`);
    if (role === 'belgobeton_auth') {
      await client.query('select 1 from public."user" limit 0');
    } else {
      const { rows } = await client.query<{ applied: number }>(
        'select public.applied_migrations() as applied',
      );
      if ((rows[0]?.applied ?? 0) < migrations) throw new Error('Some KAYAS migrations are missing.');
      if (role === 'belgobeton_system') await client.query('select public.training_seeded()');
    }
    await client.query('begin read only');
    try {
      await client.query("select set_config('app.user_id', $1, true)", [actor]);
      const { rows } = await client.query<{ actor: string | null }>('select ctx.user_id() as actor');
      if (rows[0]?.actor !== actor) throw new Error(`Transaction context is unavailable: ${role}.`);
    } finally {
      await client.query('rollback');
    }
    const { rows: context } = await client.query<{ actor: string | null }>('select ctx.user_id() as actor');
    if (context[0]?.actor !== null) throw new Error(`Transaction context did not clear: ${role}.`);
  } finally {
    await client.end();
  }
}

console.log(`Verified ${connections.length} restricted TLS logins and ${migrations} migrations.`);
