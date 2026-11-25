import { getPool } from '@/lib/db/pools';
import { getEnv } from '@/lib/server-env';
import { flushPush, vapidFromEnv } from '@/modules/platform-security';

/** The hosted scheduler bounds its batch by both item count and network time. */
export async function flushHostedPush(): Promise<void> {
  const env = getEnv();
  const vapid = vapidFromEnv(env);
  if (env.TRAINING_MODE || !env.NOTIFICATIONS_ENABLED || !vapid) return;
  await flushPush({
    systemPool: getPool('system'),
    vapid,
    batchSize: 20,
    signal: AbortSignal.timeout(15_000),
  });
}

/** R5: every 20 seconds, one bare wake-up per phone with something new. Without a VAPID key pair nothing is scheduled. */
export function startPushLoop(): void {
  const env = getEnv();
  const vapid = vapidFromEnv(env);
  // T1: the training instance contacts no outside service, push included (the in-app bell still works).
  if (env.TRAINING_MODE || !env.NOTIFICATIONS_ENABLED || !vapid) return;
  const tick = () =>
    flushPush({ systemPool: getPool('system'), vapid }).catch((error: unknown) => {
      console.warn('push flush failed', error instanceof Error ? error.message : String(error));
    });
  const timer = setInterval(() => void tick(), 20_000);
  timer.unref();
}
