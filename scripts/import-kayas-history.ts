// Imports consolidated KAYAS history into the local CRM database.
// node scripts/import-kayas-history.ts <historique.json> <application.env> <administration.env>
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import pg from 'pg';
import { kayasHistorySchema } from '../src/lib/kayas-history.ts';
import { localPilotEnabled } from '../src/lib/local-pilot.ts';
import { handleHelp } from './cli-help.ts';

handleHelp(import.meta.url);

class ImportRefused extends Error {}

function maintenanceConnection(applicationPath: string, administrationPath: string): URL {
  const application = parseEnv(readFileSync(applicationPath, 'utf8'));
  if (!localPilotEnabled(application)) {
    throw new ImportRefused('Import réservé à la base locale existante de KAYAS.');
  }
  const applicationUrl = new URL(application.DATABASE_URL_APP!);
  const administration = parseEnv(readFileSync(administrationPath, 'utf8'));
  let url: URL;
  try {
    url = new URL(administration.DATABASE_URL_MIGRATOR ?? '');
  } catch {
    throw new ImportRefused('Connexion d’administration du CRM invalide.');
  }
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    url.host !== applicationUrl.host ||
    url.pathname !== applicationUrl.pathname ||
    url.username !== 'belgobeton_migrator' ||
    url.search ||
    url.hash ||
    !administration.POSTGRES_SUPERUSER_PASSWORD
  ) {
    throw new ImportRefused('Connexion d’administration du CRM invalide.');
  }
  url.username = 'postgres';
  url.password = administration.POSTGRES_SUPERUSER_PASSWORD;
  return url;
}

const sourceArchiveSql = `
  CREATE TABLE history.source_archive (
    id text PRIMARY KEY CHECK (id = source_hash),
    source_hash text NOT NULL UNIQUE CHECK (source_hash ~ '^[0-9a-f]{64}$'),
    payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
    imported_at timestamptz NOT NULL DEFAULT clock_timestamp()
  );
  ALTER TABLE history.source_archive OWNER TO belgobeton_migrator;
  ALTER TABLE history.source_archive ENABLE ROW LEVEL SECURITY;
  ALTER TABLE history.source_archive FORCE ROW LEVEL SECURITY;
  REVOKE ALL ON history.source_archive FROM PUBLIC, belgobeton_app, belgobeton_auth, belgobeton_system;
  GRANT SELECT ON history.source_archive TO belgobeton_app;
  CREATE POLICY source_archive_read ON history.source_archive FOR SELECT TO belgobeton_app
    USING (ctx.actor_role() IN ('owner', 'app_admin'));
  CREATE TRIGGER immutable_row BEFORE UPDATE OR DELETE ON history.source_archive
    FOR EACH ROW EXECUTE FUNCTION audit.forbid_change();
  CREATE TRIGGER immutable_table BEFORE TRUNCATE ON history.source_archive
    FOR EACH STATEMENT EXECUTE FUNCTION audit.forbid_change();
`;

async function main() {
  const [input, application, administration] = process.argv.slice(2);
  if (!input || !application || !administration) {
    throw new ImportRefused('Fichiers d’archive, d’application et d’administration requis.');
  }
  const url = maintenanceConnection(application, administration);
  let inputValue: unknown;
  try {
    inputValue = JSON.parse(readFileSync(input, 'utf8'));
  } catch {
    throw new ImportRefused('Fichier d’archive illisible ou invalide.');
  }
  const result = kayasHistorySchema.safeParse(inputValue);
  if (!result.success) throw new ImportRefused('Fichier d’archive au format inattendu.');

  const archive = JSON.stringify(result.data);
  const digest = createHash('sha256').update(archive).digest('hex');
  const aggregates = Object.fromEntries(
    Object.entries(result.data.stats).filter(
      ([, value]) =>
        typeof value === 'number' || (typeof value === 'string' && /^\d{4}-\d{2}(-\d{2})?$/.test(value)),
    ),
  );
  const client = new pg.Client({ connectionString: url.href, connectionTimeoutMillis: 4000 });
  await client.connect();
  let applied = false;
  try {
    await client.query('BEGIN');
    const { rows: targets } = await client.query<{ db: string; training: boolean }>(
      'SELECT current_database() AS db, public.training_seeded() AS training',
    );
    if (targets[0]?.db !== 'kayas_octobre' || targets[0].training !== false) {
      throw new ImportRefused('La base locale de KAYAS n’a pas été reconnue.');
    }
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('kayas:source-archive', 0))");
    const { rows: owners } = await client.query<{ id: string }>(
      `SELECT id FROM public."user" WHERE role = 'owner' AND status = 'active' FOR SHARE`,
    );
    if (owners.length !== 1) throw new ImportRefused('Un seul propriétaire actif est requis.');

    const { rows: tables } = await client.query<{ archive: string | null }>(
      "SELECT to_regclass('history.source_archive') AS archive",
    );
    if (!tables[0]?.archive) await client.query(sourceArchiveSql);

    const { rowCount } = await client.query(
      `INSERT INTO history.source_archive (id, source_hash, payload)
       VALUES ($1, $1, $2::jsonb) ON CONFLICT (source_hash) DO NOTHING`,
      [digest, archive],
    );
    applied = rowCount === 1;
    if (applied) {
      await client.query(
        `SELECT set_config('app.user_id', $1, true), set_config('app.role', 'owner', true),
                set_config('app.request_id', 'kayas-history-source-import', true)`,
        [owners[0]!.id],
      );
      await client.query(
        `SELECT audit.record('import', 'history.source_archive', $1, NULL, $2::jsonb,
                             'Import local des archives KAYAS')`,
        [digest, JSON.stringify(aggregates)],
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
  console.log(JSON.stringify({ applied, ...aggregates }));
}

main().catch((error: unknown) => {
  if (error instanceof ImportRefused) console.error(error.message);
  else {
    const code = (error as { code?: string } | null)?.code;
    console.error(
      typeof code === 'string' && /^[A-Z0-9_]{5,20}$/.test(code)
        ? `Échec de l’import (${code}).`
        : 'Échec de l’import.',
    );
  }
  process.exitCode = 1;
});
