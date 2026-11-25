import 'server-only';

import { getPool } from '@/lib/db/pools';
import { withRlsContext } from '@/lib/db/rls-context';
import { PUBLIC_EDITOR_EMAIL } from '@/lib/kayas-archive-profile';
import { getEnv } from '@/lib/server-env';
import type { SessionUser } from './session-gate';

/** Verify the configured service identity without reading credentials or issuing a session. */
export async function requirePublicEditorActor(): Promise<{ user: SessionUser; createdAt: Date }> {
  const { KAYAS_PUBLIC_EDITOR_ACTOR_ID: id } = getEnv();
  const { rows } = await getPool('auth').query<{ id: string; name: string; createdAt: Date }>(
    `SELECT u.id, u.name, u."createdAt"
     FROM public."user" u
     WHERE u.id = $1 AND u.email = $2 AND u.role = 'app_admin' AND u.status = 'active'
       AND current_user = 'belgobeton_auth'
       AND u."emailVerified" = false AND u."twoFactorEnabled" IS NOT TRUE AND NOT u."reenrolRequired"
       AND NOT EXISTS (SELECT 1 FROM public.account a WHERE a."userId" = u.id)
       AND NOT EXISTS (SELECT 1 FROM public.session s WHERE s."userId" = u.id)
       AND NOT EXISTS (SELECT 1 FROM public."twoFactor" f WHERE f."userId" = u.id)`,
    [id, PUBLIC_EDITOR_EMAIL],
  );
  const actor = rows[0];
  if (!actor) throw new Error('The hosted public editor actor is unavailable');
  return {
    user: {
      id: actor.id,
      name: actor.name,
      email: PUBLIC_EDITOR_EMAIL,
      role: 'app_admin',
      locale: 'fr',
      twoFactorEnabled: false,
      reenrolRequired: false,
      publicEditor: true,
    },
    createdAt: actor.createdAt,
  };
}

export async function verifyPublicEditorSqlIdentity(user: SessionUser): Promise<void> {
  const admitted = await withRlsContext(
    getPool('app'),
    { userId: user.id, role: user.role, requestId: 'public-editor-readiness', readOnly: true },
    async (tx) => {
      const { rows } = await tx.query<{ valid: boolean }>(
        "SELECT current_user = 'belgobeton_app' AND ctx.actor_role() = 'app_admin' AS valid",
      );
      return rows[0]?.valid === true;
    },
  );
  if (!admitted) throw new Error('The hosted public editor SQL identity is unavailable');
}
