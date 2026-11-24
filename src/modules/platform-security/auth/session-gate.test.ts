import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Auth } from './create-auth';
import { resolveAuthState } from './session-gate';

const pilotDb = 'postgresql://example@127.0.0.1:55432/kayas_octobre';

function authFor(role = 'owner', reenrolRequired = false): Auth {
  return {
    api: {
      getSession: async () => ({
        user: {
          id: 'user-id',
          name: 'Owner',
          email: 'owner@example.test',
          role,
          twoFactorEnabled: false,
          reenrolRequired,
        },
        session: {
          id: 'session-id',
          createdAt: new Date('2026-10-01T08:00:00Z'),
          twoFactorAt: new Date('2026-10-01T08:00:00Z'),
        },
      }),
    },
  } as unknown as Auth;
}

describe('October pilot authentication', () => {
  const localRequest = new Headers({ host: 'localhost:3000' });

  beforeEach(() => {
    const env = {
      KAYAS_LOCAL_PILOT: 'true',
      NODE_ENV: 'development',
      APP_ENV: 'development',
      APP_BASE_URL: 'http://localhost:3000',
      REAL_DATA: 'true',
      DATABASE_URL_APP: pilotDb,
      DATABASE_URL_AUTH: pilotDb,
      DATABASE_URL_SYSTEM: pilotDb,
      TRAINING_MODE: 'false',
      STAGING_PROFILE: 'false',
      SIMULATION_ENABLED: 'false',
      FIRST_BOOT: 'false',
      AI_EXTRACTION_ENABLED: 'false',
      ASSISTANT_ENABLED: 'false',
      ASSISTANT_PROVIDER: 'fake',
      ANTHROPIC_API_KEY: undefined,
      VAPID_PUBLIC_KEY: undefined,
      VAPID_PRIVATE_KEY: undefined,
    };
    for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  });

  afterEach(() => vi.unstubAllEnvs());

  it('retains the owner session without granting step-up', async () => {
    await expect(resolveAuthState(authFor(), localRequest)).resolves.toMatchObject({
      kind: 'authenticated',
      user: { role: 'owner', localPilotPasswordSession: true, twoFactorEnabled: false },
      session: { id: 'session-id', twoFactorAt: null },
    });
  });

  it.each([
    ['KAYAS_LOCAL_PILOT', 'false'],
    ['NODE_ENV', 'production'],
    ['APP_ENV', 'production'],
    ['APP_BASE_URL', 'http://localhost:3001'],
    ['DATABASE_URL_AUTH', 'postgresql://example@127.0.0.1:55432/another_database'],
    ['DATABASE_URL_APP', 'postgresql://example@10.0.0.1:55432/kayas_octobre'],
    ['DATABASE_URL_SYSTEM', `${pilotDb}?host=somewhere.example`],
    ['FIRST_BOOT', 'true'],
    ['ASSISTANT_ENABLED', 'true'],
    ['VAPID_PUBLIC_KEY', 'example'],
  ])('still requires enrolment with %s changed', async (key, value) => {
    vi.stubEnv(key, value);
    await expect(resolveAuthState(authFor(), localRequest)).resolves.toMatchObject({
      kind: 'needs_enrolment',
    });
  });

  it('limits password-only access to the local owner and preserves re-enrolment', async () => {
    for (const [auth, request] of [
      [authFor('app_admin'), localRequest],
      [authFor('owner', true), localRequest],
      [authFor(), new Headers({ host: 'another.example' })],
    ] as const) {
      await expect(resolveAuthState(auth, request)).resolves.toMatchObject({ kind: 'needs_enrolment' });
    }
  });
});
