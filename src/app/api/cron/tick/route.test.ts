import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { purgeExpiredAttachmentParts } from '@/app/attachment-staging';
import { configuredJobTimes } from '@/app/job-time-of';
import { flushHostedPush } from '@/app/push-loop';
import { getEnv } from '@/lib/server-env';
import { runJob } from '@/modules/clock';
import { GET } from './route';

vi.mock('@/app/job-time-of', () => ({ configuredJobTimes: vi.fn() }));
vi.mock('@/app/attachment-staging', () => ({ purgeExpiredAttachmentParts: vi.fn() }));
vi.mock('@/app/push-loop', () => ({ flushHostedPush: vi.fn() }));
vi.mock('@/lib/db/pools', () => ({ getPool: vi.fn() }));
vi.mock('@/lib/server-env', () => ({ getEnv: vi.fn() }));
vi.mock('@/modules/clock', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/modules/clock')>()),
  runJob: vi.fn(),
}));

const secret = 'test-cron-secret-at-least-32-characters';
const request = (token?: string) =>
  new Request('https://crm.invalid/api/cron/tick', {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });

describe('hosted scheduler API', () => {
  beforeEach(() => {
    vi.stubEnv('VERCEL', '1');
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv('FIRST_BOOT', undefined);
    vi.stubEnv('CRON_SECRET', secret);
    vi.mocked(getEnv).mockReturnValue({
      JOB_SCHEDULER_DISABLED: false,
      SIMULATION_ENABLED: false,
    } as ReturnType<typeof getEnv>);
    vi.mocked(configuredJobTimes).mockResolvedValue([
      { jobKey: 'day-close', time: '23:58' },
      { jobKey: 'morning-recompute', time: '00:01' },
      { jobKey: 'reorder-auto', time: '00:05' },
    ]);
    vi.setSystemTime(new Date('2026-07-03T23:02:00.000Z'));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it.each([
    ['VERCEL', undefined],
    ['VERCEL_ENV', 'preview'],
    ['VERCEL_ENV', 'development'],
    ['FIRST_BOOT', 'true'],
    ['CRON_SECRET', 'short'],
  ] as const)('is disabled if %s is %s', async (name, value) => {
    vi.stubEnv(name, value);
    expect((await GET(request(secret))).status).toBe(404);
    expect(getEnv).not.toHaveBeenCalled();
  });

  it('requires the scheduler bearer token before doing any work', async () => {
    expect((await GET(request())).status).toBe(401);
    expect((await GET(request(`x${secret.slice(1)}`))).status).toBe(401);
    expect(getEnv).not.toHaveBeenCalled();
  });

  it('runs due jobs on their Casablanca business date and keeps the push flush', async () => {
    vi.mocked(runJob).mockResolvedValueOnce('ran').mockResolvedValueOnce('skipped');
    const response = await GET(request(secret));
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ jobs: { ran: 1, skipped: 1, failed: 0 } });
    expect(runJob).toHaveBeenCalledTimes(2);
    expect(runJob).toHaveBeenNthCalledWith(1, expect.anything(), 'day-close', '2026-07-03');
    expect(runJob).toHaveBeenNthCalledWith(2, expect.anything(), 'morning-recompute', '2026-07-04');
    expect(flushHostedPush).toHaveBeenCalledTimes(1);
    expect(purgeExpiredAttachmentParts).toHaveBeenCalledTimes(1);
  });

  it('does not list staging objects on every five-minute tick', async () => {
    vi.setSystemTime(new Date('2026-07-03T23:40:00.000Z'));
    vi.mocked(runJob).mockResolvedValue('skipped');
    expect((await GET(request(secret))).status).toBe(200);
    expect(purgeExpiredAttachmentParts).not.toHaveBeenCalled();
    expect(flushHostedPush).toHaveBeenCalledTimes(1);
  });

  it('signals a failed job to the scheduler', async () => {
    vi.mocked(runJob).mockResolvedValue('failed');
    expect((await GET(request(secret))).status).toBe(503);
  });
});
