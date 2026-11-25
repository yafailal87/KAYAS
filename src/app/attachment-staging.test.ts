import { randomBytes, randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ATTACHMENT_PART_BYTES,
  ATTACHMENT_TOKEN_FIELD,
  stageAttachment,
} from '@/lib/files/attachment-upload';
import { PrivateStorageError } from '@/lib/files/supabase-store';
import { attachmentOf, purgeExpiredAttachmentParts, stageAttachmentPart } from './attachment-staging';

const objects = vi.hoisted(() => new Map<string, Uint8Array>());
vi.mock('@/lib/server-env', () => ({
  getEnv: () => ({ FIELD_ENCRYPTION_KEYS: `test:${Buffer.alloc(32, 42).toString('base64')}` }),
}));
vi.mock('@/lib/files/server-store', () => ({
  defaultSupabaseBucket: () => ({
    async put(key: string, content: Uint8Array, overwrite = true) {
      if (!overwrite && objects.has(key)) throw new PrivateStorageError(409);
      objects.set(key, content);
    },
    async get(key: string) {
      const data = objects.get(key);
      if (!data) throw new PrivateStorageError(404);
      return data;
    },
    async remove(keys: string[]) {
      keys.forEach((key) => objects.delete(key));
    },
    async list(prefix: string) {
      return [...objects.keys()].flatMap((key) => {
        return key.startsWith(`${prefix}/`) ? [{ name: key.slice(prefix.length + 1), id: randomUUID() }] : [];
      });
    },
  }),
}));

const account = randomUUID();
const bytes = new Uint8Array(randomBytes(5_000_000));

function chunk(index: number, receipt?: string, excess = false) {
  const from = index * ATTACHMENT_PART_BYTES;
  return new Request('https://example.test/api/attachments/stage', {
    method: 'PUT',
    headers: {
      'x-attachment-part': String(index),
      'x-attachment-size': String(bytes.length),
      'x-attachment-type': 'application/pdf',
      ...(receipt ? { 'x-attachment-receipt': receipt } : {}),
    },
    body: excess
      ? new Uint8Array(ATTACHMENT_PART_BYTES + 1)
      : bytes.subarray(from, from + ATTACHMENT_PART_BYTES),
  });
}

describe('hosted attachment staging', () => {
  beforeEach(() => objects.clear());

  it('reassembles a 5 MB upload after verifying ownership, purpose, encryption and one-time use', async () => {
    const first = await stageAttachmentPart(chunk(0), account, 'invoice');
    expect(first.status).toBe(200);
    const { receipt } = (await first.json()) as { receipt: string };
    expect((await stageAttachmentPart(chunk(1, receipt), account, 'invoice')).status).toBe(200);
    expect(objects.size).toBe(2);
    expect(Buffer.from([...objects.values()][0]!.subarray(0, 4)).toString()).toBe('BBF1');

    const submission = new FormData();
    submission.set(ATTACHMENT_TOKEN_FIELD, receipt);
    await expect(attachmentOf(submission, randomUUID(), 'invoice')).rejects.toThrow('INVALID');
    await expect(attachmentOf(submission, account, 'arrival')).rejects.toThrow('INVALID');
    const outcomes = await Promise.allSettled([
      attachmentOf(submission, account, 'invoice'),
      attachmentOf(submission, account, 'invoice'),
    ]);
    const [uploaded] = outcomes.flatMap((outcome) => (outcome.status === 'fulfilled' ? [outcome.value] : []));
    expect(outcomes.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    expect(Buffer.from(uploaded!.bytes).equals(bytes)).toBe(true);
    expect(objects.size).toBe(1); // Only the temporary claim remains, pending the expiry sweep.
    await expect(attachmentOf(submission, account, 'invoice')).rejects.toThrow('INVALID');
  });

  it('rejects excess bytes and refuses assembly before all authenticated parts are present', async () => {
    expect((await stageAttachmentPart(chunk(0, undefined, true), account, 'invoice')).status).toBe(413);
    const first = await stageAttachmentPart(chunk(0), account, 'invoice');
    const { receipt } = (await first.json()) as { receipt: string };
    const submission = new FormData();
    submission.set(ATTACHMENT_TOKEN_FIELD, receipt);
    await expect(attachmentOf(submission, account, 'invoice')).rejects.toThrow('INVALID');
  });

  it('purges expired parts and claims while leaving active uploads and final objects alone', async () => {
    const expired = `staging/1700000000000-${randomUUID()}-0.bin`;
    const claim = `staging/1700000000000-${randomUUID()}-claimed.bin`;
    const active = `staging/9900000000000-${randomUUID()}-1.bin`;
    const final = `files/${randomUUID()}.bin`;
    for (const key of [expired, claim, active, final]) objects.set(key, new Uint8Array(1));
    expect(await purgeExpiredAttachmentParts()).toBe(2);
    expect([...objects.keys()]).toEqual([active, final]);
  });
});

describe('attachment form transport', () => {
  const form = () => {
    const data = new FormData();
    data.set('payload', 'invoice');
    data.set('file', new File([bytes], 'invoice.pdf', { type: 'application/pdf' }));
    return data;
  };

  afterEach(() => vi.unstubAllGlobals());

  it('sends bounded chunks then forwards only the receipt and business form fields', async () => {
    const sizes: number[] = [];
    vi.stubGlobal('fetch', async (url: string, request: RequestInit) => {
      expect(url).toBe('/api/attachments/stage');
      expect(request.method).toBe('PUT');
      sizes.push((request.body as Blob).size);
      return Response.json({ receipt: 'receipt' });
    });
    const data = form();
    await stageAttachment(data, 'invoice');
    expect(sizes).toEqual([3_000_000, 2_000_000]);
    expect(data.get('payload')).toBe('invoice');
    expect(data.get('file')).toBeNull();
    expect(data.get(ATTACHMENT_TOKEN_FIELD)).toBe('receipt');
  });

  it('preserves the existing multipart form in the local file-store configuration', async () => {
    vi.stubGlobal('fetch', async () => new Response(null, { status: 204 }));
    const data = form();
    const original = data.get('file');
    await stageAttachment(data, 'invoice');
    expect(data.get('file')).toBe(original);
    expect(data.get(ATTACHMENT_TOKEN_FIELD)).toBeNull();
  });
});
