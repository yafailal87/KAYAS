export function hostedKayasArchiveEnabled(source: Record<string, string | undefined> = process.env): boolean {
  return (
    source.VERCEL === '1' &&
    source.VERCEL_ENV === 'production' &&
    source.NODE_ENV === 'production' &&
    source.APP_ENV === 'production' &&
    source.REAL_DATA === 'true'
  );
}
