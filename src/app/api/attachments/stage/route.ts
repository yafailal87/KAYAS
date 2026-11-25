import { stageAttachmentPart } from '@/app/attachment-staging';
import { getPool } from '@/lib/db/pools';
import { isAttachmentPurpose } from '@/lib/files/attachment-upload';
import { getEnv } from '@/lib/server-env';
import { authorize, type Permission } from '@/modules/platform-security';
import { currentAuthState } from '@/modules/platform-security/next';

const PERMISSION = {
  'bl-return': 'deliveries.bl_return',
  'bl-scan': 'delivery_files.write',
  invoice: 'supplier_invoices.write',
  arrival: 'receipts.confirm_arrival',
} satisfies Record<string, Permission>;

// @permission The permission of the final protected upload action must already be held to stage any bytes.
export async function PUT(request: Request): Promise<Response> {
  const refuse = (status: number) => new Response(null, { status, headers: { 'cache-control': 'no-store' } });
  if (request.headers.get('origin') !== new URL(getEnv().APP_BASE_URL).origin) return refuse(403);
  const purpose = request.headers.get('x-attachment-purpose') ?? '';
  if (!isAttachmentPurpose(purpose) || purpose === 'driver-photo') return refuse(400);
  const allowed = await authorize(PERMISSION[purpose], {
    getState: currentAuthState,
    appPool: getPool('app'),
  });
  if (!allowed.ok) return refuse(allowed.reason === 'UNAUTHENTICATED' ? 401 : 403);
  return stageAttachmentPart(request, allowed.user.id, purpose);
}
