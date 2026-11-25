// Each binary request stays below Vercel's standard body limit, including on Hobby.
export const ATTACHMENT_INLINE_BYTES = 4_000_000;
export const ATTACHMENT_PART_BYTES = 3_000_000;
export const ATTACHMENT_MAX_BYTES = 8_000_000;
export const DRIVER_ATTACHMENT_MAX_BYTES = 8 * 1024 * 1024;
export const ATTACHMENT_TOKEN_FIELD = 'stagedAttachment';

export const ATTACHMENT_PURPOSES = ['bl-return', 'bl-scan', 'invoice', 'arrival', 'driver-photo'] as const;
export type AttachmentPurpose = (typeof ATTACHMENT_PURPOSES)[number];

export function isAttachmentPurpose(value: string): value is AttachmentPurpose {
  return (ATTACHMENT_PURPOSES as readonly string[]).includes(value);
}

export class AttachmentUploadError extends Error {
  readonly code: 'INVALID' | 'TOO_LARGE' | 'UNAVAILABLE';

  constructor(code: AttachmentUploadError['code']) {
    super(code);
    this.code = code;
  }
}

/** For small files the normal form submission is sufficient. Large hosted uploads go through bounded same-origin requests.
 * They use the same authentication and existing final business action as an inline upload. */
export async function stageAttachment(
  data: FormData,
  purpose: AttachmentPurpose,
  signal?: AbortSignal,
): Promise<void> {
  const field = purpose === 'driver-photo' ? 'photo' : 'file';
  const file = data.get(field);
  if (!(file instanceof File) || file.size <= ATTACHMENT_INLINE_BYTES) return;

  const max = purpose === 'driver-photo' ? DRIVER_ATTACHMENT_MAX_BYTES : ATTACHMENT_MAX_BYTES;
  if (file.size > max) throw new AttachmentUploadError('TOO_LARGE');

  const endpoint = purpose === 'driver-photo' ? '/api/field/bl-photo' : '/api/attachments/stage';
  let receipt: string | undefined;
  for (let offset = 0, part = 0; offset < file.size; offset += ATTACHMENT_PART_BYTES, part += 1) {
    const response = await fetch(endpoint, {
      method: 'PUT',
      ...(signal ? { signal } : {}),
      headers: {
        'content-type': 'application/octet-stream',
        'x-attachment-purpose': purpose,
        'x-attachment-size': String(file.size),
        'x-attachment-type': file.type,
        'x-attachment-part': String(part),
        ...(receipt ? { 'x-attachment-receipt': receipt } : {}),
      },
      body: file.slice(offset, offset + ATTACHMENT_PART_BYTES),
    });
    if (part === 0 && response.status === 204) return; // Local hosts accept the existing multipart form.
    if (response.status === 413) throw new AttachmentUploadError('TOO_LARGE');
    if (!response.ok) {
      throw new AttachmentUploadError(response.status >= 500 ? 'UNAVAILABLE' : 'INVALID');
    }
    const body = (await response.json()) as { receipt?: string };
    if (!body.receipt) throw new AttachmentUploadError('UNAVAILABLE');
    receipt = body.receipt;
  }
  if (!receipt) throw new AttachmentUploadError('INVALID');
  data.delete(field);
  data.set(ATTACHMENT_TOKEN_FIELD, receipt);
}
