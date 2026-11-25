// Encrypted backups and restore tests (SPEC-platform-security §7, AC-SEC-12; C2 / CODEX-REVIEW-R9 items 1, 8, 9).
// Ops tooling, not app runtime: used by scripts/backup.ts, scripts/restore-test.ts and scripts/backup-verify.ts.
//
// One backup is ONE SET under one timestamp:
//   <stamp>.sql.age            the standalone database (pg_dump plain format, sealed with the age public key)
//   <stamp>.dump.age           the hosted CRM schemas (pg_dump custom format, sealed with the age public key)
//   <stamp>.files.tar.age      the stored documents (BL scans, supplier invoice photos), sealed the same way
//   <stamp>.audit-anchor.json  the manifest: both artifacts with sha256 and size, the file count, the audit anchor.
//                              Written LAST and atomically, so a set without a manifest is incomplete and is never pulled.
// The server cannot sign for the office: the office machine that pulls the set verifies it and signs a RECEIPT (ed25519, key held
// off the server). Every restore checks that signature, so a set rewritten on a compromised server after the pull is detected.
// The age key alone does not open the documents or the encrypted fields: restore also needs FIELD_ENCRYPTION_KEYS from the escrow.
import { spawn, spawnSync } from 'node:child_process';
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomUUID,
  sign as edSign,
  verify as edVerify,
} from 'node:crypto';
import {
  chmodSync,
  copyFileSync,
  createReadStream,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import pg from 'pg';
import { parseKeyring } from '../src/lib/crypto/keyring';
import { databaseConnectionOptions } from '../src/lib/db/connection-options';
import { createDiskStore, STORED_FILE_ID } from '../src/lib/files/store';
import { realClock } from '../src/modules/clock';
import { verifyAuditChain } from '../src/modules/platform-security/service/audit-chain';
import { MIGRATIONS_FOLDER } from './db-migrate';
import { RESTORE_TEST_DATABASE } from './db-bootstrap';

export interface BackupArtifact {
  file: string;
  sha256: string;
  bytes: number;
}

/** The manifest (file name kept: `.audit-anchor.json`). */
export interface AuditAnchor {
  schema: 2;
  createdAt: string;
  database: string;
  /** Absent in standalone backups. Hosted archives keep ownership and grants for recovery. */
  databaseFormat?: 'pg-custom';
  artifacts: { database: BackupArtifact; files: BackupArtifact };
  /** Stored documents in the archive. */
  fileCount: number;
  /** Latest audit event when the backup started (null when the log is empty). */
  lastEventId: string | null;
  lastHash: string | null;
  counts: { audit_event: number };
}

export interface RestoreReport {
  ok: boolean;
  checks: { name: string; ok: boolean; detail?: string }[];
}

export const MANIFEST_SUFFIX = '.audit-anchor.json';
export const RECEIPT_SUFFIX = '.pull-receipt.json';
export const RECEIPT_SIG_SUFFIX = '.pull-receipt.sig';
const HOSTED_SCHEMAS = ['public', 'ctx', 'audit', 'finance', 'history', 'drizzle'] as const;

const STORED_FILES_QUERY = `select id::text, sha256, size_bytes from public.delivery_file
  union all select id::text, sha256, size_bytes from public.supplier_invoice_file
  union all select id::text, sha256, size_bytes from public.receipt_arrival_file
  union all select id::text, sha256, size_bytes from public.driver_bl_photo`;

type StoredFile = { id: string; sha256: string; size_bytes: number };

function hostedBackupUrl(value: string): URL {
  const url = new URL(value);
  const user = decodeURIComponent(url.username);
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !/^belgobeton_backup(?:\.[a-z0-9]+)?$/.test(user) ||
    !url.password ||
    !url.hostname ||
    !/^\/[^/]+$/.test(url.pathname)
  ) {
    throw new Error('Hosted backups require a dedicated belgobeton_backup PostgreSQL login.');
  }
  if (url.port === '6543') throw new Error('Use a direct or session URL for the hosted backup.');
  url.search = '';
  return url;
}

/**
 * Connection settings for a libpq tool: the password goes through PGPASSWORD, never the command line. GSS encryption
 * is turned off: we never use Kerberos, and libpq's default attempt to negotiate it can hang on macOS.
 */
function libpq(url: string): { args: string[]; env: NodeJS.ProcessEnv } {
  const u = new URL(url);
  const password = decodeURIComponent(u.password);
  u.password = '';
  return {
    args: ['--dbname', u.toString()],
    env: { ...process.env, PGPASSWORD: password, PGGSSENCMODE: 'disable' },
  };
}

function requireTool(bin: string, hint: string): void {
  const probe = spawnSync(bin, ['--version'], { encoding: 'utf8' });
  if (probe.error || probe.status !== 0) throw new Error(`${bin} is not available: ${hint}`);
}

function run(child: ReturnType<typeof spawn>, name: string): Promise<void> {
  let stderr = '';
  child.stderr?.on('data', (d) => (stderr += d));
  return new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(`${name} failed (${code}): ${stderr.trim()}`)),
    );
  });
}

/** Streams the file: a backup can be larger than the memory of the host. */
export async function sha256File(file: string): Promise<{ sha256: string; bytes: number }> {
  const hash = createHash('sha256');
  let bytes = 0;
  for await (const chunk of createReadStream(file)) {
    hash.update(chunk as Buffer);
    bytes += (chunk as Buffer).length;
  }
  return { sha256: hash.digest('hex'), bytes };
}

const hashOf = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');

/** The stored documents of a directory: `<2 hex>/<uuid>.bin`. The directory must exist: a missing one is an error, never "no files". */
export function countStoreFiles(dir: string): number {
  if (!existsSync(dir) || !statSync(dir).isDirectory())
    throw new Error(`The file store directory does not exist: ${dir}. Set FILE_STORE_DIR to the real store.`);
  let n = 0;
  for (const shard of readdirSync(dir, { withFileTypes: true }))
    if (shard.isDirectory()) n += readdirSync(join(dir, shard.name)).filter((f) => f.endsWith('.bin')).length;
  return n;
}

function countHostedMirrorFiles(dir: string): number {
  let count = 0;
  for (const shard of readdirSync(dir, { withFileTypes: true })) {
    if (!shard.isDirectory() || !/^[0-9a-f]{2}$/.test(shard.name))
      throw new Error('FILE_STORE_DIR must contain only the exported sealed bucket mirror.');
    for (const file of readdirSync(join(dir, shard.name), { withFileTypes: true })) {
      const id = file.name.slice(0, -4);
      if (
        !file.isFile() ||
        !file.name.endsWith('.bin') ||
        !STORED_FILE_ID.test(id) ||
        !id.startsWith(shard.name)
      )
        throw new Error('Unexpected file in the sealed bucket mirror.');
      count++;
    }
  }
  return count;
}

/** Writes `bytes` to `<file>.partial` then renames: a reader never sees a half-written file. */
function writeAtomic(file: string, bytes: string, mode: number): void {
  writeFileSync(`${file}.partial`, bytes, { mode });
  renameSync(`${file}.partial`, file);
}

/** Dump + stored documents, each sealed with age, then the manifest (last). */
export async function createBackup(options: {
  /** belgobeton_backup: read-only, BYPASSRLS, so the dump contains every row. */
  backupUrl: string;
  recipient: string;
  dir: string;
  /** The real file store (a missing directory fails the backup). */
  fileStoreDir: string;
  /** Dump only the KAYAS schemas and check the freshly exported bucket mirror against the dump snapshot. */
  hosted?: boolean;
  ageBin?: string;
}): Promise<{ manifestFile: string; manifest: AuditAnchor; files: string[] }> {
  const age = options.ageBin ?? 'age';
  requireTool(age, 'install age (macOS: brew install age; Debian/Ubuntu: apt install age)');
  requireTool('pg_dump', 'install the PostgreSQL client tools (pg_dump, psql)');
  requireTool('tar', 'tar is required to archive the stored documents');
  const countFiles = options.hosted ? countHostedMirrorFiles : countStoreFiles;
  const fileCountBefore = countFiles(options.fileStoreDir);

  // 0750 with the group of the directory (setgid, see scripts/ops/init-host.sh): the pull account can read, never write.
  mkdirSync(options.dir, { recursive: true, mode: 0o750 });
  const stamp = realClock.now().toISOString().replace(/[:.]/g, '-');
  const dbFile = join(options.dir, `${stamp}.${options.hosted ? 'dump' : 'sql'}.age`);
  const filesFile = join(options.dir, `${stamp}.files.tar.age`);
  const manifestFile = join(options.dir, `${stamp}${MANIFEST_SUFFIX}`);
  const url = options.hosted ? hostedBackupUrl(options.backupUrl) : new URL(options.backupUrl);
  const database = url.pathname.slice(1);
  const client = new pg.Client(databaseConnectionOptions(url.href, Boolean(options.hosted)));
  // pg_dump also reports an error if its transaction cannot import a disconnected session's snapshot.
  client.on('error', () => undefined);
  const partials = [`${dbFile}.partial`, `${filesFile}.partial`, `${manifestFile}.partial`];
  let caDir: string | undefined;
  let closed = false;
  try {
    await client.connect();
    let dumpOptions = ['--format=plain'];
    if (options.hosted) {
      const { rows } = await client.query<{ safe: boolean }>(
        `select current_user = 'belgobeton_backup' and rolbypassrls
                  and not (rolsuper or rolcreaterole or rolcreatedb or rolreplication)
                  and not exists (select 1 from pg_auth_members where member = pg_roles.oid)
                  and current_setting('default_transaction_read_only') = 'on' as safe
             from pg_roles where rolname = current_user`,
      );
      if (!rows[0]?.safe)
        throw new Error('The hosted backup login must be a non-admin read-only BYPASSRLS role.');
      await client.query('begin isolation level repeatable read read only');
      const { rows: snapshot } = await client.query<{ id: string }>('select pg_export_snapshot() as id');
      const expected = await client.query<StoredFile>(STORED_FILES_QUERY);
      const missing = expected.rows.filter(({ id }) => {
        const path = join(options.fileStoreDir, id.slice(0, 2), `${id}.bin`);
        return !lstatSync(path, { throwIfNoEntry: false })?.isFile();
      }).length;
      if (missing)
        throw new Error(
          `Export a fresh hosted file-store mirror. It is missing ${missing} referenced files.`,
        );
      dumpOptions = [
        '--format=custom',
        '--strict-names',
        '--no-large-objects',
        '--no-publications',
        '--no-subscriptions',
        `--snapshot=${snapshot[0]!.id}`,
        ...HOSTED_SCHEMAS.map((schema) => `--schema=${schema}`),
      ];
      let ca = 'system';
      if (process.env.KAYAS_DATABASE_CA) {
        caDir = mkdtempSync(join(tmpdir(), 'kayas-backup-ca-'));
        ca = join(caDir, 'root.crt');
        writeFileSync(ca, process.env.KAYAS_DATABASE_CA.replaceAll('\\n', '\n'), { mode: 0o600 });
      }
      url.searchParams.set('sslmode', 'verify-full');
      url.searchParams.set('sslrootcert', ca);
      url.searchParams.set('connect_timeout', '10');
    }

    // Standalone anchors precede the dump. A hosted anchor and all its referenced objects share the exported snapshot.
    const latest = await client.query<{ id: string; hash: string }>(
      `select id::text, encode(hash, 'hex') as hash from public.audit_event order by id desc limit 1`,
    );
    const counted = await client.query<{ n: number }>(`select count(*)::int as n from public.audit_event`);
    if (!options.hosted) {
      await client.end();
      closed = true;
    }
    const conn = libpq(url.href);
    const dump = spawn('pg_dump', [...conn.args, ...dumpOptions, '--quote-all-identifiers'], {
      env: conn.env,
    });
    const sealDb = spawn(age, ['-r', options.recipient, '-o', `${dbFile}.partial`], {
      stdio: ['pipe', 'ignore', 'pipe'],
    });
    await Promise.all([
      run(dump, 'pg_dump'),
      run(sealDb, 'age (database)'),
      pipeline(dump.stdout, sealDb.stdin),
    ]);
    renameSync(`${dbFile}.partial`, dbFile);
    if (options.hosted) {
      await client.end();
      closed = true;
    }

    const tar = spawn('tar', ['-C', options.fileStoreDir, '-cf', '-', '.'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const sealFiles = spawn(age, ['-r', options.recipient, '-o', `${filesFile}.partial`], {
      stdio: ['pipe', 'ignore', 'pipe'],
    });
    await Promise.all([
      run(tar, 'tar (documents)'),
      run(sealFiles, 'age (documents)'),
      pipeline(tar.stdout!, sealFiles.stdin),
    ]);
    renameSync(`${filesFile}.partial`, filesFile);
    for (const f of [dbFile, filesFile]) chmodSync(f, 0o640);
    const fileCountAfter = countFiles(options.fileStoreDir);
    if (options.hosted && fileCountAfter !== fileCountBefore)
      throw new Error('The hosted file-store mirror changed during backup. Export the mirror again.');
    const manifest: AuditAnchor = {
      schema: 2,
      createdAt: realClock.now().toISOString(),
      database,
      ...(options.hosted ? { databaseFormat: 'pg-custom' as const } : {}),
      artifacts: {
        database: { file: dbFile.split('/').pop()!, ...(await sha256File(dbFile)) },
        files: { file: filesFile.split('/').pop()!, ...(await sha256File(filesFile)) },
      },
      fileCount: Math.max(fileCountBefore, fileCountAfter),
      lastEventId: latest.rows[0]?.id ?? null,
      lastHash: latest.rows[0]?.hash ?? null,
      counts: { audit_event: counted.rows[0]?.n ?? 0 },
    };
    writeAtomic(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`, 0o640);
    return { manifestFile, manifest, files: [dbFile, filesFile, manifestFile] };
  } catch (error) {
    for (const f of [...partials, dbFile, filesFile]) rmSync(f, { force: true });
    throw error;
  } finally {
    if (!closed) await client.end();
    if (caDir) rmSync(caDir, { recursive: true, force: true });
  }
}

export function readManifest(file: string): AuditAnchor {
  const m = JSON.parse(readFileSync(file, 'utf8')) as Partial<AuditAnchor>;
  if (m.schema !== 2 || !m.artifacts?.database || !m.artifacts.files)
    throw new Error(
      'This is an old backup manifest without the stored documents: it cannot be restored as a complete backup.',
    );
  if (m.databaseFormat !== undefined && m.databaseFormat !== 'pg-custom')
    throw new Error('Unsupported database archive format.');
  return m as AuditAnchor;
}

/** Complete and intact (artifacts present, size and sha256 as in the manifest), optionally fresh. */
export async function verifySet(
  manifestFile: string,
  options: { maxAgeMs?: number; now?: Date } = {},
): Promise<{ ok: boolean; problems: string[]; manifest?: AuditAnchor }> {
  const problems: string[] = [];
  let manifest: AuditAnchor;
  try {
    manifest = readManifest(manifestFile);
  } catch (error) {
    return { ok: false, problems: [(error as Error).message] };
  }
  const dir = join(manifestFile, '..');
  for (const [kind, art] of Object.entries(manifest.artifacts)) {
    const file = join(dir, art.file);
    if (!existsSync(file)) {
      problems.push(`${kind} archive missing: ${art.file}`);
      continue;
    }
    const got = await sha256File(file);
    if (got.bytes !== art.bytes || got.sha256 !== art.sha256)
      problems.push(`${kind} archive does not match the manifest`);
    if (got.bytes === 0) problems.push(`${kind} archive is empty`);
  }
  if (options.maxAgeMs !== undefined) {
    const age = (options.now ?? realClock.now()).getTime() - Date.parse(manifest.createdAt);
    if (!(age <= options.maxAgeMs)) problems.push(`set is ${Math.round(age / 3_600_000)} h old (too old)`);
  }
  return { ok: problems.length === 0, problems, manifest };
}

// ---- independent signature (ed25519, key held off the server) --------------------------------------------------------------

export function generateSigningKeys(dir: string): { privateKeyFile: string; publicKeyFile: string } {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const privateKeyFile = join(dir, 'backup-signing.key');
  const publicKeyFile = join(dir, 'backup-signing.pub');
  writeFileSync(privateKeyFile, privateKey.export({ type: 'pkcs8', format: 'pem' }), {
    mode: 0o600,
    flag: 'wx',
  });
  writeFileSync(publicKeyFile, publicKey.export({ type: 'spki', format: 'pem' }), {
    mode: 0o644,
    flag: 'wx',
  });
  return { privateKeyFile, publicKeyFile };
}

export interface PullReceipt {
  schema: 1;
  manifestFile: string;
  manifestSha256: string;
  databaseSha256: string;
  filesSha256: string;
  manifestCreatedAt: string;
  auditEvents: number;
  pulledAt: string;
}

/** Office machine only: records what was pulled and verified, signed with the key that never leaves it. */
export async function signReceipt(
  manifestFile: string,
  privateKeyFile: string,
  now = realClock.now(),
): Promise<PullReceipt> {
  const checked = await verifySet(manifestFile);
  if (!checked.ok || !checked.manifest)
    throw new Error(`Refusing to sign a set that does not verify: ${checked.problems.join('; ')}`);
  const m = checked.manifest;
  const receipt: PullReceipt = {
    schema: 1,
    manifestFile: manifestFile.split('/').pop()!,
    manifestSha256: hashOf(readFileSync(manifestFile)),
    databaseSha256: m.artifacts.database.sha256,
    filesSha256: m.artifacts.files.sha256,
    manifestCreatedAt: m.createdAt,
    auditEvents: m.counts.audit_event,
    pulledAt: now.toISOString(),
  };
  const body = `${JSON.stringify(receipt, null, 2)}\n`;
  const signature = edSign(null, Buffer.from(body), createPrivateKey(readFileSync(privateKeyFile)));
  const base = manifestFile.slice(0, -MANIFEST_SUFFIX.length);
  writeFileSync(`${base}${RECEIPT_SUFFIX}`, body, { mode: 0o600 });
  writeFileSync(`${base}${RECEIPT_SIG_SUFFIX}`, signature.toString('base64'), { mode: 0o600 });
  return receipt;
}

export function readReceipt(
  manifestFile: string,
): { receipt: PullReceipt; body: Buffer; signature: Buffer } | null {
  const base = manifestFile.slice(0, -MANIFEST_SUFFIX.length);
  if (!existsSync(`${base}${RECEIPT_SUFFIX}`) || !existsSync(`${base}${RECEIPT_SIG_SUFFIX}`)) return null;
  const body = readFileSync(`${base}${RECEIPT_SUFFIX}`);
  return {
    receipt: JSON.parse(body.toString('utf8')) as PullReceipt,
    body,
    signature: Buffer.from(readFileSync(`${base}${RECEIPT_SIG_SUFFIX}`, 'utf8').trim(), 'base64'),
  };
}

/** Signature valid for the public key AND the receipt still describes the files on disk. */
export function verifyReceipt(manifestFile: string, publicKeyFile: string): { ok: boolean; detail: string } {
  const found = readReceipt(manifestFile);
  if (!found) return { ok: false, detail: 'no signed pull receipt for this set' };
  const valid = edVerify(null, found.body, createPublicKey(readFileSync(publicKeyFile)), found.signature);
  if (!valid) return { ok: false, detail: 'receipt signature is invalid' };
  const m = readManifest(manifestFile);
  const r = found.receipt;
  const same =
    r.manifestSha256 === hashOf(readFileSync(manifestFile)) &&
    r.databaseSha256 === m.artifacts.database.sha256 &&
    r.filesSha256 === m.artifacts.files.sha256;
  return same
    ? { ok: true, detail: `signed ${r.pulledAt}` }
    : { ok: false, detail: 'the set differs from what the office signed (rewritten after the pull?)' };
}

/** Signs any small JSON document (the restore report) with the office key. */
export function signText(text: string, privateKeyFile: string): string {
  return edSign(null, Buffer.from(text), createPrivateKey(readFileSync(privateKeyFile))).toString('base64');
}
export function verifyText(text: string, signatureB64: string, publicKeyFile: string): boolean {
  return edVerify(
    null,
    Buffer.from(text),
    createPublicKey(readFileSync(publicKeyFile)),
    Buffer.from(signatureB64.trim(), 'base64'),
  );
}

/**
 * Pull step: verifies every staged set, compares it with what the office signed before, copies the good ones into the store,
 * signs a receipt for each new one, prunes. Returns problems instead of throwing so the caller can alert with the full list.
 */
export async function ingestSets(options: {
  staging: string;
  store: string;
  privateKeyFile: string;
  maxAgeMs: number;
  keep: number;
  now?: Date;
}): Promise<{ ok: boolean; problems: string[]; newest: string | null; added: string[] }> {
  const now = options.now ?? realClock.now();
  mkdirSync(options.store, { recursive: true, mode: 0o700 });
  const problems: string[] = [];
  const added: string[] = [];
  const manifests = readdirSync(options.staging)
    .filter((f) => f.endsWith(MANIFEST_SUFFIX))
    .sort();
  let newest: string | null = null;
  let newestCreated = '';
  for (const name of manifests) {
    const staged = join(options.staging, name);
    const base = name.slice(0, -MANIFEST_SUFFIX.length);
    const checked = await verifySet(staged);
    if (!checked.ok || !checked.manifest) {
      problems.push(`${base}: ${checked.problems.join('; ')}`);
      continue;
    }
    const local = join(options.store, name);
    const known = existsSync(local) ? readReceipt(local) : null;
    if (known && known.receipt.manifestSha256 !== hashOf(readFileSync(staged))) {
      problems.push(
        `${base}: the server copy differs from the set the office signed earlier (tampered or rewritten)`,
      );
      continue;
    }
    const m = checked.manifest;
    const have = existsSync(local) ? (await verifySet(local)).ok : false;
    if (!have) {
      for (const f of [m.artifacts.database.file, m.artifacts.files.file, name]) {
        // artifacts first, manifest last, each atomically
        copyAtomic(join(options.staging, f), join(options.store, f));
      }
      await signReceipt(local, options.privateKeyFile, now);
      added.push(base);
    }
    if (m.createdAt > newestCreated) {
      newestCreated = m.createdAt;
      newest = base;
    }
  }
  if (!newest) problems.push('no complete backup set arrived');
  else if (now.getTime() - Date.parse(newestCreated) > options.maxAgeMs)
    problems.push(`the newest set (${newest}) is older than ${Math.round(options.maxAgeMs / 3_600_000)} h`);

  // continuity: the audit log of the newest set may not be shorter than the one the office signed last
  const receipts = readdirSync(options.store)
    .filter((f) => f.endsWith(RECEIPT_SUFFIX))
    .sort();
  const events = receipts.map(
    (f) => (JSON.parse(readFileSync(join(options.store, f), 'utf8')) as PullReceipt).auditEvents,
  );
  for (let i = 1; i < events.length; i++)
    if ((events[i] as number) < (events[i - 1] as number))
      problems.push(`audit log of ${receipts[i]} is shorter than the previous set (rollback or rewrite)`);

  // prune the oldest beyond `keep` sets
  const sets = readdirSync(options.store)
    .filter((f) => f.endsWith(MANIFEST_SUFFIX))
    .sort();
  for (const name of sets.slice(0, Math.max(0, sets.length - options.keep))) {
    const base = name.slice(0, -MANIFEST_SUFFIX.length);
    for (const suffix of [
      '.sql.age',
      '.dump.age',
      '.files.tar.age',
      MANIFEST_SUFFIX,
      RECEIPT_SUFFIX,
      RECEIPT_SIG_SUFFIX,
    ])
      rmSync(join(options.store, `${base}${suffix}`), { force: true });
  }
  return { ok: problems.length === 0, problems, newest, added };
}

function copyAtomic(from: string, to: string): void {
  const temp = `${to}.incoming`;
  copyFileSync(from, temp);
  chmodSync(temp, 0o600);
  renameSync(temp, to);
}

// ---- restore -------------------------------------------------------------------------------------------------------------------

/**
 * Decrypts a set into a scratch database and a scratch directory and checks it: the office's signature, file integrity against the
 * manifest, migrations, row counts, the audit hash chain, the anchored event's hash, and that every stored document opens with the
 * escrowed keys. Drops the scratch database.
 */
export async function restoreCheck(options: {
  manifestFile: string;
  identityFile: string;
  /** Public key of the office signing key. Required unless allowUnsigned (development only). */
  publicKeyFile?: string;
  allowUnsigned?: boolean;
  /** FIELD_ENCRYPTION_KEYS from the escrow, to open the stored documents. */
  fieldKeys?: string;
  /** Superuser URL to the maintenance database (`postgres`). */
  adminUrl: string;
  ageBin?: string;
}): Promise<RestoreReport> {
  const age = options.ageBin ?? 'age';
  requireTool(age, 'install age (macOS: brew install age; Debian/Ubuntu: apt install age)');
  requireTool('tar', 'tar is required to open the stored documents');

  const checks: RestoreReport['checks'] = [];
  const done = () => ({ ok: checks.every((c) => c.ok), checks });

  let manifest: AuditAnchor;
  try {
    manifest = readManifest(options.manifestFile);
  } catch (error) {
    checks.push({ name: 'manifest', ok: false, detail: (error as Error).message });
    return done();
  }

  const hosted = manifest.databaseFormat === 'pg-custom';
  requireTool(hosted ? 'pg_restore' : 'psql', 'install the PostgreSQL client tools');
  if (options.publicKeyFile) {
    const receipt = verifyReceipt(options.manifestFile, options.publicKeyFile);
    checks.push({ name: 'independent signature (pull receipt)', ok: receipt.ok, detail: receipt.detail });
    if (!receipt.ok) return done();
  } else if (options.allowUnsigned && !hosted) {
    checks.push({ name: 'independent signature (pull receipt)', ok: true, detail: 'SKIPPED (development)' });
  } else {
    checks.push({
      name: 'independent signature (pull receipt)',
      ok: false,
      detail: 'set BACKUP_SIGNING_PUBLIC_KEY_FILE: an unsigned set is not accepted',
    });
    return done();
  }

  const verified = await verifySet(options.manifestFile);
  checks.push({
    name: 'both archives match the manifest',
    ok: verified.ok,
    detail: verified.problems.join('; ') || undefined,
  });
  if (!verified.ok) return done();
  const dir = join(options.manifestFile, '..');

  const adminUrl = new URL(options.adminUrl);
  if (hosted) {
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(adminUrl.hostname) || adminUrl.pathname !== '/postgres')
      throw new Error('Restore a hosted set on an isolated PostgreSQL instance on this machine.');
    adminUrl.search = '';
  }
  const admin = new pg.Client({ connectionString: adminUrl.href });
  await admin.connect();
  const scratchName = hosted ? `kayas_restore_${randomUUID().replaceAll('-', '')}` : RESTORE_TEST_DATABASE;
  const scratchDatabase = admin.escapeIdentifier(scratchName);
  const scratchUrl = new URL(adminUrl);
  scratchUrl.pathname = `/${scratchName}`;
  const scratchDir = mkdtempSync(join(tmpdir(), 'kayas-restore-'));
  let created = false;
  try {
    if (!hosted) await admin.query(`drop database if exists ${scratchDatabase} with (force)`);
    await admin.query(
      `create database ${scratchDatabase} owner belgobeton_migrator${hosted ? ' template template0' : ''}`,
    );
    created = true;

    try {
      const conn = libpq(scratchUrl.toString());
      const open = spawn(age, ['-d', '-i', options.identityFile], { stdio: ['pipe', 'pipe', 'pipe'] });
      const loader = hosted ? 'pg_restore' : 'psql';
      // Even template0 contains the public schema. The hosted dump may recreate it, so let
      // pg_restore clear existing objects in this newly allocated scratch database.
      const flags = hosted
        ? ['--clean', '--if-exists', '--no-owner', '--no-privileges', '--exit-on-error']
        : ['-X', '-v', 'ON_ERROR_STOP=1', '--quiet'];
      const load = spawn(loader, [...conn.args, ...flags], {
        env: conn.env,
        stdio: ['pipe', 'ignore', 'pipe'],
      });
      await Promise.all([
        run(open, 'age -d (database)'),
        run(load, loader),
        pipeline(createReadStream(join(dir, manifest.artifacts.database.file)), open.stdin!),
        pipeline(open.stdout!, load.stdin!),
      ]);
      checks.push({ name: 'decrypt and restore the database', ok: true });
    } catch (error) {
      checks.push({ name: 'decrypt and restore the database', ok: false, detail: (error as Error).message });
      return done();
    }

    try {
      const open = spawn(age, ['-d', '-i', options.identityFile], { stdio: ['pipe', 'pipe', 'pipe'] });
      const untar = spawn('tar', ['-xf', '-', '-C', scratchDir], { stdio: ['pipe', 'ignore', 'pipe'] });
      await Promise.all([
        run(open, 'age -d (documents)'),
        run(untar, 'tar -x'),
        pipeline(createReadStream(join(dir, manifest.artifacts.files.file)), open.stdin!),
        pipeline(open.stdout!, untar.stdin!),
      ]);
      const n = countStoreFiles(scratchDir);
      checks.push({
        name: 'stored documents restored',
        ok: n === manifest.fileCount,
        detail: `${n}/${manifest.fileCount}`,
      });
    } catch (error) {
      checks.push({ name: 'stored documents restored', ok: false, detail: (error as Error).message });
      return done();
    }

    const fileHashes = new Map<string, { sha256: string; size_bytes: number }>();
    const keys = options.fieldKeys ? parseKeyring(options.fieldKeys) : null;
    if (!keys) {
      checks.push({
        name: 'stored documents open with the escrowed keys',
        ok: false,
        detail:
          'set FIELD_ENCRYPTION_KEYS from the key escrow: the age key alone does not open the documents',
      });
    } else {
      const store = createDiskStore(scratchDir, keys);
      let opened = 0;
      let bad = 0;
      for (const id of await store.ids()) {
        try {
          const bytes = await store.get(id);
          if (hosted) fileHashes.set(id, { sha256: hashOf(bytes), size_bytes: bytes.length });
          opened += 1;
        } catch {
          bad += 1;
        }
      }
      checks.push({
        name: 'stored documents open with the escrowed keys',
        ok: bad === 0 && (!hosted || opened === manifest.fileCount),
        detail: `${opened} opened, ${bad} failed`,
      });
    }

    const db = new pg.Client({ connectionString: scratchUrl.toString() });
    await db.connect();
    try {
      const journal = JSON.parse(readFileSync(`${MIGRATIONS_FOLDER}/meta/_journal.json`, 'utf8'));
      const {
        rows: [m],
      } = await db.query(`select count(*)::int as n from drizzle.__drizzle_migrations`);
      checks.push({
        name: 'migrations',
        ok: m.n === journal.entries.length,
        detail: `${m.n}/${journal.entries.length}`,
      });

      const {
        rows: [c],
      } = await db.query(`select count(*)::int as n from audit_event`);
      checks.push({
        name: 'audit_event row count',
        ok: c.n >= manifest.counts.audit_event,
        detail: `${c.n} ≥ ${manifest.counts.audit_event}`,
      });

      const chain = await verifyAuditChain(db);
      checks.push({
        name: 'audit chain',
        ok: chain.ok,
        detail: chain.ok ? `${chain.checked} events` : `broken at ${chain.brokenId}`,
      });

      let anchored = manifest.lastEventId === null;
      if (manifest.lastEventId !== null) {
        const { rows } = await db.query(`select encode(hash, 'hex') as hash from audit_event where id = $1`, [
          manifest.lastEventId,
        ]);
        anchored = rows[0]?.hash === manifest.lastHash;
      }
      checks.push({
        name: 'anchored event hash',
        ok: anchored,
        detail: `event ${manifest.lastEventId ?? '(none)'}`,
      });
      if (hosted && keys) {
        const { rows } = await db.query<StoredFile>(STORED_FILES_QUERY);
        const mismatches = rows.filter(({ id, sha256, size_bytes }) => {
          const restored = fileHashes.get(id);
          return restored?.sha256 !== sha256 || restored.size_bytes !== size_bytes;
        }).length;
        checks.push({
          name: 'restored files match database metadata',
          ok: mismatches === 0,
          detail: `${rows.length - mismatches}/${rows.length}`,
        });
        const { rows: originals } = await db.query<{ sha256: string; min: number; max: number }>(
          `select sha256, min(byte_size) as min, max(byte_size) as max
             from history.original_file group by sha256`,
        );
        let opened = 0;
        for (const { sha256, min, max } of originals) {
          const { rows } = await db.query<{ sealed: Buffer }>(
            'select sealed from history.original_blob where sha256 = $1',
            [sha256],
          );
          try {
            const bytes = keys.decryptBytes(
              rows[0]!.sealed,
              Buffer.from(`history.original:${sha256}`, 'utf8'),
            );
            if (bytes.length === min && bytes.length === max && hashOf(bytes) === sha256) opened++;
          } catch {
            // A corrupt or missing original remains outside the verified count.
          }
        }
        checks.push({
          name: 'historical originals open with the escrowed keys',
          ok: opened === originals.length,
          detail: `${opened}/${originals.length}`,
        });
      }
    } finally {
      await db.end();
    }
    return done();
  } finally {
    rmSync(scratchDir, { recursive: true, force: true });
    try {
      if (created) await admin.query(`drop database if exists ${scratchDatabase} with (force)`);
    } finally {
      await admin.end();
    }
  }
}
