import { afterEach, describe, expect, it, vi } from 'vitest';

const { profileEnabled, editorEnabled, readArchive, verifyEditor } = vi.hoisted(() => ({
  profileEnabled: vi.fn(() => false),
  editorEnabled: vi.fn(() => false),
  readArchive: vi.fn(),
  verifyEditor: vi.fn(),
}));

vi.mock('@/lib/db/pools', () => ({ getPool: () => ({ query: async () => ({ rows: [{ n: 99999 }] }) }) }));
vi.mock('@/lib/db/public-archive', () => ({ readPublicArchive: readArchive }));
vi.mock('@/lib/kayas-archive-profile', () => ({
  kayasPublicArchiveEnabled: profileEnabled,
  kayasPublicEditorEnabled: editorEnabled,
}));
vi.mock('@/modules/platform-security/auth/public-editor-actor', () => ({
  requirePublicEditorActor: async () => ({ user: {} }),
  verifyPublicEditorSqlIdentity: verifyEditor,
}));
vi.mock('@/lib/server-env', () => ({ getEnv: () => ({ TRAINING_MODE: false }) }));

import { GET } from './route';

const g = globalThis as { __kayasAdmission?: string };
afterEach(() => {
  delete g.__kayasAdmission;
  profileEnabled.mockReset();
  editorEnabled.mockReset();
  readArchive.mockReset();
  verifyEditor.mockReset();
});

describe('R18-03: the server is not ready until the reserved-account admission has passed', () => {
  it('pending or failed admission: 503 not_ready, whatever the database says', async () => {
    for (const state of ['pending', 'failed']) {
      g.__kayasAdmission = state;
      const res = await GET();
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ status: 'not_ready' });
    }
  });
  it('done (or no admission tracked, as in a unit test): ready', async () => {
    g.__kayasAdmission = 'done';
    expect((await GET()).status).toBe(200);
    delete g.__kayasAdmission;
    expect((await GET()).status).toBe(200);
  });
});

it('reports public archive readiness only once the dedicated reader finds data', async () => {
  profileEnabled.mockReturnValue(true);
  readArchive
    .mockRejectedValueOnce(new Error('Reader unavailable'))
    .mockResolvedValueOnce({ rowCount: 0 })
    .mockResolvedValueOnce({ rowCount: 1 });
  expect((await GET()).status).toBe(503);
  expect((await GET()).status).toBe(503);
  expect((await GET()).status).toBe(200);
});

it('does not report the public editor ready without a valid application actor', async () => {
  editorEnabled.mockReturnValue(true);
  readArchive.mockResolvedValue({ rowCount: 1 });
  verifyEditor.mockRejectedValueOnce(new Error('Actor rejected'));
  expect((await GET()).status).toBe(503);
  expect((await GET()).status).toBe(200);
});
