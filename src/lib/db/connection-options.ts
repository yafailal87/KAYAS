import type pg from 'pg';

/** Hosted connections verify both the issuing CA and the hostname. pg's URL SSL parameters override its ssl object. */
export function databaseConnectionOptions(connectionString: string, verifyTls: boolean): pg.ClientConfig {
  if (!verifyTls) return { connectionString };

  const url = new URL(connectionString);
  for (const name of ['ssl', 'sslmode', 'sslcert', 'sslkey', 'sslrootcert', 'uselibpqcompat']) {
    url.searchParams.delete(name);
  }
  const ca = process.env.KAYAS_DATABASE_CA?.replaceAll('\\n', '\n');
  return {
    connectionString: url.href,
    ssl: { rejectUnauthorized: true, ...(ca ? { ca } : {}) },
    connectionTimeoutMillis: 10_000,
  };
}

export function hostedDatabaseTls() {
  return process.env.VERCEL === '1' || process.env.KAYAS_DATABASE_TLS === 'true';
}
