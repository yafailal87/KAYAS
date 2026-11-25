import { describe, expect, it } from 'vitest';
import { kayasPublicArchiveEnabled, publicArchiveAllows } from './kayas-archive-profile';

describe('hosted public archive', () => {
  const approved = {
    KAYAS_PUBLIC_ARCHIVE: 'true',
    REAL_DATA: 'true',
    VERCEL: '1',
    VERCEL_ENV: 'production',
    NODE_ENV: 'production',
    APP_ENV: 'production',
    FIRST_BOOT: 'false',
  };

  it('only opens the explicit real-data deployment after setup mode', () => {
    expect(kayasPublicArchiveEnabled(approved)).toBe(true);
    expect(kayasPublicArchiveEnabled({ ...approved, KAYAS_PUBLIC_ARCHIVE: undefined })).toBe(false);
    expect(kayasPublicArchiveEnabled({ ...approved, VERCEL_ENV: 'preview' })).toBe(false);
    expect(kayasPublicArchiveEnabled({ ...approved, VERCEL: undefined })).toBe(false);
    expect(kayasPublicArchiveEnabled({ ...approved, FIRST_BOOT: 'true' })).toBe(false);
  });

  it('allows public read routes only', () => {
    const document = '/fr/documents/originals/42a9db06-b4b4-4e35-8fb9-0aa3693b330d';
    for (const path of [
      '/',
      '/fr',
      '/ary',
      '/clients',
      '/ar/clients',
      '/fr/master-data/clients',
      document,
      '/api/health/ready',
    ]) {
      expect(publicArchiveAllows('GET', path)).toBe(true);
      expect(publicArchiveAllows('HEAD', path)).toBe(true);
      expect(publicArchiveAllows('POST', path)).toBe(false);
    }

    for (const path of [
      '/fr/login',
      '/fr/checklist',
      '/fr/admin/users',
      '/fr/finance',
      '/fr/invoices/create',
      '/clients/1',
      '/api/auth/get-session',
      '/api/cron/tick',
      '/api/field/approve.pdf',
      '/fr/documents/originals/not-a-uuid',
      '/fr/documents/other/42a9db06-b4b4-4e35-8fb9-0aa3693b330d',
    ])
      expect(publicArchiveAllows('GET', path)).toBe(false);
  });
});
