import { headers } from 'next/headers';
import { cache } from 'react';
import { getEnv } from '@/lib/server-env';
import { getAuth } from './instance';
import { type AuthState, resolveAuthState } from './session-gate';

/** Auth state of the current Next.js request (server components, route handlers, server actions). */
export async function currentAuthState(): Promise<AuthState> {
  return resolveAuthState(getAuth(), await headers(), { trainingMode: getEnv().TRAINING_MODE });
}

/** Share the session read between the layout and page guards during one Server Component render. */
export const currentRenderAuthState = cache(currentAuthState);
