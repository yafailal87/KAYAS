export const localPilotHost = 'localhost:3000';
export const localPilotOrigin = `http://${localPilotHost}`;

const databaseVariables = ['DATABASE_URL_APP', 'DATABASE_URL_AUTH', 'DATABASE_URL_SYSTEM'] as const;
const disabledFlags = [
  'TRAINING_MODE',
  'STAGING_PROFILE',
  'SIMULATION_ENABLED',
  'FIRST_BOOT',
  'AI_EXTRACTION_ENABLED',
  'ASSISTANT_ENABLED',
] as const;

function isPilotDatabase(connection: string | undefined): boolean {
  if (!connection) return false;
  try {
    const url = new URL(connection);
    return (
      (url.protocol === 'postgres:' || url.protocol === 'postgresql:') &&
      url.host === '127.0.0.1:55432' &&
      url.pathname === '/kayas_octobre' &&
      !url.search &&
      !url.hash
    );
  } catch {
    return false;
  }
}

/** The October database can be reviewed only from the dedicated local development instance. */
export function localPilotEnabled(source: Record<string, string | undefined> = process.env): boolean {
  return (
    source.KAYAS_LOCAL_PILOT === 'true' &&
    source.NODE_ENV === 'development' &&
    source.APP_ENV === 'development' &&
    source.APP_BASE_URL === localPilotOrigin &&
    source.REAL_DATA === 'true' &&
    disabledFlags.every((flag) => source[flag] === undefined || source[flag] === 'false') &&
    (source.ASSISTANT_PROVIDER === undefined || source.ASSISTANT_PROVIDER === 'fake') &&
    !source.ANTHROPIC_API_KEY &&
    !source.VAPID_PUBLIC_KEY &&
    !source.VAPID_PRIVATE_KEY &&
    databaseVariables.every((key) => isPilotDatabase(source[key]))
  );
}
