import { timingSafeEqual } from 'node:crypto';
import { purgeExpiredAttachmentParts } from '@/app/attachment-staging';
import { configuredJobTimes } from '@/app/job-time-of';
import { flushHostedPush } from '@/app/push-loop';
import { getPool } from '@/lib/db/pools';
import { getEnv } from '@/lib/server-env';
import { hostedJobInstants, realClock, runJob, stubJobRegistry } from '@/modules/clock';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const headers = { 'cache-control': 'no-store' };

function authorized(request: Request, secret: string): boolean {
  const value = request.headers.get('authorization');
  if (!value?.startsWith('Bearer ')) return false;
  const token = Buffer.from(value.slice(7));
  const expected = Buffer.from(secret);
  return token.length === expected.length && timingSafeEqual(token, expected);
}

// @permission cron-secret — trusted scheduler only; the request cannot choose a job, an actor or a date.
export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (
    process.env.VERCEL !== '1' ||
    process.env.VERCEL_ENV !== 'production' ||
    process.env.FIRST_BOOT === 'true' ||
    !secret ||
    secret.length < 32
  ) {
    return new Response(null, { status: 404, headers });
  }
  if (!authorized(request, secret)) return new Response(null, { status: 401, headers });

  const jobs = { ran: 0, skipped: 0, failed: 0 };
  try {
    const env = getEnv();
    const now = realClock.now();
    if (!env.JOB_SCHEDULER_DISABLED && !env.SIMULATION_ENABLED) {
      const due = hostedJobInstants(now, await configuredJobTimes());
      const deps = { pool: getPool('system'), clock: realClock, registry: stubJobRegistry() };
      for (const job of due) {
        const outcome = await runJob(deps, job.jobKey, job.businessDate);
        jobs[outcome]++;
      }
    }
    // Two opportunities per hour at the configured five-minute cadence. Deleting expired staging data is idempotent.
    const maintenance = await Promise.allSettled([
      flushHostedPush(),
      now.getUTCMinutes() < 10 ? purgeExpiredAttachmentParts() : null,
    ]);
    if (maintenance.some((task) => task.status === 'rejected')) throw new Error('Hosted maintenance failed');
    return Response.json({ jobs }, { status: jobs.failed ? 503 : 200, headers });
  } catch {
    console.error('Hosted KAYAS scheduler tick failed.');
    return Response.json({ error: 'tick_failed' }, { status: 503, headers });
  }
}
