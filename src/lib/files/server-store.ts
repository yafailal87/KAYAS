import { parseKeyring } from '@/lib/crypto/keyring';
import { getEnv } from '@/lib/server-env';
import { createDiskStore, type FileStore } from './store';
import { createSupabaseStore, supabaseBucket } from './supabase-store';

let cached: FileStore | undefined;

/** Hosted files go into the private bucket. Local files use the existing encrypted directory. */
export function defaultFileStore(): FileStore {
  if (cached) return cached;
  const env = getEnv();
  const keyring = parseKeyring(env.FIELD_ENCRYPTION_KEYS);
  const bucket = defaultSupabaseBucket();
  cached = bucket ? createSupabaseStore(bucket, keyring) : createDiskStore(env.FILE_STORE_DIR, keyring);
  return cached;
}

export function defaultSupabaseBucket() {
  const { SUPABASE_URL, SUPABASE_SECRET_KEY, SUPABASE_FILE_BUCKET } = getEnv();
  return SUPABASE_URL && SUPABASE_SECRET_KEY && SUPABASE_FILE_BUCKET
    ? supabaseBucket({ url: SUPABASE_URL, secret: SUPABASE_SECRET_KEY, bucket: SUPABASE_FILE_BUCKET })
    : null;
}
