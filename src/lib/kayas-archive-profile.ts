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
