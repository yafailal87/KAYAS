// Server-side maintenance only. Move encrypted objects between Supabase and the local file-store layout.
// Usage: hosted-files.ts verify | hosted-files.ts <export|import> <file-store directory>
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { parseKeyring } from '@/lib/crypto/keyring';
import { createDiskStore, fileAad } from '@/lib/files/store';
import { createSupabaseStore, readSupabaseBucketConfig, supabaseBucket } from '@/lib/files/supabase-store';
import { handleHelp } from './cli-help';

handleHelp(import.meta.url);

const [command, directory] = process.argv.slice(2);
if (command !== 'verify' && ((command !== 'export' && command !== 'import') || !directory)) {
  console.error('Usage: hosted-files.ts verify | hosted-files.ts <export|import> <file-store directory>');
  process.exit(1);
}

const bucket = supabaseBucket(readSupabaseBucketConfig(process.env));
await bucket.verifyPrivate();
if (command === 'verify') {
  console.log('Supabase file bucket is private and its settings allow encrypted files.');
  process.exit(0);
}

const keySpec = process.env.FIELD_ENCRYPTION_KEYS;
if (!keySpec) throw new Error('FIELD_ENCRYPTION_KEYS is required to verify sealed objects');
const keys = parseKeyring(keySpec);
const cloud = createSupabaseStore(bucket, keys);
const root = resolve(directory!);
const disk = createDiskStore(root, keys);
const filename = (id: string) => join(root, id.slice(0, 2), `${id}.bin`);

if (command === 'export') {
  await mkdir(root, { recursive: true, mode: 0o700 });
  const ids = await cloud.ids();
  for (const id of ids) {
    const sealed = await cloud.getSealed(id);
    keys.decryptBytes(sealed, fileAad(id));
    const name = filename(id);
    await mkdir(dirname(name), { recursive: true, mode: 0o700 });
    try {
      await writeFile(name, sealed, { flag: 'wx', mode: 0o600 });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || !(await readFile(name)).equals(sealed))
        throw error;
    }
  }
  console.log(`Encrypted files exported: ${ids.length}`);
} else {
  if (!(await stat(root)).isDirectory()) throw new Error('The local file store directory is required');
  const existing = new Set(await cloud.ids());
  const ids = await disk.ids();
  for (const id of ids) {
    const sealed = await readFile(filename(id));
    keys.decryptBytes(sealed, fileAad(id));
    if (existing.has(id)) {
      if (!(await cloud.getSealed(id)).equals(sealed)) throw new Error(`Encrypted file conflicts: ${id}`);
    } else {
      await cloud.putSealed(id, sealed, false);
    }
  }
  console.log(`Encrypted files imported or verified: ${ids.length}`);
}
