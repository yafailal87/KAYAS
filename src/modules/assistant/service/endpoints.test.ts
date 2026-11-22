import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '@/modules/platform-security';
import { confirm, proposals, reject, type EndpointContext } from './endpoints';
import { recordTurn } from './interaction-store';
import { runTurn, type TurnDeps } from './turn';

vi.mock('./interaction-store', () => ({
  newInteractionId: () => '5fbccea4-3a3d-4722-8e2b-5dea58de4e1f',
  recordTurn: vi.fn(),
}));

describe('read-only assistant', () => {
  it('blocks access to drafts before using a database or step-up', async () => {
    const ctx = {
      enabled: true,
      readOnly: true,
      get appPool() {
        throw new Error('Unexpected database access');
      },
      get stepUp() {
        throw new Error('Unexpected step-up');
      },
    } as unknown as EndpointContext;
    const expected = { status: 404, body: { error: 'NOT_FOUND' } };
    const id = '5fbccea4-3a3d-4722-8e2b-5dea58de4e1f';

    await expect(proposals(ctx)).resolves.toEqual(expected);
    await expect(confirm(ctx, id)).resolves.toEqual(expected);
    await expect(reject(ctx, id)).resolves.toEqual(expected);
  });
});

describe('read-only assistant greetings', () => {
  const user: SessionUser = {
    id: 'demo-owner',
    name: 'Propriétaire Démo',
    email: 'owner@kayas.test',
    role: 'owner',
    locale: 'fr',
    twoFactorEnabled: true,
    reenrolRequired: false,
  };
  const generate = vi.fn<TurnDeps['provider']['generate']>();
  const gate = vi.fn<NonNullable<TurnDeps['gate']>>();
  const deps = { readOnly: true, provider: { id: 'fake', generate }, gate } as unknown as TurnDeps;

  beforeEach(() => {
    vi.clearAllMocks();
    gate.mockResolvedValue({ refusal: null, budgetPercent: 14 });
    vi.mocked(recordTurn).mockResolvedValue(undefined);
  });

  it.each([
    ['Hello', 'fr', 'Bonjour ! Comment puis-je vous aider ?'],
    ['Bonjour !', 'fr', 'Bonjour ! Comment puis-je vous aider ?'],
    ['أهلاً', 'ar', 'مرحبًا! كيف يمكنني مساعدتك؟'],
  ] as const)(
    'answers %s in the account language without consulting the model',
    async (question, locale, answer) => {
      const actor = { ...user, locale };
      await expect(runTurn(deps, actor, { question })).resolves.toMatchObject({
        outcome: 'ok',
        answer,
        sent: null,
        chips: [],
        proposals: [],
        budgetPercent: 14,
      });
      expect(gate).toHaveBeenCalledWith(actor);
      expect(generate).not.toHaveBeenCalled();
      expect(recordTurn).toHaveBeenCalledOnce();
      expect(vi.mocked(recordTurn).mock.calls[0]?.[2]).toMatchObject({
        provider: 'none',
        outcome: 'ok',
        output: answer,
        toolCalls: [],
      });
    },
  );

  it('respects the gate for a greeting', async () => {
    gate.mockResolvedValue({ refusal: 'disabled', budgetPercent: 14 });
    await expect(runTurn(deps, user, { question: 'Hello' })).resolves.toMatchObject({
      refusal: 'disabled',
      answer: null,
    });
    expect(generate).not.toHaveBeenCalled();
  });

  it('still refuses a restricted request that starts with a greeting', async () => {
    await expect(
      runTurn(deps, user, { question: 'Bonjour, peut-on payer 50 000 DH ?' }),
    ).resolves.toMatchObject({ refusal: 'chosen_amount', answer: null });
    expect(generate).not.toHaveBeenCalled();
  });
});
