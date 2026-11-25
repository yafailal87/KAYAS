import { headers } from 'next/headers';
import { cache } from 'react';
import { kayasPublicEditorEnabled, PUBLIC_EDITOR_MUTATION_HEADER } from '@/lib/kayas-archive-profile';
import { getEnv } from '@/lib/server-env';
import { getAuth } from './instance';
import { requirePublicEditorActor } from './public-editor-actor';
import { type AuthState, resolveAuthState } from './session-gate';

/** Auth state of the current Next.js request (server components, route handlers, server actions). */
export async function currentAuthState(): Promise<AuthState> {
  const requestHeaders = await headers();
  if (kayasPublicEditorEnabled()) {
    const actor = await requirePublicEditorActor();
    const mutation =
      requestHeaders.get(PUBLIC_EDITOR_MUTATION_HEADER) === 'true' &&
      requestHeaders.get('origin') === new URL(getEnv().APP_BASE_URL).origin &&
      requestHeaders.get('sec-fetch-site') === 'same-origin' &&
      Boolean(requestHeaders.get('next-action'));
    return {
      kind: 'authenticated',
      user: mutation ? { ...actor.user, publicEditorMutation: true } : actor.user,
      session: { id: actor.user.id, createdAt: actor.createdAt, twoFactorAt: null },
    };
  }
  return resolveAuthState(getAuth(), requestHeaders, { trainingMode: getEnv().TRAINING_MODE });
}

/** Share the session read between the layout and page guards during one Server Component render. */
export const currentRenderAuthState = cache(currentAuthState);
