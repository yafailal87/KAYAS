// Verify the local KAYAS archive without writing or exporting private data:
//   pnpm archive:kayas --check <pilote.env> <administration.env>
// Transfer it to the named Supabase project after initializing the CRM and its owner:
//   pnpm archive:kayas --copy <pilote.env> <administration.env> <project-ref>
// This reads the named configurations locally, and .env.hosted.ops for the maintenance connection
// and destination FIELD_ENCRYPTION_KEYS. It copies the archive and originals only.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual, parseEnv } from 'node:util';
import pg from 'pg';
import { parseKeyring, type Keyring } from '../src/lib/crypto/keyring.ts';
import { databaseConnectionOptions } from '../src/lib/db/connection-options.ts';
import { kayasHistorySchema } from '../src/lib/kayas-history.ts';
import { localPilotEnabled } from '../src/lib/local-pilot.ts';
import { handleHelp } from './cli-help.ts';

class TransferRefused extends Error {}

interface Snapshot {
  id: string;
  payload: unknown;
  importedAt: string;
}

interface Original {
  id: string;
  path: string;
  filename: string;
  mediaType: string;
  size: number;
  digest: string;
  importedAt: string;
}

interface ArchiveConnection {
  db: pg.Client;
  keys: Keyring;
}

const digestPattern = /^[a-f0-9]{64}$/;
const mediaTypes = new Set([
  'application/pdf',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

function readConfig(file: string) {
  return parseEnv(readFileSync(file, 'utf8'));
}

function getSource(pilotPath: string, administrationPath: string): ArchiveConnection {
  const app = readConfig(pilotPath);
  const ops = readConfig(administrationPath);
  if (!localPilotEnabled(app) || !app.FIELD_ENCRYPTION_KEYS || !ops.POSTGRES_SUPERUSER_PASSWORD) {
    throw new TransferRefused('La configuration locale de KAYAS est introuvable.');
  }
  const url = new URL(app.DATABASE_URL_APP!);
  url.username = 'postgres';
  url.password = ops.POSTGRES_SUPERUSER_PASSWORD;
  return {
    db: new pg.Client({ connectionString: url.href, connectionTimeoutMillis: 4_000 }),
    keys: parseKeyring(app.FIELD_ENCRYPTION_KEYS),
  };
}

function getTarget(projectRef: string): ArchiveConnection {
  const config = readConfig('.env.hosted.ops');
  const url = URL.parse(config.DATABASE_URL_MIGRATOR ?? '');
  const user = url ? decodeURIComponent(url.username) : '';
  const direct = url?.hostname === `db.${projectRef}.supabase.co` && user === 'belgobeton_migrator';
  const pooled =
    url?.hostname.endsWith('.pooler.supabase.com') && user === `belgobeton_migrator.${projectRef}`;
  if (
    !url ||
    !/^[a-z0-9]{20}$/.test(projectRef) ||
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !url.password ||
    url.pathname === '/' ||
    (url.port && url.port !== '5432') ||
    !(direct || pooled) ||
    !config.FIELD_ENCRYPTION_KEYS
  ) {
    throw new TransferRefused('La connexion de maintenance ne correspond pas au projet Supabase indiqué.');
  }
  const ca = config.KAYAS_DATABASE_CA?.replaceAll('\\n', '\n');
  const options = databaseConnectionOptions(url.href, true);
  return {
    db: new pg.Client({ ...options, ...(ca ? { ssl: { rejectUnauthorized: true, ca } } : {}) }),
    keys: parseKeyring(config.FIELD_ENCRYPTION_KEYS),
  };
}

function hash(value: string | Uint8Array) {
  return createHash('sha256').update(value).digest('hex');
}

function archiveManifest(snapshots: Snapshot[], originals: Original[]) {
  const files = new Map<string, number>();
  const manifest = createHash('sha256');
  for (const snapshot of snapshots) {
    const parsed = kayasHistorySchema.safeParse(snapshot.payload);
    if (
      !parsed.success ||
      !isDeepStrictEqual(snapshot.payload, parsed.data) ||
      hash(JSON.stringify(parsed.data)) !== snapshot.id
    ) {
      throw new TransferRefused('L’empreinte du jeu de données historique est invalide.');
    }
    manifest.update(JSON.stringify([snapshot.id, snapshot.importedAt]));
  }
  for (const file of originals) {
    const previousSize = files.get(file.digest);
    if (
      !digestPattern.test(file.digest) ||
      !mediaTypes.has(file.mediaType) ||
      file.size <= 0 ||
      file.path.split('/').some((part) => !part || part === '.' || part === '..') ||
      (previousSize !== undefined && previousSize !== file.size)
    ) {
      throw new TransferRefused('Les références des originaux KAYAS sont incohérentes.');
    }
    files.set(file.digest, file.size);
    manifest.update(JSON.stringify(file));
  }
  return { files, manifest: manifest.digest('hex') };
}

function verifyBlob(keys: Keyring, sealed: Buffer | undefined, digest: string, size: number): Buffer {
  if (!sealed) throw new TransferRefused('Un document original manque dans l’archive.');
  const bytes = keys.decryptBytes(sealed, Buffer.from(`history.original:${digest}`, 'utf8'));
  if (bytes.length !== size || hash(bytes) !== digest) {
    throw new TransferRefused('L’empreinte d’un original est invalide.');
  }
  return bytes;
}

async function loadBlob({ db }: ArchiveConnection, digest: string): Promise<Buffer | undefined> {
  const { rows } = await db.query<{ sealed: Buffer }>(
    'SELECT sealed FROM history.original_blob WHERE sha256 = $1',
    [digest],
  );
  return rows[0]?.sealed;
}

async function storeSnapshot(db: pg.Client, snapshot: Snapshot) {
  const payload = JSON.stringify(snapshot.payload);
  const { rowCount } = await db.query(
    `INSERT INTO history.source_archive (id, source_hash, payload, imported_at)
     VALUES ($1, $1, $2::jsonb, $3::timestamptz) ON CONFLICT (id) DO NOTHING`,
    [snapshot.id, payload, snapshot.importedAt],
  );
  if (rowCount === 1) return true;
  const same = await db.query(
    `SELECT 1 FROM history.source_archive WHERE id = $1 AND payload = $2::jsonb AND imported_at = $3::timestamptz`,
    [snapshot.id, payload, snapshot.importedAt],
  );
  if (same.rowCount !== 1) throw new TransferRefused('Un jeu de données hébergé diffère de sa source.');
  return false;
}

async function storeOriginal(db: pg.Client, file: Original) {
  const values = [file.id, file.path, file.filename, file.mediaType, file.size, file.digest, file.importedAt];
  const { rowCount } = await db.query(
    `INSERT INTO history.original_file (id, relative_path, filename, media_type, byte_size, sha256, imported_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7::timestamptz) ON CONFLICT (id) DO NOTHING`,
    values,
  );
  if (rowCount === 1) return true;
  const same = await db.query(
    `SELECT 1 FROM history.original_file WHERE id = $1 AND relative_path = $2 AND filename = $3
       AND media_type = $4 AND byte_size = $5 AND sha256 = $6 AND imported_at = $7::timestamptz`,
    values,
  );
  if (same.rowCount !== 1) throw new TransferRefused('Un original hébergé diffère de sa source.');
  return false;
}

/** Caller owns the source read snapshot and destination write transaction. */
export async function transferArchive(source: ArchiveConnection, target?: ArchiveConnection) {
  const { rows: snapshots } = await source.db.query<Snapshot>(
    `SELECT id, payload, imported_at::text AS "importedAt" FROM history.source_archive ORDER BY id`,
  );
  if (!snapshots.length) throw new TransferRefused('Aucun jeu de données historique à transférer.');
  const { rows: originals } = await source.db.query<Original>(
    `SELECT id, relative_path AS path, filename, media_type AS "mediaType", byte_size AS size,
            sha256 AS digest, imported_at::text AS "importedAt"
       FROM history.original_file ORDER BY id`,
  );
  const { files, manifest } = archiveManifest(snapshots, originals);
  const counted = await source.db.query<{ count: number }>(
    'SELECT count(*)::integer FROM history.original_blob',
  );
  if (counted.rows[0]?.count !== files.size)
    throw new TransferRefused('Le registre des originaux est incomplet.');

  const added = { snapshots: 0, originals: 0, blobs: 0 };
  for (const [digest, size] of files) {
    const bytes = verifyBlob(source.keys, await loadBlob(source, digest), digest, size);
    if (!target) continue;
    const existing = await loadBlob(target, digest);
    if (existing) {
      verifyBlob(target.keys, existing, digest, size);
      continue;
    }
    const sealed = target.keys.encryptBytes(bytes, Buffer.from(`history.original:${digest}`, 'utf8'));
    await target.db.query('INSERT INTO history.original_blob (sha256, sealed) VALUES ($1, $2)', [
      digest,
      sealed,
    ]);
    added.blobs += 1;
  }
  if (target) {
    for (const snapshot of snapshots) {
      if (await storeSnapshot(target.db, snapshot)) added.snapshots += 1;
    }
    for (const original of originals) {
      if (await storeOriginal(target.db, original)) added.originals += 1;
    }
    const { rows } = await target.db.query<{ snapshots: number; originals: number; blobs: number }>(`
      SELECT (SELECT count(*)::integer FROM history.source_archive) AS snapshots,
             (SELECT count(*)::integer FROM history.original_file) AS originals,
             (SELECT count(*)::integer FROM history.original_blob) AS blobs
    `);
    if (
      rows[0]?.snapshots !== snapshots.length ||
      rows[0]?.originals !== originals.length ||
      rows[0]?.blobs !== files.size
    ) {
      throw new TransferRefused('La base hébergée contient déjà d’autres archives.');
    }
  }
  return {
    manifest,
    snapshots: snapshots.length,
    originals: originals.length,
    blobs: files.size,
    uniqueBytes: [...files.values()].reduce((total, size) => total + size, 0),
    added,
  };
}

/** Copies an open source snapshot using an idle maintenance connection. */
export async function copyArchive(source: ArchiveConnection, target: ArchiveConnection) {
  await target.db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
  try {
    // Same lock as the migration runner, held until the full import and its audit entry commit.
    await target.db.query('SELECT pg_advisory_xact_lock(714121, 32401)');
    const { rows: identity } = await target.db.query<{ user: string; training: boolean }>(
      'SELECT current_user AS "user", public.training_seeded() AS training',
    );
    if (identity[0]?.user !== 'belgobeton_migrator' || identity[0].training !== false) {
      throw new TransferRefused('La base hébergée n’a pas le profil de maintenance attendu.');
    }
    const { rows: owners } = await target.db.query<{ id: string }>(
      `SELECT id FROM public."user" WHERE role = 'owner' AND status = 'active' FOR SHARE`,
    );
    if (owners.length !== 1)
      throw new TransferRefused('Un propriétaire actif est requis sur la base hébergée.');
    const summary = await transferArchive(source, target);
    if (summary.added.snapshots || summary.added.originals || summary.added.blobs) {
      await target.db.query(
        `SELECT set_config('app.user_id', $1, true), set_config('app.role', 'owner', true),
                set_config('app.request_id', 'kayas-archive-transfer', true)`,
        [owners[0]!.id],
      );
      await target.db.query(
        `SELECT audit.record('import', 'history.source_archive', $1, NULL, $2::jsonb,
                             'Transfert de l’archive KAYAS')`,
        [summary.manifest, JSON.stringify(summary)],
      );
    }
    await target.db.query('COMMIT');
    return summary;
  } catch (error) {
    await target.db.query('ROLLBACK').catch(() => undefined);
    throw error;
  }
}

async function main(args: string[]) {
  const [mode, pilotPath, administrationPath, ref] = args;
  if (
    !pilotPath ||
    !administrationPath ||
    (!(mode === '--check' && args.length === 3) && !(mode === '--copy' && args.length === 4 && ref))
  ) {
    throw new TransferRefused(
      'Indiquez les configurations source et, avec --copy, la référence du projet Supabase.',
    );
  }
  const source = getSource(pilotPath, administrationPath);
  const target = ref ? getTarget(ref) : undefined;
  await source.db.connect();
  try {
    await source.db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const { rows } = await source.db.query<{ db: string; training: boolean }>(
      'SELECT current_database() AS db, public.training_seeded() AS training',
    );
    if (rows[0]?.db !== 'kayas_octobre' || rows[0].training !== false) {
      throw new TransferRefused('La base source n’est pas la base locale KAYAS.');
    }
    if (!target) {
      console.log(JSON.stringify(await transferArchive(source)));
      return;
    }
    await target.db.connect();
    try {
      console.log(JSON.stringify(await copyArchive(source, target)));
    } finally {
      await target.db.end();
    }
  } finally {
    await source.db.end();
  }
}

if (import.meta.main) {
  handleHelp(import.meta.url);
  await main(process.argv.slice(2)).catch((error: unknown) => {
    const code = (error as { code?: string } | undefined)?.code;
    const detail = code && /^[A-Z0-9_]{5,24}$/.test(code) ? ` (${code})` : '';
    console.error(error instanceof TransferRefused ? error.message : `Transfert KAYAS impossible${detail}.`);
    process.exitCode = 1;
  });
}
