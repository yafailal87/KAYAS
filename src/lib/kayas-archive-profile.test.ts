import { describe, expect, it } from 'vitest';
import {
  isPublicEditorMutation,
  kayasPublicArchiveEnabled,
  kayasPublicEditorEnabled,
  publicArchiveAllows,
  publicEditorAllows,
} from './kayas-archive-profile';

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

describe('hosted public editor', () => {
  const profile = {
    VERCEL: '1',
    VERCEL_ENV: 'production',
    NODE_ENV: 'production',
    APP_ENV: 'production',
    REAL_DATA: 'true',
    FIRST_BOOT: 'false',
    KAYAS_PUBLIC_EDITOR: 'true',
  };

  it('requires distinct real-data production opt-in', () => {
    expect(kayasPublicEditorEnabled(profile)).toBe(true);
    expect(kayasPublicEditorEnabled({ ...profile, FIRST_BOOT: undefined })).toBe(false);
    expect(kayasPublicEditorEnabled({ ...profile, VERCEL_ENV: 'preview' })).toBe(false);
    expect(kayasPublicEditorEnabled({ ...profile, KAYAS_PUBLIC_ARCHIVE: 'true' })).toBe(false);
  });

  it('consults CRM screens while keeping account and generic APIs outside the public profile', () => {
    for (const path of ['/', '/clients', '/ar/invoices', '/fr/master-data/suppliers', '/fr/finance']) {
      expect(publicEditorAllows('GET', path)).toBe(true);
      expect(publicEditorAllows('POST', path)).toBe(false);
    }
    for (const path of [
      '/fr/login',
      '/fr/security',
      '/fr/admin/users',
      '/fr/history/staging',
      '/fr/configuration/finance',
      '/api/auth/get-session',
      '/api/finance',
      '/api/attachments/stage',
      '/fr/master-data/admin',
      '/api/auth/session.json',
    ]) {
      expect(publicEditorAllows('GET', path)).toBe(false);
    }
  });

  it('admits only native actions on approved paths with same-origin browser headers', () => {
    const origin = 'https://crm.example';
    const headers = new Headers({ origin, 'sec-fetch-site': 'same-origin', 'next-action': 'action-id' });
    for (const path of ['/clients', '/ar/clients/123', '/fr/master-data/suppliers', '/fr/quotes/new']) {
      expect(isPublicEditorMutation('POST', path, headers, origin)).toBe(true);
      expect(isPublicEditorMutation('GET', path, headers, origin)).toBe(false);
    }
    expect(isPublicEditorMutation('POST', '/fr/invoices', headers, origin)).toBe(false);
    expect(isPublicEditorMutation('POST', '/clients', headers, 'invalid')).toBe(false);
    expect(isPublicEditorMutation('POST', '/clients', headers, 'https://other.example')).toBe(false);
    headers.delete('next-action');
    expect(isPublicEditorMutation('POST', '/clients', headers, origin)).toBe(false);
  });
});
