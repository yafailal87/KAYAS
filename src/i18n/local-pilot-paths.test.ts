import { describe, expect, it } from 'vitest';
import { localPilotLoginDestination } from './local-pilot-paths';

describe('local pilot login destination', () => {
  it.each([
    ['fr', '/fr'],
    ['fr', '/fr/orders?status=planned&plant=first&plant=second'],
    ['fr', '/fr/finance/accounting?name=Caf%C3%A9+du+port'],
    ['fr', '/clients/example?tab=bl'],
    ['ar', '/ar/purchases?from=2026-10-01'],
    ['ary', '/ary/clients/example?tab=payments'],
  ])('preserves the %s screen %s', (locale, path) => {
    expect(localPilotLoginDestination(path, locale)).toBe(path);
  });

  it('keeps the filters while removing the internal navigation parameter', () => {
    expect(localPilotLoginDestination('/fr/orders?sort=recent&_rsc=abc&filter=B25', 'fr')).toBe(
      '/fr/orders?sort=recent&filter=B25',
    );
  });

  it.each([
    'https://example.test/path',
    'http://localhost:3000/fr/orders',
    '//example.test/fr/orders',
    '/\\example.test/fr/orders',
    '/%2fexample.test/fr/orders',
    '/fr/%5c%5cexample.test',
    '/fr/orders/../login',
    '/fr/%2e%2e/api',
    '/fr/login',
    '/fr/enrol',
    '/fr/driver',
    '/ar/orders',
    '/fr-other/orders',
    '/api/local-role',
    '/fr/orders#fragment',
  ])('rejects the redirect %s', (path) => {
    expect(localPilotLoginDestination(path, 'fr')).toBeUndefined();
  });
});
