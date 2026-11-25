import { createHash } from 'node:crypto';
import { mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type pg from 'pg';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseKeyring } from '../src/lib/crypto/keyring';
import { transferArchive } from './transfer-kayas-archive';

const payload = {
  clients: [],
  unmatched: [],
  unassignedDeliveries: [],
  unassignedSites: [],
  stats: {
    from: '2025-10-01',
    to: '2025-10-31',
    clients: 0,
    sites: 0,
    deliveries: 0,
    quotes: 0,
    orders: 0,
    invoices: 0,
    payments: 0,
    confirmedPayments: 0,
    unresolvedInvoices: 0,
  },
};
const importedAt = '2025-10-31 12:00:00+00';
const sha = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');
const snapshot = { id: sha(JSON.stringify(payload)), payload, importedAt };
const first = Buffer.from('%PDF-1.4 original one');
const second = Buffer.from('%PDF-1.4 original two');

function reference(id: string, bytes: Buffer) {
  return {
    id,
    path: `documents/${id}.pdf`,
    filename: `${id}.pdf`,
    mediaType: 'application/pdf',
    size: bytes.length,
    digest: sha(bytes),
    importedAt,
  };
}

const references = [reference('one', first), reference('two', second), reference('second-copy', second)];

function sourceDb(sealedOriginalExists = true) {
  return {
    async query(sql: string) {
      if (sql.includes('FROM history.source_archive')) return { rows: [snapshot] };
      if (sql.includes('FROM history.original_file')) return { rows: references };
      if (sql.includes('count(*)')) return { rows: [{ count: 2 }] };
      if (sql.startsWith('SELECT sealed')) {
        return { rows: sealedOriginalExists ? [{ sealed: Buffer.from('locally encrypted') }] : [] };
      }
      throw new Error(`Unexpected source query: ${sql}`);
    },
  } as unknown as pg.Client;
}

function targetArchive() {
  const snapshots = new Set<string>();
  const originals = new Set<string>();
  const blobs = new Map<string, Buffer>();
  const keys = parseKeyring(`hosted:${Buffer.alloc(32, 2).toString('base64')}`);
  const db = {
    async query(sql: string, params: [string, Buffer]) {
      if (sql.startsWith('SELECT sealed')) {
        const sealed = blobs.get(params[0]);
        return { rows: sealed ? [{ sealed }] : [] };
      }
      if (sql.startsWith('INSERT INTO history.original_blob')) {
        blobs.set(params[0], params[1]);
        return { rowCount: 1 };
      }
      if (sql.startsWith('SELECT 1 FROM history.')) return { rowCount: 1 };
      if (
        sql.startsWith('INSERT INTO history.source_archive') ||
        sql.startsWith('INSERT INTO history.original_file')
      ) {
        const collection = sql.includes('source_archive') ? snapshots : originals;
        const added = !collection.has(params[0]);
        collection.add(params[0]);
        return { rowCount: Number(added) };
      }
      if (sql.includes('COUNT(*)') || sql.includes('count(*)')) {
        return { rows: [{ snapshots: snapshots.size, originals: originals.size, blobs: blobs.size }] };
      }
      throw new Error(`Unexpected target query: ${sql}`);
    },
  } as unknown as pg.Client;
  return { db, keys, blobs };
}

describe('recovering KAYAS originals by exact hash', () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(join(await realpath(tmpdir()), 'kayas-transfer-test-'));
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('checks every original by default, ignores excluded names and never follows a symlink', async () => {
    await writeFile(join(root, 'extensionless'), first);
    await writeFile(join(root, '2025 excluded.pdf'), second);
    await symlink(join(root, '2025 excluded.pdf'), join(root, 'linked.pdf'));
    const source = { db: sourceDb(), originalsRoot: root };
    await expect(transferArchive(source)).rejects.toThrow('Un original vérifiable manque');
    await expect(transferArchive({ ...source, allowMissingOriginals: true })).resolves.toMatchObject({
      originals: 1,
      blobs: 1,
      uniqueBytes: first.length,
      skipped: { originals: 2, blobs: 1 },
    });
  });

  it('copies exact originals and later completes the missing original without duplicating records', async () => {
    await writeFile(join(root, 'extensionless'), first);
    const source = { db: sourceDb(), originalsRoot: root };
    const target = targetArchive();
    await expect(transferArchive({ ...source, allowMissingOriginals: true }, target)).resolves.toMatchObject({
      snapshots: 1,
      originals: 1,
      blobs: 1,
      skipped: { originals: 2, blobs: 1 },
      added: { snapshots: 1, originals: 1, blobs: 1 },
    });
    expect(
      target.keys.decryptBytes(target.blobs.get(sha(first))!, Buffer.from(`history.original:${sha(first)}`)),
    ).toEqual(first);

    await writeFile(join(root, 'late.tmp'), second);
    await expect(transferArchive(source, target)).resolves.toMatchObject({
      snapshots: 1,
      originals: 3,
      blobs: 2,
      added: { snapshots: 0, originals: 2, blobs: 1 },
    });
  });

  it('does not suppress corruption in the original registry or in an existing target blob', async () => {
    await writeFile(join(root, 'extensionless'), first);
    const source = { db: sourceDb(false), originalsRoot: root, allowMissingOriginals: true };
    await expect(transferArchive(source)).rejects.toThrow('Un document original manque dans l’archive');

    const target = targetArchive();
    target.blobs.set(
      sha(second),
      target.keys.encryptBytes(first, Buffer.from(`history.original:${sha(second)}`)),
    );
    await expect(transferArchive({ ...source, db: sourceDb() }, target)).rejects.toThrow(
      'L’empreinte d’un original est invalide',
    );
  });
});
