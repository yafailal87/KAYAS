import { describe, expect, it } from 'vitest';
import { confirm, proposals, reject, type EndpointContext } from './endpoints';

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
