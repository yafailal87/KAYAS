import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { parseKeyring } from '@/lib/crypto/keyring';
import { isAllowedType } from '@/lib/files/file-types';
import { defaultSupabaseBucket } from '@/lib/files/server-store';
import { PrivateStorageError } from '@/lib/files/supabase-store';
import { getEnv } from '@/lib/server-env';
import {
  ATTACHMENT_INLINE_BYTES,
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_PART_BYTES,
  ATTACHMENT_PURPOSES,
  ATTACHMENT_TOKEN_FIELD,
  AttachmentUploadError,
  DRIVER_ATTACHMENT_MAX_BYTES,
  type AttachmentPurpose,
} from '@/lib/files/attachment-upload';
import { realClock } from '@/modules/clock';

const graceMs = 30 * 60 * 1000;
const receiptAad = Buffer.from('staged-attachment-receipt', 'utf8');
const stageSchema = z.object({
  id: z.uuid(),
  account: z.string().min(1),
  purpose: z.enum(ATTACHMENT_PURPOSES),
  size: z
    .number()
    .int()
    .min(ATTACHMENT_INLINE_BYTES + 1)
    .max(DRIVER_ATTACHMENT_MAX_BYTES),
  declaredType: z.string().refine(isAllowedType),
  expiresAt: z.number().int().positive(),
});
type Stage = z.infer<typeof stageSchema>;

function fromReceipt(receipt: string, account: string, purpose: AttachmentPurpose): Stage {
  if (receipt.length > 2048) throw new AttachmentUploadError('INVALID');
  try {
    const keyring = parseKeyring(getEnv().FIELD_ENCRYPTION_KEYS);
    const decoded = keyring.decryptBytes(Buffer.from(receipt, 'base64url'), receiptAad);
    const value: unknown = JSON.parse(decoded.toString('utf8'));
    const stage = stageSchema.parse(value);
    if (stage.account === account && stage.purpose === purpose && realClock.now().getTime() < stage.expiresAt)
      return stage;
  } catch {
    // Invalid, expired, or created with a retired key which is no longer configured.
  }
  throw new AttachmentUploadError('INVALID');
}

const partCount = ({ size }: Stage) => Math.ceil(size / ATTACHMENT_PART_BYTES);
const partSize = ({ size }: Stage, part: number) =>
  Math.min(ATTACHMENT_PART_BYTES, size - part * ATTACHMENT_PART_BYTES);
const objectKey = ({ expiresAt, id }: Stage, part: number | 'claimed') =>
  `staging/${expiresAt}-${id}-${part}.bin`;
const aad = (key: string) => Buffer.from(`upload:${key}`, 'utf8');

const noStore = { 'cache-control': 'private, no-store' };

/** Call after authenticating the permission of the eventual action. Each part is bounded and sealed independently. */
export async function stageAttachmentPart(
  request: Request,
  account: string,
  purpose: AttachmentPurpose,
): Promise<Response> {
  const bucket = defaultSupabaseBucket();
  if (!bucket) return new Response(null, { status: 204, headers: noStore });
  const respond = (status: number, data: unknown) => Response.json(data, { status, headers: noStore });
  const keyring = parseKeyring(getEnv().FIELD_ENCRYPTION_KEYS);
  try {
    const rawPart = request.headers.get('x-attachment-part');
    const part = Number(rawPart);
    if (!rawPart || !Number.isInteger(part) || part < 0) return respond(400, { error: 'INVALID' });
    const prior = request.headers.get('x-attachment-receipt');
    if ((part === 0) === Boolean(prior)) return respond(400, { error: 'INVALID' });
    const size = Number(request.headers.get('x-attachment-size'));
    const max = purpose === 'driver-photo' ? DRIVER_ATTACHMENT_MAX_BYTES : ATTACHMENT_MAX_BYTES;
    if (size > max) return respond(413, { error: 'TOO_LARGE' });
    const created = stageSchema.safeParse({
      id: randomUUID(),
      account,
      purpose,
      size,
      declaredType: request.headers.get('x-attachment-type'),
      expiresAt: realClock.now().getTime() + graceMs,
    });
    if (!created.success) return respond(400, { error: 'INVALID' });
    const stage = prior ? fromReceipt(prior, account, purpose) : created.data;
    if (
      stage.size !== size ||
      stage.declaredType !== created.data.declaredType ||
      part >= partCount(stage) ||
      Number(request.headers.get('content-length') ?? 0) > partSize(stage, part)
    )
      return respond(400, { error: 'INVALID' });

    // The platform also limits the body. Check the actual bytes here so application limits apply to self-hosting as well.
    const reader = request.body?.getReader();
    if (!reader) return respond(400, { error: 'INVALID' });
    const expected = partSize(stage, part);
    const bytes = new Uint8Array(expected);
    let offset = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.length > expected) {
        await reader.cancel();
        return respond(413, { error: 'TOO_LARGE' });
      }
      bytes.set(value, offset);
      offset += value.length;
    }
    if (offset !== expected) return respond(400, { error: 'INVALID' });
    const key = objectKey(stage, part);
    await bucket.put(key, keyring.encryptBytes(bytes, aad(key)), false);
    const receipt =
      prior ?? keyring.encryptBytes(Buffer.from(JSON.stringify(stage)), receiptAad).toString('base64url');
    return respond(200, { receipt });
  } catch (error) {
    return error instanceof AttachmentUploadError
      ? respond(400, { error: error.code })
      : respond(503, { error: 'UNAVAILABLE' });
  }
}

/** Recover storage occupied by abandoned or already consumed uploads. Final documents use a different prefix. */
export async function purgeExpiredAttachmentParts(): Promise<number> {
  const bucket = defaultSupabaseBucket();
  if (!bucket) return 0;
  const now = realClock.now().getTime();
  const keys = (await bucket.list('staging')).flatMap(({ id, name }) => {
    const match = /^(\d{13})-[0-9a-f-]{36}-(?:\d+|claimed)\.bin$/.exec(name);
    return id && match && Number(match[1]) < now ? [`staging/${name}`] : [];
  });
  for (let offset = 0; offset < keys.length; offset += 100)
    await bucket.remove(keys.slice(offset, offset + 100));
  return keys.length;
}

/** Reassemble authenticated parts once, then run the existing file validation in the business action. */
export async function attachmentOf(data: FormData, account: string, purpose: AttachmentPurpose) {
  const field = purpose === 'driver-photo' ? 'photo' : 'file';
  const file = data.get(field);
  const receipt = data.get(ATTACHMENT_TOKEN_FIELD);
  if (receipt === null) {
    return file instanceof File && file.size > 0
      ? { declaredType: file.type, bytes: new Uint8Array(await file.arrayBuffer()) }
      : null;
  }
  const bucket = defaultSupabaseBucket();
  if (typeof receipt !== 'string' || !bucket || (file instanceof File && file.size > 0))
    throw new AttachmentUploadError('INVALID');
  const stage = fromReceipt(receipt, account, purpose);
  const keyring = parseKeyring(getEnv().FIELD_ENCRYPTION_KEYS);
  const keys = Array.from({ length: partCount(stage) }, (_, part) => objectKey(stage, part));
  try {
    const parts = await Promise.all(
      keys.map(async (key) => keyring.decryptBytes(await bucket.get(key), aad(key))),
    );
    const bytes = new Uint8Array(stage.size);
    parts.forEach((part, index) => {
      if (part.length !== partSize(stage, index)) throw new AttachmentUploadError('INVALID');
      bytes.set(part, index * ATTACHMENT_PART_BYTES);
    });
    // A non-overwriting object creation is the one-time claim even when two actions read the parts concurrently.
    const claim = objectKey(stage, 'claimed');
    await bucket.put(claim, keyring.encryptBytes(new Uint8Array(), aad(claim)), false);
    await bucket.remove(keys).catch(() => {}); // Expired staging objects are swept by the maintenance job.
    return { declaredType: stage.declaredType, bytes };
  } catch (error) {
    if (error instanceof AttachmentUploadError) throw error;
    if (error instanceof PrivateStorageError && [400, 404, 409].includes(error.status))
      throw new AttachmentUploadError('INVALID');
    throw new AttachmentUploadError('UNAVAILABLE');
  }
}
