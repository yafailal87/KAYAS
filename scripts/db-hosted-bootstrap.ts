// Prepares an existing, dedicated managed PostgreSQL database without creating a database or requiring SUPERUSER.
//   node --env-file=.env.hosted.ops --import ./scripts/register-ts-paths.mjs scripts/db-hosted-bootstrap.ts
// Use a direct or session connection for DATABASE_URL_HOSTED_ADMIN. The admin and migrator passwords stay off Vercel.
import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';
import pg from 'pg';
import { databaseConnectionOptions } from '../src/lib/db/connection-options';
import { handleHelp } from './cli-help';

const credentials = {
  DATABASE_URL_MIGRATOR: 'belgobeton_migrator',
  DATABASE_URL_APP: 'belgobeton_app',
  DATABASE_URL_AUTH: 'belgobeton_auth',
  DATABASE_URL_SYSTEM: 'belgobeton_system',
} as const;
const dataApiRoles = ['anon', 'authenticated', 'service_role'];

function connectionUrl(source: NodeJS.ProcessEnv, field: string): URL {
  try {
    const url = new URL(source[field] ?? '');
    if (
      !['postgres:', 'postgresql:'].includes(url.protocol) ||
      !url.hostname ||
      !url.username ||
      !url.password
    )
      throw new Error();
    if (!/^\/[^/]+$/.test(url.pathname)) throw new Error();
    return url;
  } catch {
    throw new Error(`${field} must be a PostgreSQL URL with a user, password and database name.`);
  }
}

/** PostgreSQL accepts the stored SCRAM verifier. The plaintext password never enters SQL or the query log. */
function scramVerifier(password: string): string {
  const iterations = 4096;
  const salt = randomBytes(16);
  const salted = pbkdf2Sync(password, salt, iterations, 32, 'sha256');
  const serverKey = createHmac('sha256', salted).update('Server Key').digest('base64');
  const clientKey = createHmac('sha256', salted).update('Client Key').digest();
  const storedKey = createHash('sha256').update(clientKey).digest('base64');
  return `SCRAM-SHA-256$${iterations}:${salt.toString('base64')}$${storedKey}:${serverKey}`;
}

function targetOf(url: URL) {
  const direct = /^db\.([a-z0-9]+)\.supabase\.co$/.exec(url.hostname);
  const pooled = url.hostname.endsWith('.pooler.supabase.com')
    ? /\.([a-z0-9]+)$/.exec(decodeURIComponent(url.username))
    : null;
  return `${direct?.[1] ?? pooled?.[1] ?? `${url.hostname}:${url.port || '5432'}`}${url.pathname}`;
}

type DbRole = 'belgobeton_seed' | (typeof credentials)[keyof typeof credentials];

async function ensureRole(client: pg.Client, role: DbRole, password?: string) {
  const { rows } = await client.query<{ elevated: boolean }>(
    `select rolsuper or rolreplication or rolbypassrls or rolcreaterole or rolcreatedb
              or exists (select 1 from pg_auth_members where member = pg_roles.oid) as elevated
       from pg_roles where rolname = $1`,
    [role],
  );
  if (rows[0]?.elevated) throw new Error(`Unsafe PostgreSQL role attributes or memberships: ${role}.`);
  const access = password ? `LOGIN PASSWORD ${client.escapeLiteral(scramVerifier(password))}` : 'NOLOGIN';
  const verb = rows.length ? 'ALTER' : 'CREATE';
  await client.query(`${verb} ROLE ${client.escapeIdentifier(role)} ${access} NOINHERIT`);
}

export async function bootstrapHostedDatabase(source: NodeJS.ProcessEnv): Promise<void> {
  const admin = connectionUrl(source, 'DATABASE_URL_HOSTED_ADMIN');
  if (admin.port === '6543') throw new Error('Use a direct or session URL for DATABASE_URL_HOSTED_ADMIN.');
  const roles = Object.entries(credentials).map(([field, role]) => {
    const url = connectionUrl(source, field);
    if (field === 'DATABASE_URL_MIGRATOR' && url.port === '6543')
      throw new Error('Use a direct or session URL for DATABASE_URL_MIGRATOR.');
    if (targetOf(admin) !== targetOf(url)) throw new Error(`${field} points to another database.`);
    if (decodeURIComponent(url.username).split('.')[0] !== role)
      throw new Error(`${field} must connect as ${role}.`);
    const password = decodeURIComponent(url.password);
    if (!/^[!-~]{20,}$/.test(password))
      throw new Error(`${field} needs a random password of 20+ ASCII characters.`);
    return { role, password };
  });
  if (new Set(roles.map(({ password }) => password)).size !== roles.length)
    throw new Error('Use a different password for each database role.');
  const client = new pg.Client(databaseConnectionOptions(admin.href, true));
  await client.connect();
  try {
    await client.query('begin');
    await client.query('select pg_advisory_xact_lock(714121, 32401)');
    const { rows } = await client.query<{ database: string; admin: string }>(
      'select current_database() as database, current_user as admin',
    );
    const database = client.escapeIdentifier(rows[0]!.database);
    const adminRole = rows[0]!.admin;
    if (roles.some(({ role }) => role === adminRole) || adminRole === 'belgobeton_seed')
      throw new Error('Use a separate administrative credential for hosted bootstrap.');
    for (const { role, password } of roles) await ensureRole(client, role, password);
    await ensureRole(client, 'belgobeton_seed');

    const migrator = client.escapeIdentifier(credentials.DATABASE_URL_MIGRATOR);
    const logins = roles.map(({ role }) => client.escapeIdentifier(role)).join(', ');
    await client.query(`GRANT CONNECT ON DATABASE ${database} TO ${logins}`);
    await client.query(`GRANT CREATE ON DATABASE ${database} TO ${migrator}`);
    // public can have a provider-managed owner. The migration role only needs to create objects and grant its schema usage.
    await client.query(`GRANT USAGE, CREATE ON SCHEMA public TO ${migrator} WITH GRANT OPTION`);
    await client.query('REVOKE ALL ON SCHEMA public FROM PUBLIC');
    const { rows: webRoles } = await client.query<{ rolname: string }>(
      'select rolname from pg_roles where rolname = any($1)',
      [dataApiRoles],
    );
    for (const { rolname } of webRoles)
      await client.query(`REVOKE ALL ON SCHEMA public FROM ${client.escapeIdentifier(rolname)}`);

    const { rowCount } = await client.query(
      `select 1 from pg_roles where rolname = any($1)
          and (has_schema_privilege(rolname, 'public', 'USAGE,CREATE')
            or has_database_privilege(rolname, current_database(), 'CREATE'))`,
      [dataApiRoles],
    );
    if (rowCount) throw new Error('The managed Data API roles still have access to the CRM schema.');
    await client.query('commit');
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

if (import.meta.main) {
  handleHelp(import.meta.url);
  await bootstrapHostedDatabase(process.env);
  console.log('Hosted PostgreSQL roles prepared.');
}
