import type { Keyring } from '@/lib/crypto/keyring';
import { DRIVER_ATTACHMENT_MAX_BYTES } from './attachment-upload';
import { fileAad, STORED_FILE_ID, type FileStore } from './store';

export interface SupabaseBucketConfig {
  url: string;
  secret: string;
  bucket: string;
}

export function readSupabaseBucketConfig(source: Record<string, string | undefined>): SupabaseBucketConfig {
  const { SUPABASE_URL, SUPABASE_SECRET_KEY, SUPABASE_FILE_BUCKET } = source;
  if (!SUPABASE_URL || !SUPABASE_SECRET_KEY || !SUPABASE_FILE_BUCKET)
    throw new Error('Configure SUPABASE_URL, SUPABASE_SECRET_KEY and SUPABASE_FILE_BUCKET');
  const url = new URL(SUPABASE_URL);
  if (url.protocol !== 'https:' || url.href !== `${url.origin}/`)
    throw new Error('SUPABASE_URL must be an HTTPS origin');
  return { url: url.origin, secret: SUPABASE_SECRET_KEY, bucket: SUPABASE_FILE_BUCKET };
}

type BucketEntry = { name: string; id: string | null };

export class PrivateStorageError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`Private file store returned HTTP ${status}`);
    this.status = status;
  }
}

/** All calls go from the server to the private bucket. Its credential never accompanies a download to a user. */
export function supabaseBucket(config: SupabaseBucketConfig, request = fetch) {
  const root = new URL('/storage/v1/object/', config.url);
  const bucket = encodeURIComponent(config.bucket);
  const auth: Record<string, string> = { apikey: config.secret };
  // Opaque secret keys are translated by the Supabase gateway. Older service role keys are JWTs.
  if (!config.secret.startsWith('sb_secret_')) auth.authorization = `Bearer ${config.secret}`;
  const path = (key: string) => key.split('/').map(encodeURIComponent).join('/');
  const call = async (relative: string, info?: RequestInit) => {
    const response = await request(new URL(relative, root), {
      ...info,
      headers: { ...auth, ...info?.headers },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new PrivateStorageError(response.status);
    }
    return response;
  };
  return {
    async verifyPrivate() {
      const response = await call(`../bucket/${bucket}`);
      const settings = (await response.json()) as {
        public?: boolean;
        file_size_limit?: number | string | null;
        allowed_mime_types?: string[] | null;
      };
      if (settings.public !== false) throw new Error('The Supabase file bucket must be private');
      // BBF1's largest possible header is 49 bytes. Null means the bucket inherits the project's global limit.
      if (
        settings.file_size_limit != null &&
        !(Number(settings.file_size_limit) >= DRIVER_ATTACHMENT_MAX_BYTES + 49)
      )
        throw new Error('The Supabase file bucket size limit is too low');
      if (
        settings.allowed_mime_types &&
        !settings.allowed_mime_types.some((type) =>
          ['application/octet-stream', 'application/*', '*/*'].includes(type),
        )
      )
        throw new Error('The Supabase file bucket must accept application/octet-stream');
    },
    async put(key: string, sealed: Uint8Array, overwrite = true) {
      const uploaded = await call(`${bucket}/${path(key)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/octet-stream', 'x-upsert': String(overwrite) },
        body: new Uint8Array(sealed),
      });
      await uploaded.body?.cancel();
    },
    async get(key: string) {
      const downloaded = await call(`authenticated/${bucket}/${path(key)}`);
      return Buffer.from(await downloaded.arrayBuffer());
    },
    async list(prefix: string) {
      const entries: BucketEntry[] = [];
      const limit = 100;
      for (let offset = 0; ; offset += limit) {
        const response = await call(`list/${bucket}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ prefix, limit, offset, sortBy: { column: 'name', order: 'asc' } }),
        });
        const page = (await response.json()) as BucketEntry[];
        entries.push(...page);
        if (page.length < limit) return entries;
      }
    },
    async remove(keys: string[]) {
      const response = await call(bucket, {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ prefixes: keys }),
      });
      return (await response.json()) as BucketEntry[];
    },
  };
}

export type SupabaseBucket = ReturnType<typeof supabaseBucket>;

function objectKey(id: string): string {
  if (!STORED_FILE_ID.test(id)) throw new Error('Invalid file id');
  return `files/${id}.bin`;
}

/** Same binary format and authenticated document identifier as the local file store. */
export function createSupabaseStore(
  bucket: SupabaseBucket,
  keyring: Keyring,
): FileStore & {
  getSealed(id: string): Promise<Buffer>;
  putSealed(id: string, sealed: Uint8Array, overwrite?: boolean): Promise<void>;
} {
  const getSealed = (id: string) => bucket.get(objectKey(id));
  const putSealed = (id: string, sealed: Uint8Array, overwrite?: boolean) =>
    bucket.put(objectKey(id), sealed, overwrite);

  return {
    getSealed,
    putSealed,
    async put(id, bytes) {
      await putSealed(id, keyring.encryptBytes(bytes, fileAad(id)));
    },
    async get(id) {
      return keyring.decryptBytes(await getSealed(id), fileAad(id));
    },
    async ids() {
      const entries = await bucket.list('files');
      return entries.flatMap(({ id, name }) => {
        const fileId = name.slice(0, -4);
        return id && name.endsWith('.bin') && STORED_FILE_ID.test(fileId) ? [fileId] : [];
      });
    },
    async onRetiredKey(id) {
      return keyring.needsRotationBytes(await getSealed(id));
    },
    async rotate(id) {
      const sealed = await getSealed(id);
      if (!keyring.needsRotationBytes(sealed)) return false;
      const aad = fileAad(id);
      await putSealed(id, keyring.encryptBytes(keyring.decryptBytes(sealed, aad), aad));
      return true;
    },
  };
}
