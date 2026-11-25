// Restores a backup set into a scratch database and directory and checks it (AC-SEC-12, C2). Run on the OFFICE machine.
//   corepack pnpm backup:restore-test [backups/<stamp>.audit-anchor.json] [--record] [--allow-unsigned]   (default: the latest set)
//   corepack pnpm backup:restore-test --hosted [manifest]  (.env.hosted.restore, signed receipt and local BACKUP_RESTORE_ADMIN_URL)
// Needs: BACKUP_AGE_IDENTITY_FILE (age private key), BACKUP_SIGNING_PUBLIC_KEY_FILE (checks the office signature of the set),
// FIELD_ENCRYPTION_KEYS (from the key escrow: opens the stored documents) and a local superuser login for the scratch database.
// Writes <stamp>.restore-report.json (+ .sig when BACKUP_SIGNING_KEY_FILE is set): copy both to the server and run
// `checklist:record-restore` there; the office machine has no route to the production database. --record writes the evidence
// straight into the database of this environment instead (development). --allow-unsigned skips the signature (development only).
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import { loadMaintenanceEnv } from '@/lib/env';
import { realClock } from '@/modules/clock';
import { recordRestoreTest } from '@/modules/platform-security/service/checklist';
import { MANIFEST_SUFFIX, readManifest, restoreCheck, signText } from './backup-lib';
import { superuserUrl } from './db-bootstrap';
import { handleHelp } from './cli-help';

handleHelp(import.meta.url);

const args = process.argv.slice(2);
const hosted = args.includes('--hosted');
for (const file of hosted ? ['.env.hosted.restore'] : ['.env.local', '.env.ops']) {
  if (existsSync(file)) process.loadEnvFile(file);
}
const identityFile = process.env.BACKUP_AGE_IDENTITY_FILE;
if (!identityFile || !existsSync(identityFile)) {
  console.error('Set BACKUP_AGE_IDENTITY_FILE to the path of the age private key (kept off the app host).');
  process.exit(1);
}
const allowUnsigned = args.includes('--allow-unsigned');
const publicKeyFile = process.env.BACKUP_SIGNING_PUBLIC_KEY_FILE;

const manifestFile =
  args.find((a) => !a.startsWith('--')) ??
  join(
    'backups',
    readdirSync('backups')
      .filter((f) => f.endsWith(MANIFEST_SUFFIX))
      .sort()
      .at(-1) ?? '',
  );
if (!existsSync(manifestFile)) {
  console.error(`Backup manifest not found: ${manifestFile}`);
  process.exit(1);
}
if (readManifest(manifestFile).databaseFormat === 'pg-custom' && !hosted)
  throw new Error('Restore this set with --hosted and a separate local BACKUP_RESTORE_ADMIN_URL.');
if (hosted && (allowUnsigned || args.includes('--record')))
  throw new Error('Hosted restores require a signed receipt and a separate checklist recording step.');
const env = hosted ? null : loadMaintenanceEnv(process.env);
const adminUrl = env ? superuserUrl(env, 'postgres') : process.env.BACKUP_RESTORE_ADMIN_URL;
if (!adminUrl) throw new Error('Set BACKUP_RESTORE_ADMIN_URL to the local scratch PostgreSQL admin URL.');
if (hosted && readManifest(manifestFile).databaseFormat !== 'pg-custom')
  throw new Error('This set is a standalone backup. Restore it without --hosted.');

const report = await restoreCheck({
  manifestFile,
  identityFile,
  ...(publicKeyFile ? { publicKeyFile } : {}),
  allowUnsigned,
  ...(process.env.FIELD_ENCRYPTION_KEYS ? { fieldKeys: process.env.FIELD_ENCRYPTION_KEYS } : {}),
  adminUrl,
});
for (const check of report.checks)
  console.log(`${check.ok ? 'OK  ' : 'FAIL'} ${check.name}${check.detail ? ` (${check.detail})` : ''}`);
console.log(report.ok ? `Restore test passed: ${manifestFile}` : `Restore test FAILED: ${manifestFile}`);

// The evidence for the security checklist (restore test < 35 days): a report the office signs, recorded on the server.
const base = manifestFile.slice(0, -MANIFEST_SUFFIX.length);
const body = `${JSON.stringify({ schema: 1, set: base.split('/').pop(), ok: report.ok, at: realClock.now().toISOString(), failed: report.checks.find((c) => !c.ok)?.name ?? null }, null, 2)}\n`;
writeFileSync(`${base}.restore-report.json`, body, { mode: 0o600 });
if (process.env.BACKUP_SIGNING_KEY_FILE && existsSync(process.env.BACKUP_SIGNING_KEY_FILE)) {
  writeFileSync(`${base}.restore-report.sig`, signText(body, process.env.BACKUP_SIGNING_KEY_FILE), {
    mode: 0o600,
  });
  console.log(
    `Signed report: ${base}.restore-report.json (+ .sig) — copy both to the server and run checklist:record-restore.`,
  );
} else {
  console.log('No BACKUP_SIGNING_KEY_FILE: the report is unsigned and the server will not accept it.');
}
if (env && args.includes('--record')) {
  const systemPool = new pg.Pool({ connectionString: env.DATABASE_URL_SYSTEM, max: 1 });
  try {
    const failed = report.checks.find((c) => !c.ok);
    await recordRestoreTest(systemPool, { ok: report.ok, detail: failed ? failed.name : manifestFile });
  } finally {
    await systemPool.end();
  }
}
if (!report.ok) process.exitCode = 1;
