import { type Keyring, parseKeyring } from '@/lib/crypto/keyring';
import { getEnv } from '@/lib/server-env';

/** Seals the personal fields of master data (phones, addresses) with FIELD_ENCRYPTION_KEYS. null stays null. */
export interface FieldCipher {
  seal(plain: string | null): string | null;
  open(sealed: string | null): string | null;
}

/** Preserve both omitted values and the existing ciphertext for no-op edits. An explicit blank clears it. */
export function updateSealedField(cipher: FieldCipher, previous: string | null, value: string | undefined) {
  if (value === undefined || (value || null) === cipher.open(previous)) return previous;
  return cipher.seal(value || null);
}

export function fieldCipherFrom(keyring: Keyring): FieldCipher {
  return {
    seal: (plain) => (plain === null ? null : keyring.encrypt(plain)),
    open: (sealed) => (sealed === null ? null : keyring.decrypt(sealed)),
  };
}

let cached: FieldCipher | undefined;

/** The cipher of the running app; services take it as an optional argument so tests can supply their own. */
export function defaultFieldCipher(): FieldCipher {
  cached ??= fieldCipherFrom(parseKeyring(getEnv().FIELD_ENCRYPTION_KEYS));
  return cached;
}
