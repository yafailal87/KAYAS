export function hostedKayasArchiveEnabled(source: Record<string, string | undefined> = process.env): boolean {
  return (
    source.VERCEL === '1' &&
    source.VERCEL_ENV === 'production' &&
    source.NODE_ENV === 'production' &&
    source.APP_ENV === 'production' &&
    source.REAL_DATA === 'true'
  );
}

/** Explicit publication of the hosted KAYAS archive, with no operational or staff routes. */
export function kayasPublicArchiveEnabled(source: Record<string, string | undefined> = process.env): boolean {
  return (
    hostedKayasArchiveEnabled(source) &&
    source.KAYAS_PUBLIC_ARCHIVE === 'true' &&
    source.KAYAS_PUBLIC_EDITOR !== 'true' &&
    source.FIRST_BOOT !== 'true'
  );
}

const publicPages = /^\/(?:fr|ar|ary)\/?$/;
const publicClients = /^\/(?:(?:fr|ar|ary)\/)?(?:master-data\/)?clients\/?$/;
const publicOriginal =
  /^\/(?:fr|ar|ary)\/documents\/originals\/[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}\/?$/;

export function publicArchiveAllows(method: string, pathname: string): boolean {
  return (
    (method === 'GET' || method === 'HEAD') &&
    (pathname === '/' ||
      publicPages.test(pathname) ||
      publicClients.test(pathname) ||
      publicOriginal.test(pathname) ||
      pathname === '/api/health/live' ||
      pathname === '/api/health/ready')
  );
}

export function kayasPublicEditorEnabled(source: Record<string, string | undefined> = process.env): boolean {
  return (
    hostedKayasArchiveEnabled(source) &&
    source.KAYAS_PUBLIC_EDITOR === 'true' &&
    source.KAYAS_PUBLIC_ARCHIVE !== 'true' &&
    source.FIRST_BOOT === 'false'
  );
}

export const PUBLIC_EDITOR_EMAIL = 'kayas-public-editor@kayas.invalid';
export const PUBLIC_EDITOR_MUTATION_HEADER = 'x-kayas-public-editor-mutation';

const publicBusinessModules = new Set([
  'accounting',
  'accounts',
  'aging',
  'alerts',
  'analytics',
  'anomalies',
  'approvals',
  'avoirs',
  'cancellations',
  'cash',
  'charges',
  'clients',
  'company',
  'configuration',
  'day-close',
  'deadlines',
  'deliveries',
  'dispatch',
  'documents',
  'emergencies',
  'finance',
  'forecast',
  'fuel',
  'fuel-check',
  'history',
  'instruments',
  'invoices',
  'loads',
  'margins',
  'master-data',
  'opening',
  'orders',
  'parameters',
  'pump-check',
  'pumps',
  'purchases',
  'quotes',
  'receipts',
  'reminders',
  'reorders',
  'search',
  'statements',
  'stock',
  'supplier-invoices',
  'surveys',
  'transfers',
  'trips',
]);
const publicMasterDataModules = new Set([
  'clients',
  'components',
  'concrete-types',
  'plants',
  'purchase-prices',
  'recettes',
  'selling-prices',
  'suppliers',
  'trucks',
  'zones',
]);

/** Paths whose server actions can be reached in the editor. Each action still checks its permission. */
const publicEditorActionPath =
  /^\/(?:(?:fr|ar|ary)\/)?(?:clients(?:\/[^/]+)?|master-data\/(?:suppliers|zones)|quotes\/new)\/?$/;

export function isPublicEditorMutation(
  method: string,
  pathname: string,
  headers: Pick<Headers, 'get'>,
  appBaseUrl: string | undefined,
): boolean {
  if (method !== 'POST' || !publicEditorActionPath.test(pathname) || !appBaseUrl) return false;
  let origin: string;
  try {
    origin = new URL(appBaseUrl).origin;
  } catch {
    return false;
  }
  return (
    headers.get('origin') === origin &&
    headers.get('sec-fetch-site') === 'same-origin' &&
    Boolean(headers.get('next-action'))
  );
}

export function publicEditorAllows(method: string, pathname: string): boolean {
  if (method !== 'GET' && method !== 'HEAD') return false;
  if (publicArchiveAllows(method, pathname)) return true;
  if (pathname === '/api/trips/stages') return true;
  const path = /^\/(?:fr|ar|ary)\/([^/]+)(?:\/([^/]+))?/.exec(pathname);
  if (!path || !publicBusinessModules.has(path[1]!)) {
    return /^\/clients\/[^/]+\/?$/.test(pathname);
  }
  if (path[1] === 'history' && path[2] === 'staging') return false;
  if (path[1] === 'configuration' && path[2] === 'finance') return false;
  return path[1] !== 'master-data' || publicMasterDataModules.has(path[2]!);
}
