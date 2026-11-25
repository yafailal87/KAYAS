import type pg from 'pg';
import { canActor, isPublicEditorWrite, type Permission } from '../domain/permissions';
import { auditAuthEvent } from './audit';
import type { AuthState, SessionUser } from './session-gate';

export type Authorization =
  { ok: true; user: SessionUser } | { ok: false; reason: 'UNAUTHENTICATED' | 'FORBIDDEN' };

export interface GuardDeps {
  getState: () => Promise<AuthState>;
  /** Pool used to audit denials (belgobeton_app). */
  appPool: pg.Pool;
  /** Render after a Next.js action may inherit the action's request headers. */
  pageRender?: true;
}

/** Records a refused permission check against the authenticated user (SPEC §6). */
export async function auditDenied(
  appPool: pg.Pool,
  user: SessionUser,
  permission: Permission,
): Promise<void> {
  await auditAuthEvent(
    appPool,
    { userId: user.id, role: user.role },
    {
      action: 'permission_denied',
      table: 'permission',
      reason: permission,
    },
  );
}

/**
 * Route and server-action guard (SPEC §4, layer 1): an authenticated, enrolled user whose role holds `permission`.
 * Default deny; every denial is audited.
 */
export async function authorize(
  permission: Permission,
  { getState, appPool, pageRender }: GuardDeps,
): Promise<Authorization> {
  const state = await getState();
  if (state.kind !== 'authenticated') return { ok: false, reason: 'UNAUTHENTICATED' };
  const { user } = state;
  const publicWrite = Boolean(user.publicEditor) && isPublicEditorWrite(permission);
  const wrongPublicMethod =
    user.publicEditor && !pageRender && Boolean(user.publicEditorMutation) !== publicWrite;
  if (!canActor(user, permission) || wrongPublicMethod) {
    // The public boundary does not persist unsolicited denial events from anonymous traffic.
    if (!user.publicEditor) await auditDenied(appPool, user, permission);
    return { ok: false, reason: 'FORBIDDEN' };
  }
  return { ok: true, user: publicWrite && !pageRender ? { ...user, publicEditorWrite: true } : user };
}
