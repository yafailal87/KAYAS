import { describe, expect, it } from 'vitest';
import { clientLoginDestination, clientsHref, matchClientsPath } from './client-paths';

describe('Clients URLs', () => {
  it('uses the unprefixed French path and keeps Arabic and Darija prefixes', () => {
    expect(clientsHref('fr')).toBe('/clients');
    expect(clientsHref('fr', '42')).toBe('/clients/42');
    expect(clientsHref('ar', '42')).toBe('/ar/clients/42');
    expect(clientsHref('ary')).toBe('/ary/clients');
  });

  it('recognises old bookmarks without matching unrelated routes', () => {
    expect(matchClientsPath('/ar/master-data/clients/42')).toMatchObject({
      locale: 'ar',
      id: '42',
      legacy: true,
    });
    expect(matchClientsPath('/clients/42')).toMatchObject({
      locale: 'fr',
      id: '42',
      unprefixed: true,
    });
    expect(matchClientsPath('/fr/master-data/suppliers')).toBeUndefined();
    expect(matchClientsPath('/clients/42/edit')).toBeUndefined();
  });

  it('keeps the list or detail as the demo sign-in destination', () => {
    expect(clientLoginDestination('/clients?source=bookmark', 'fr')).toBe('/clients?source=bookmark');
    expect(clientLoginDestination('/ar/clients/42', 'ar')).toBe('/ar/clients/42');
  });

  it.each([
    'https://example.org/clients',
    '//example.org/clients',
    '////',
    '/\\example.org/clients',
    '/fr/orders',
    '/clients/../../admin',
  ])('rejects a demo sign-in destination outside Clients: %s', (value) => {
    expect(clientLoginDestination(value, 'fr')).toBeUndefined();
  });
});
