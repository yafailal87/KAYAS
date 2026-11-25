import { getPool } from '@/lib/db/pools';
import { kayasPublicArchiveEnabled, kayasPublicEditorEnabled } from '@/lib/kayas-archive-profile';
import { streamAttachmentBytes } from '@/lib/files/attachment-response';
import { recordLibraryOpen } from '@/modules/ledger';
import { authorize } from '@/modules/platform-security';
import { currentAuthState } from '@/modules/platform-security/next';
import { canReadOriginalDocuments, kayasArchiveEnabled } from '@/app/shell/crm/archive-access';
import { openOriginalDocument, openPublicOriginalDocument } from '@/app/shell/crm/original-documents';

const mediaTypes = new Set([
  'application/pdf',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

function attachment(filename: string) {
  const ascii = filename.replace(/[^a-zA-Z0-9_. -]/g, '_');
  const encoded = encodeURIComponent(filename).replace(
    /[!'()*]/g,
    (char) => '%' + char.charCodeAt(0).toString(16).toUpperCase(),
  );
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

// @permission documents.read and owner, or the explicit hosted public archive profile for this download.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const notFound = () =>
    new Response(null, { status: 404, headers: { 'cache-control': 'private, no-store' } });
  if (!kayasArchiveEnabled()) return notFound();

  const { id } = await params;
  if (kayasPublicArchiveEnabled() || kayasPublicEditorEnabled()) {
    const document = await openPublicOriginalDocument(id);
    return document ? originalResponse(document) : notFound();
  }

  const pool = getPool('app');
  const auth = await authorize('documents.read', { getState: currentAuthState, appPool: pool });
  if (!auth.ok || !canReadOriginalDocuments(auth.user)) return notFound();

  const document = await openOriginalDocument(auth.user, id);
  if (!document) return notFound();

  await recordLibraryOpen(pool, auth.user, `original:${document.id}`);
  return originalResponse(document);
}

function originalResponse(document: NonNullable<Awaited<ReturnType<typeof openOriginalDocument>>>): Response {
  return new Response(streamAttachmentBytes(document.bytes), {
    headers: {
      'content-type': mediaTypes.has(document.mediaType) ? document.mediaType : 'application/octet-stream',
      'content-length': String(document.byteSize),
      'content-disposition': attachment(document.filename),
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; sandbox",
    },
  });
}
