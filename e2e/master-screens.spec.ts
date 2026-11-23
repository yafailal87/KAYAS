import { expect, test } from '@playwright/test';
import { loginOwner } from './fixtures';
import { checkScreen, watch } from './screen-check';

// T16 / AC-MD-09: every master-data screen, in fr (ltr) and ar (rtl), on a phone and a desktop width: right direction,
// no horizontal overflow, no missing translation (a missing key renders as its path), no CSP violation, Latin codes
// kept left-to-right inside Arabic text. A full-page screenshot of each is attached to the report.
const SCREENS = [
  'zones',
  'clients',
  'suppliers',
  'components',
  'concrete-types',
  'recettes',
  'purchase-prices',
  'selling-prices',
  'trucks',
] as const;
for (const locale of ['fr', 'ar'] as const) {
  test(`every master-data screen renders correctly in ${locale}`, async ({ page }) => {
    const problems = watch(page);
    // Only the owner reaches the price screens (DECISIONS 81), so the owner walks every master-data screen.
    await loginOwner(page, locale);

    for (const screen of SCREENS) {
      await page.goto(`/${locale}/master-data/${screen}`);
      await page.waitForLoadState('networkidle');
      if (screen === 'clients' || screen === 'suppliers') {
        const controls = page.locator('.page-header .record-list-controls');
        const create = controls.getByTestId(screen === 'clients' ? 'client-add' : 'supplier-add');
        await expect(controls.getByRole('searchbox')).toBeVisible();
        await expect(create).toBeVisible();
        await expect(create).toHaveAttribute('aria-label', /\S/);
        await expect(create).toHaveText('');
        await expect(
          page.locator('.page-header:has(.record-list-controls) + [data-testid="module-summary"]'),
        ).toBeVisible();
      }
      if (screen === 'clients') {
        const header = page.locator('.page-header');
        const ongoing = header.getByTestId('clients-filter-ongoing');
        const dormant = header.getByTestId('clients-filter-dormant');
        const overdue = header.getByTestId('clients-filter-overdue');
        await expect(page.getByTestId('client-revenue').first()).toContainText('MAD');
        await expect(page.getByTestId('client-remaining').first()).toContainText('MAD');
        const revenueSort = page.getByTestId('client-sort-revenue');
        await revenueSort.click();
        await expect(revenueSort.locator('..')).toHaveAttribute('aria-sort', 'descending');
        await revenueSort.click();
        await expect(revenueSort.locator('..')).toHaveAttribute('aria-sort', 'ascending');
        await ongoing.click();
        await expect(ongoing).toHaveAttribute('aria-pressed', 'true');
        await dormant.click();
        await expect(ongoing).toHaveAttribute('aria-pressed', 'false');
        await expect(dormant).toHaveAttribute('aria-pressed', 'true');
        await overdue.click();
        await expect(overdue).toHaveAttribute('aria-pressed', 'true');
        await expect(dormant).toHaveAttribute('aria-pressed', 'true');
        await dormant.click();
        await overdue.click();
      }
      await checkScreen(page, locale, screen);
    }

    // The client page, with its sites panel holding a long label and a long address (T4), and the seeded override.
    await page.goto(`/${locale}/master-data/clients`);
    await page.getByRole('link', { name: 'Entreprise Atlas BTP (fictif)' }).click();
    await expect(
      page.getByRole('dialog').getByRole('link', {
        name: locale === 'fr' ? 'Ouvrir la fiche complète' : 'فتح السجل الكامل',
        exact: true,
      }),
    ).toHaveCount(0);
    await page.getByTestId('client-tab-sites').click();
    await expect(page.getByTestId('sites')).toBeVisible();
    const label = `Chantier ${'très-long-'.repeat(6)}${Date.now()}`;
    await page.getByTestId('site-add').click();
    const site = page.getByTestId('site-new');
    await site.locator('input[name=label]').fill(label);
    await site
      .locator('input[name=address]')
      .fill(`${'avenue Mohammed V, immeuble 12, étage 3, '.repeat(3)}Tétouan`);
    await site.locator('button[type=submit]').click();
    await expect(page.getByTestId(`site-${label}`)).toBeVisible();
    await page.waitForLoadState('networkidle');
    await checkScreen(page, locale, 'client-detail');

    expect(problems).toEqual([]);
  });
}
