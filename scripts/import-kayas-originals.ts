// Imports and encrypts the original documents of the local KAYAS CRM.
// node --import ./scripts/register-ts-paths.mjs scripts/import-kayas-originals.ts <dossier> <application.env> <administration.env>
import { createHash, randomUUID } from 'node:crypto';
import { constants, readFileSync } from 'node:fs';
import { open, readdir } from 'node:fs/promises';
import { basename, extname, join, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import pg from 'pg';
import { parseKeyring, type Keyring } from '../src/lib/crypto/keyring.ts';
import { localPilotEnabled } from '../src/lib/local-pilot.ts';
import { handleHelp } from './cli-help.ts';

handleHelp(import.meta.url);

class ImportRefused extends Error {}

const mediaTypes = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  pdf: 'application/pdf',
} as const;
type Kind = keyof typeof mediaTypes;

function maintenanceConnection(applicationPath: string, administrationPath: string) {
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
  if (!application.FIELD_ENCRYPTION_KEYS) {
    throw new ImportRefused('Clé de chiffrement du CRM introuvable.');
  }
  url.username = 'postgres';
  url.password = administration.POSTGRES_SUPERUSER_PASSWORD;
  return { url, keyring: parseKeyring(application.FIELD_ENCRYPTION_KEYS) };
}

function excludedName(name: string): boolean {
  return (
    name.startsWith('.') ||
    name.startsWith('~$') ||
    name.toLowerCase() === 'juridique' ||
    /(?:^|\D)2025(?:\D|$)/.test(name) ||
    extname(name).toLowerCase() === '.lnk'
  );
}

async function listSourcePaths(root: string): Promise<string[]> {
  const files: string[] = [];
  async function walk(parent: string) {
    for (const entry of await readdir(join(root, parent), { withFileTypes: true })) {
      if (excludedName(entry.name) || entry.isSymbolicLink()) continue;
      const relative = parent ? `${parent}/${entry.name}` : entry.name;
      if (entry.isDirectory()) await walk(relative);
      else if (entry.isFile()) files.push(relative);
    }
  }
  await walk('');
  if (!files.length) throw new ImportRefused('Le dossier source ne contient aucun document.');
  if (new Set(files.map((path) => path.normalize('NFC'))).size !== files.length) {
    throw new ImportRefused('Deux chemins source ont le même nom Unicode normalisé.');
  }
  return files.sort();
}

const fileSignatures = {
  xlsx: Buffer.from('504b0304', 'hex'),
  xls: Buffer.from('d0cf11e0a1b11ae1', 'hex'),
  pdf: Buffer.from('%PDF-'),
} satisfies Record<Kind, Buffer>;

function fileKind(name: string, bytes: Buffer) {
  const extension = extname(name).toLowerCase();
  const expected = extension === '.tmp' ? ['xlsx'] : extension ? [extension.slice(1)] : ['pdf'];
  const kind = (Object.keys(fileSignatures) as Kind[]).find(
    (key) =>
      expected.includes(key) && bytes.subarray(0, fileSignatures[key].length).equals(fileSignatures[key]),
  );
  if (!kind) throw new ImportRefused('Un document ne correspond pas à un format source reconnu.');
  return kind;
}

async function readSource(root: string, relativePath: string) {
  const handle = await open(join(root, relativePath), constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const before = await handle.stat();
    if (!before.isFile() || before.size === 0 || before.size > 2_147_483_647) {
      throw new ImportRefused('Un document source a une taille invalide.');
    }
    const bytes = await handle.readFile();
    const after = await handle.stat();
    if (after.mtimeMs !== before.mtimeMs || after.size !== before.size || bytes.length !== before.size) {
      throw new ImportRefused('Un document source a changé pendant la lecture. Relancez l’import.');
    }
    const sourceName = basename(relativePath).normalize('NFC');
    const kind = fileKind(sourceName, bytes);
    const filename = extname(sourceName).toLowerCase() === `.${kind}` ? sourceName : `${sourceName}.${kind}`;
    return { bytes, kind, filename, sha256: createHash('sha256').update(bytes).digest('hex') };
  } finally {
    await handle.close();
  }
}

const archiveTables = `
  CREATE TABLE history.original_blob (
    sha256 text PRIMARY KEY CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    sealed bytea NOT NULL
  );
  CREATE TABLE history.original_file (
    id uuid PRIMARY KEY,
    relative_path text UNIQUE NOT NULL,
    filename text NOT NULL,
    media_type text NOT NULL,
    byte_size integer NOT NULL CHECK (byte_size > 0),
    sha256 text NOT NULL REFERENCES history.original_blob (sha256),
    imported_at timestamptz NOT NULL DEFAULT clock_timestamp()
  );
  DO $policies$
  DECLARE table_name text;
  BEGIN
    FOREACH table_name IN ARRAY ARRAY['original_blob', 'original_file'] LOOP
      EXECUTE format('ALTER TABLE history.%I OWNER TO belgobeton_migrator', table_name);
      EXECUTE format('ALTER TABLE history.%I ENABLE ROW LEVEL SECURITY', table_name);
      EXECUTE format('ALTER TABLE history.%I FORCE ROW LEVEL SECURITY', table_name);
      EXECUTE format('REVOKE ALL ON history.%I FROM PUBLIC, belgobeton_app, belgobeton_auth, belgobeton_system', table_name);
      EXECUTE format('GRANT SELECT ON history.%I TO belgobeton_app', table_name);
      EXECUTE format('CREATE POLICY owner_read ON history.%I FOR SELECT TO belgobeton_app
                      USING (ctx.actor_role() = ''owner'')', table_name);
      EXECUTE format('CREATE TRIGGER immutable_row BEFORE UPDATE OR DELETE ON history.%I
                      FOR EACH ROW EXECUTE FUNCTION audit.forbid_change()', table_name);
      EXECUTE format('CREATE TRIGGER immutable_table BEFORE TRUNCATE ON history.%I
                      FOR EACH STATEMENT EXECUTE FUNCTION audit.forbid_change()', table_name);
    END LOOP;
  END
  $policies$;
`;

type ExistingFile = {
  relative_path: string;
  filename: string;
  media_type: string;
  byte_size: number;
  sha256: string;
};

async function inventory(root: string, paths: string[]) {
  const byType = { xlsx: 0, xls: 0, pdf: 0 };
  let bytes = 0;
  const unique = new Set<string>();
  for (const path of paths) {
    const source = await readSource(root, path);
    byType[source.kind] += 1;
    bytes += source.bytes.length;
    unique.add(source.sha256);
  }
  return { files: paths.length, ...byType, bytes, uniqueBlobs: unique.size };
}

async function importOriginals(root: string, paths: string[], url: URL, keyring: Keyring) {
  const client = new pg.Client({ connectionString: url.href, connectionTimeoutMillis: 4000 });
  await client.connect();
  try {
    await client.query('BEGIN');
    const { rows: targets } = await client.query<{ db: string; training: boolean }>(
      'SELECT current_database() AS db, public.training_seeded() AS training',
    );
    if (targets[0]?.db !== 'kayas_octobre' || targets[0].training !== false) {
      throw new ImportRefused('La base locale de KAYAS n’a pas été reconnue.');
    }
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('kayas:historical-originals', 0))");
    const { rows: owners } = await client.query<{ id: string }>(
      `SELECT id FROM public."user" WHERE role = 'owner' AND status = 'active' FOR SHARE`,
    );
    if (owners.length !== 1) throw new ImportRefused('Un seul propriétaire actif est requis.');
    const { rows: tables } = await client.query<{ originals: string | null; blobs: string | null }>(
      `SELECT to_regclass('history.original_file') AS originals, to_regclass('history.original_blob') AS blobs`,
    );
    if (!tables[0]?.originals && !tables[0]?.blobs) await client.query(archiveTables);
    else if (!tables[0]?.originals || !tables[0]?.blobs) {
      throw new ImportRefused('Le stockage des originaux est incomplet.');
    }

    const { rows: files } = await client.query<ExistingFile>(
      'SELECT relative_path, filename, media_type, byte_size, sha256 FROM history.original_file',
    );
    const { rows: storedBlobs } = await client.query<{ sha256: string }>(
      'SELECT sha256 FROM history.original_blob',
    );
    const existing = new Map(files.map((file) => [file.relative_path, file]));
    const available = new Set(storedBlobs.map(({ sha256 }) => sha256));
    const unique = new Set<string>();
    const digest = createHash('sha256');
    const byType = { xlsx: 0, xls: 0, pdf: 0 };
    let bytes = 0;
    let insertedFiles = 0;
    let insertedBlobs = 0;

    for (const sourcePath of paths) {
      const source = await readSource(root, sourcePath);
      const relative = sourcePath.normalize('NFC');
      const size = source.bytes.length;
      const mime = mediaTypes[source.kind];
      digest.update(JSON.stringify([relative, source.sha256]));
      byType[source.kind] += 1;
      unique.add(source.sha256);
      bytes += size;
      const prior = existing.get(relative);
      if (prior) {
        if (
          prior.sha256 !== source.sha256 ||
          prior.byte_size !== size ||
          prior.media_type !== mime ||
          prior.filename !== source.filename
        ) {
          throw new ImportRefused('Un chemin déjà importé a changé. Les versions archivées sont préservées.');
        }
        continue;
      }
      if (!available.has(source.sha256)) {
        const sealed = keyring.encryptBytes(
          source.bytes,
          Buffer.from(`history.original:${source.sha256}`, 'utf8'),
        );
        await client.query('INSERT INTO history.original_blob (sha256, sealed) VALUES ($1, $2)', [
          source.sha256,
          sealed,
        ]);
        available.add(source.sha256);
        insertedBlobs += 1;
      }
      await client.query(
        `INSERT INTO history.original_file (id, relative_path, filename, media_type, byte_size, sha256)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [randomUUID(), relative, source.filename, mime, size, source.sha256],
      );
      insertedFiles += 1;
    }

    const summary = {
      files: paths.length,
      ...byType,
      bytes,
      uniqueBlobs: unique.size,
      insertedFiles,
      insertedBlobs,
    };
    if (insertedFiles > 0) {
      await client.query(
        `SELECT set_config('app.user_id', $1, true), set_config('app.role', 'owner', true),
                set_config('app.request_id', 'kayas-originals-import', true)`,
        [owners[0]!.id],
      );
      await client.query(
        `SELECT audit.record('import', 'history.original_file', $1, NULL, $2::jsonb,
                             'Import local des documents originaux KAYAS')`,
        [digest.digest('hex'), JSON.stringify(summary)],
      );
    }
    await client.query('COMMIT');
    return summary;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

async function main() {
  const [input, application, administration] = process.argv.slice(2);
  if (!input || (application !== '--inventory' && (!application || !administration))) {
    throw new ImportRefused(
      'Dossier des originaux requis, avec --inventory ou les deux fichiers de configuration.',
    );
  }
  const root = resolve(input);
  const paths = await listSourcePaths(root);
  if (application === '--inventory') {
    console.log(JSON.stringify(await inventory(root, paths)));
    return;
  }
  const { url, keyring } = maintenanceConnection(application!, administration!);
  console.log(JSON.stringify(await importOriginals(root, paths, url, keyring)));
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
