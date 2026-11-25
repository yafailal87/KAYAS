import { kayasPublicArchiveEnabled, kayasPublicEditorEnabled } from './lib/kayas-archive-profile';
import { localPilotEnabled } from './lib/local-pilot';

/** Runs once at server start: refuse to serve with an invalid environment, or real data before the checklist. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { assertEnvOrExit } = await import('./lib/boot-check');
  assertEnvOrExit();
  const { assertRealDataOrExit, assertReservedAccountsOrExit, assertTrainingGuardOrExit } =
    await import('./modules/platform-security/boot');
  await assertTrainingGuardOrExit();
  await assertReservedAccountsOrExit();
  // Keep the live-data onboarding checklist and background integrations outside the local October pilot.
  if (localPilotEnabled()) return;
  // The approved public profile has its own read-only credentials and no operational endpoints.
  if (kayasPublicArchiveEnabled()) return;
  if (kayasPublicEditorEnabled()) {
    const { requirePublicEditorActor, verifyPublicEditorSqlIdentity } =
      await import('./modules/platform-security/auth/public-editor-actor');
    const { user } = await requirePublicEditorActor();
    await verifyPublicEditorSqlIdentity(user);
    return;
  }
  await assertRealDataOrExit();
  // Vercel runs the catalogue and push outbox through the authenticated cron route.
  if (process.env.VERCEL === '1') return;
  const { startJobSchedulerOrExit, syncSimClockOrExit } = await import('./modules/clock/boot');
  await syncSimClockOrExit();
  const { jobTimeOf } = await import('./app/job-time-of');
  await startJobSchedulerOrExit(jobTimeOf);
  const { startPushLoop } = await import('./app/push-loop');
  startPushLoop();
}
