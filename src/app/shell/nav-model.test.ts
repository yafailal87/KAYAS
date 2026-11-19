import { describe, expect, it } from 'vitest';
import { buildConfigurationSections, buildNav } from './nav-model';

const t = (key: string) => key;
const allFeatures = { cancellations: true, documents: true, finance: true };
const links = (role: Parameters<typeof buildNav>[0]) =>
  buildNav(role, 'fr', t).flatMap((g) => g.links.map((l) => l.href.replace('/fr', '') || '/'));

describe('sidebar navigation by role', () => {
  it('the owner sees every page', () => {
    expect(links('owner')).toEqual(
      expect.arrayContaining([
        '/',
        '/clients',
        '/master-data/suppliers',
        '/admin/users',
        '/parameters',
        '/checklist',
      ]),
    );
  });

  it('office sees sales and purchases pages, not administration of users, parameters or the checklist', () => {
    const office = links('office');
    expect(office).toEqual(expect.arrayContaining(['/clients', '/master-data/suppliers', '/historique']));
    expect(office).not.toContain('/admin/users');
    expect(office).not.toContain('/parameters');
    expect(office).not.toContain('/checklist');
  });

  it('plant sees no client, supplier or price page, and the empty groups disappear', () => {
    const plant = links('plant');
    for (const hidden of [
      '/clients',
      '/master-data/suppliers',
      '/master-data/selling-prices',
      '/master-data/purchase-prices',
    ]) {
      expect(plant).not.toContain(hidden);
    }
    expect(plant).toEqual(expect.arrayContaining(['/master-data/recettes', '/master-data/trucks']));
    const groups = buildNav('plant', 'fr', t).map((g) => g.id);
    const sales = buildNav('plant', 'fr', t).find((g) => g.id === 'sales');
    expect(sales?.links.map((l) => l.href)).toEqual(['/fr/orders/chain', '/fr/documents', '/fr/disclosures']);
    expect(sales?.folders?.map(({ id }) => id)).toEqual(['quotesAndOrders', 'documentsAndApprovals']);
    expect(groups).not.toContain('purchases');
  });

  it('uses the short French client route', () => {
    expect(buildNav('owner', 'fr', t).flatMap((group) => group.links)).toContainEqual(
      expect.objectContaining({ testId: 'clients-link', href: '/clients' }),
    );
  });

  it('groups sales, purchases and production links in order and leaves shortcuts at the top level', () => {
    const groups = buildNav('owner', 'fr', t, allFeatures);
    const groupedLinks = (id: 'sales' | 'purchases' | 'production') =>
      groups.find((group) => group.id === id)?.folders?.map(({ id, linkIds }) => [id, linkIds]);

    expect(groupedLinks('sales')).toEqual([
      ['quotesAndOrders', ['quotes-link', 'quotes-new-link', 'orders-new-link', 'order-chain-link']],
      ['billingAndCollections', ['invoice-queue-link', 'invoices-new-link', 'payments-new-link']],
      ['documentsAndApprovals', ['documents-link', 'document-requests-link', 'approvals-link']],
    ]);
    expect(groupedLinks('purchases')).toEqual([
      ['suppliersAndPurchases', ['suppliers-link', 'purchases-link', 'purchases-new-link']],
      ['supplierBilling', ['supplier-invoices-link', 'supplier-invoices-new-link']],
      ['expensesAndPayments', ['charges-link', 'payment-requests-link']],
    ]);
    expect(groupedLinks('production')).toEqual([
      ['planningAndDeliveries', ['dispatch-link', 'loads-link', 'trips-link']],
      [
        'stockAndSupply',
        ['stock-link', 'stock-projection-link', 'reorders-link', 'receipts-link', 'transfers-link'],
      ],
      ['fleetAndFuel', ['trucks-link', 'pumps-link', 'pump-check-link', 'fuel-link']],
      ['incidentsAndFeedback', ['anomalies-link', 'cancellations-link', 'emergencies-link', 'surveys-link']],
      ['reportingAndClose', ['consumption-report-link', 'day-close-link']],
    ]);

    const sales = groups.find(({ id }) => id === 'sales');
    const folderLinkIds = new Set(sales?.folders?.flatMap(({ linkIds }) => linkIds));
    expect(
      sales?.links.filter(({ testId }) => !folderLinkIds.has(testId)).map(({ testId }) => testId),
    ).toEqual(['clients-link', 'orders-link', 'analytics-link']);

    const office = buildNav('office_sales', 'fr', t, allFeatures);
    const officeFolders = office.flatMap(({ folders }) => folders ?? []);
    expect(officeFolders.find(({ id }) => id === 'documentsAndApprovals')?.linkIds).toContain(
      'disclosures-link',
    );
    expect(officeFolders.find(({ id }) => id === 'planningAndDeliveries')?.linkIds).toContain(
      'dispatch-office-link',
    );
  });

  it('lists the treasury pages in four ordered folders and retains the invoices shortcut', () => {
    const finance = buildNav('owner', 'fr', t, allFeatures).find(({ id }) => id === 'finance');
    expect(
      finance?.folders?.map(({ id, linkIds }) => [
        id,
        linkIds.map((testId) => finance.links.find((link) => link.testId === testId)?.href),
      ]),
    ).toEqual([
      ['financialPosition', ['/fr/cash', '/fr/accounts', '/fr/forecast', '/fr/finance']],
      ['payments', ['/fr/instruments', '/fr/avoirs', '/fr/aging', '/fr/reminders']],
      ['accounting', ['/fr/statements', '/fr/finance/accounting', '/fr/accounting', '/fr/opening']],
      ['obligations', ['/fr/deadlines']],
    ]);
    expect(finance?.links.map(({ testId }) => testId)).toContain('invoices-link');
  });

  it('keeps the optional finance workspace and Excel export subject to their existing access rules', () => {
    const financeFolders = (role: Parameters<typeof buildNav>[0], features = allFeatures) =>
      buildNav(role, 'fr', t, features).find(({ id }) => id === 'finance')?.folders ?? [];
    const linkIds = financeFolders('accountant').flatMap((folder) => folder.linkIds);
    expect(linkIds).toContain('finance-accounting-link');
    expect(linkIds).not.toContain('finance-link');
    expect(financeFolders('driver')).toEqual([]);
    const disabled = financeFolders('owner', { ...allFeatures, finance: false }).flatMap(
      (folder) => folder.linkIds,
    );
    expect(disabled).not.toContain('finance-link');
    expect(disabled).not.toContain('finance-accounting-link');
  });

  it('shows the configuration catalogue in one sidebar group and keeps operational links in their modules', () => {
    const groups = buildNav('owner', 'fr', t, allFeatures);
    const sections = buildConfigurationSections('owner', 'fr', t, allFeatures);
    expect(sections.map(({ id }) => id)).toEqual(['concrete', 'pricing', 'references', 'rules', 'billing']);
    const settings = sections.flatMap(({ links }) => links);
    const configuration = groups.find(({ id }) => id === 'configuration');
    expect(configuration?.folders?.map(({ id }) => id)).toEqual(sections.map(({ id }) => id));
    expect(configuration?.links).toEqual([
      { href: '/fr/configuration', label: 'configuration.overview', testId: 'configuration-link' },
      ...settings,
    ]);
    const otherLinks = groups.filter(({ id }) => id !== 'configuration').flatMap(({ links }) => links);
    expect(otherLinks.some(({ href }) => settings.some((link) => link.href === href))).toBe(false);
    expect(groups.find(({ id }) => id === 'production')?.links.map(({ testId }) => testId)).toEqual(
      expect.arrayContaining(['stock-link', 'cancellations-link']),
    );
    expect(groups.find(({ id }) => id === 'sales')?.links.map(({ testId }) => testId)).toContain(
      'document-requests-link',
    );
  });

  it('filters settings by feature flags and the original screen permissions', () => {
    const settings = (role: Parameters<typeof buildNav>[0], features = allFeatures) =>
      buildConfigurationSections(role, 'fr', t, features).flatMap(({ links }) =>
        links.map((link) => link.testId),
      );
    const withoutFeatures = settings('owner', { cancellations: false, documents: false, finance: false });
    for (const link of ['invoice-settings-link', 'cancellation-settings-link', 'finance-settings-link']) {
      expect(withoutFeatures).not.toContain(link);
    }
    expect(settings('plant_manager')).toContain('recettes-link');
    expect(settings('plant_manager')).not.toContain('selling-prices-link');
    expect(settings('plant_manager')).not.toContain('stock-settings-link');
    expect(settings('accountant')).toContain('invoice-settings-link');
    expect(settings('accountant')).not.toContain('finance-settings-link');
    expect(settings('driver')).toEqual([]);
  });

  it('prefixes Arabic links with the locale', () => {
    for (const g of buildNav('owner', 'ar', t))
      for (const l of g.links) expect(l.href.startsWith('/ar')).toBe(true);
  });
});
