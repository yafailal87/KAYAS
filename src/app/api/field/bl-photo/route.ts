import { attachmentOf, stageAttachmentPart } from '@/app/attachment-staging';
import { AttachmentUploadError } from '@/lib/files/attachment-upload';
import { defaultFileStore } from '@/lib/files/server-store';
import { getPool } from '@/lib/db/pools';
import { attachDriverBlPhoto, BL_PHOTO_MAX_BYTES } from '@/modules/field';
import { fieldJson, fieldRoute } from '../context';

// @permission driver session: the photo of the signed BL for one of the driver's own rotations (checked, metadata stripped, sealed)
export async function POST(request: Request): Promise<Response> {
  return fieldRoute(request, { write: true, session: true }, async ({ user }) => {
    if (!user || user.role !== 'driver') return fieldJson(403, { error: 'FORBIDDEN' });
    // Refuse a huge body before reading it.
    const declared = Number(request.headers.get('content-length') ?? '0');
    if (declared > BL_PHOTO_MAX_BYTES + 4096) return fieldJson(413, { error: 'TOO_LARGE' });
    const form = await request.formData().catch(() => null);
    if (!form) return fieldJson(400, { error: 'INVALID' });
    let photo;
    try {
      photo = await attachmentOf(form, user.id, 'driver-photo');
    } catch (error) {
      if (!(error instanceof AttachmentUploadError)) throw error;
      return fieldJson(error.code === 'UNAVAILABLE' ? 503 : 400, { error: error.code });
    }
    if (!photo) return fieldJson(400, { error: 'INVALID' });
    const result = await attachDriverBlPhoto(
      getPool('app'),
      user,
      { tripId: form.get('tripId'), key: form.get('key'), takenAt: form.get('takenAt') },
      photo,
      { store: defaultFileStore() },
    );
    if (result.ok) return fieldJson(200, { status: result.value.status });
    // Refusals the phone must not retry (the photo is dropped from its queue): they are all 4xx.
    return fieldJson(result.error === 'NOT_YOUR_ROTATION' ? 403 : result.error === 'TOO_LARGE' ? 413 : 422, {
      error: result.error,
    });
  });
}
// @permission driver session: same permission and device checks as the final BL photo submission.
export async function PUT(request: Request): Promise<Response> {
  return fieldRoute(request, { write: true, session: true }, async ({ user }) => {
    if (!user || user.role !== 'driver') return fieldJson(403, { error: 'FORBIDDEN' });
    return stageAttachmentPart(request, user.id, 'driver-photo');
  });
}
