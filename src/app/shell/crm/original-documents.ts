import 'server-only';

import { createHash } from 'node:crypto';
import type pg from 'pg';
import { z } from 'zod';
import { parseKeyring } from '@/lib/crypto/keyring';
import { getPool } from '@/lib/db/pools';
import { readPublicArchive } from '@/lib/db/public-archive';
import { getEnv } from '@/lib/server-env';
import { inRequest, type SessionUser } from '@/modules/platform-security';
import { canReadOriginalDocuments } from './archive-access';

export interface OriginalDocument {
  id: string;
  relativePath: string;
  filename: string;
  mediaType: string;
  byteSize: number;
}

const columns = `f.id, f.relative_path AS "relativePath", f.filename, f.media_type AS "mediaType",
                 f.byte_size AS "byteSize"`;

export function originalDocumentHref(locale: string, id: string): string {
  return `/${locale}/documents/originals/${id}`;
}

async function readArchive<T>(user: SessionUser, read: (tx: pg.PoolClient) => Promise<T>): Promise<T | null> {
  if (user.publicEditor) return readPublicArchive(read);
  if (!canReadOriginalDocuments(user)) return null;
  return inRequest(getPool('app'), user, async (tx) => {
    const { rows } = await tx.query<{ archive: string | null }>(
      "SELECT to_regclass('history.original_file') AS archive",
    );
    return rows[0]?.archive ? read(tx) : null;
  });
}

export function listOriginalDocuments(user: SessionUser): Promise<OriginalDocument[] | null> {
  return readArchive(user, async (tx) => {
    const { rows } = await tx.query<OriginalDocument>(
      `SELECT ${columns} FROM history.original_file f ORDER BY f.relative_path`,
    );
    return rows;
  });
}

type ArchiveReader = <T>(read: (tx: pg.PoolClient) => Promise<T>) => Promise<T | null>;

export function findOriginalDocuments(
  user: SessionUser,
  paths: readonly string[],
): Promise<OriginalDocument[]> {
  return findArchiveDocuments((read) => readArchive(user, read), paths);
}

export function findPublicOriginalDocuments(paths: readonly string[]): Promise<OriginalDocument[]> {
  return findArchiveDocuments(readPublicArchive, paths);
}

async function findArchiveDocuments(
  read: ArchiveReader,
  paths: readonly string[],
): Promise<OriginalDocument[]> {
  const normalized = [...new Set(paths.map((path) => path.normalize('NFC')))];
  if (normalized.length === 0) return [];

  return (
    (await read(async (tx) => {
      const { rows } = await tx.query<OriginalDocument>(
        `SELECT ${columns} FROM history.original_file f WHERE f.relative_path = ANY($1::text[])
         ORDER BY f.relative_path`,
        [normalized],
      );
      return rows;
    })) ?? []
  );
}

export function openOriginalDocument(
  user: SessionUser,
  id: string,
): Promise<(OriginalDocument & { bytes: Buffer }) | null> {
  return openArchiveDocument((read) => readArchive(user, read), id);
}

export function openPublicOriginalDocument(
  id: string,
): Promise<(OriginalDocument & { bytes: Buffer }) | null> {
  return openArchiveDocument(readPublicArchive, id);
}

async function openArchiveDocument(
  read: ArchiveReader,
  id: string,
): Promise<(OriginalDocument & { bytes: Buffer }) | null> {
  if (!z.uuid().safeParse(id).success) return null;

  const record = await read(async (tx) => {
    const { rows } = await tx.query<OriginalDocument & { sha256: string; sealed: Buffer }>(
      `SELECT ${columns}, f.sha256, b.sealed
       FROM history.original_file f JOIN history.original_blob b ON b.sha256 = f.sha256
       WHERE f.id = $1`,
      [id],
    );
    return rows[0];
  });
  if (!record) return null;

  const { sealed, sha256, ...metadata } = record;
  let bytes: Buffer;
  try {
    bytes = parseKeyring(getEnv().FIELD_ENCRYPTION_KEYS).decryptBytes(
      sealed,
      Buffer.from(`history.original:${sha256}`, 'utf8'),
    );
  } catch {
    return null;
  }

  if (bytes.length !== metadata.byteSize || createHash('sha256').update(bytes).digest('hex') !== sha256) {
    return null;
  }
  return { ...metadata, bytes };
}
