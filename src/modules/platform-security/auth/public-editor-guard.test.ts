import type pg from 'pg';
import { describe, expect, it } from 'vitest';
import { realClock } from '@/modules/clock';
import { authorize } from './guards';
import type { AuthState, SessionUser } from './session-gate';
import { withStepUp } from './step-up-guard';

const user: SessionUser = {
  id: '0193cdd1-118c-7a00-8000-6377e0249710',
  name: 'KAYAS',
  email: 'editor@example.invalid',
  role: 'app_admin',
  locale: 'fr',
  twoFactorEnabled: false,
  reenrolRequired: false,
  publicEditor: true,
};
const session = { id: user.id, createdAt: new Date('2026-01-01'), twoFactorAt: null };
const deps = (actor: SessionUser) => ({
  appPool: {} as pg.Pool,
  getState: async (): Promise<AuthState> => ({ kind: 'authenticated', user: actor, session }),
});

describe('public editor capability', () => {
  it('reads business screens without granting a writable SQL actor', async () => {
    expect(await authorize('orders.read', deps(user))).toEqual({ ok: true, user });
    expect(await authorize('quotes.write', { ...deps(user), pageRender: true })).toEqual({ ok: true, user });
    expect(await authorize('parties.write', deps(user))).toEqual({ ok: false, reason: 'FORBIDDEN' });
  });

  it('only gives write capability to explicit operations on a verified mutation request', async () => {
    const mutation = { ...user, publicEditorMutation: true } as const;
    expect(await authorize('parties.write', deps(mutation))).toEqual({
      ok: true,
      user: { ...mutation, publicEditorWrite: true },
    });
    for (const permission of [
      'parties.archive',
      'parties.ice_override',
      'orders.write',
      'invoices.write',
      'users.manage',
      'instruments.manage',
      'reorder.read',
      'alerts.risk.read',
      'accounting.export',
    ] as const) {
      expect(await authorize(permission, deps(mutation))).toEqual({ ok: false, reason: 'FORBIDDEN' });
    }
  });

  it('cannot satisfy step-up even with an accidental fresh session timestamp', async () => {
    const now = realClock.now();
    const getState = async (): Promise<AuthState> => ({
      kind: 'authenticated',
      user,
      session: { ...session, twoFactorAt: now },
    });
    expect(await withStepUp('users.manage', async () => 'ran', { getState })).toEqual({
      ok: false,
      error: 'STEP_UP_REQUIRED',
    });
  });
});
