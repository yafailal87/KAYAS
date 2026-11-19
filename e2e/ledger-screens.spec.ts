import { expect, test } from '@playwright/test';
import { loginOwner } from './fixtures';
import { checkScreen, watch } from './screen-check';

// ledger L25 (AC-MD-09 style): every ledger and operations screen, in fr (ltr) and ar (rtl), on a phone and a desktop width:
// right direction, no horizontal overflow, no missing translation, no CSP violation, Latin codes and numbers left-to-right.
const SCREENS = [
  '',
  'quotes',
  'quotes/new',
  'orders',
  'orders/chain',
  'orders/new',
  'invoices',
  'invoices/new',
  'invoices/queue',
  'avoirs',
  'search',
  'supplier-invoices',
  'supplier-invoices/new',
  'purchases',
  'purchases/new',
  'deadlines',
  'accounting',
  'company',
  'instruments',
  'payments/new',
  'cash',
  'accounts',
  'statements',
  'opening',
  'loads',
  'dispatch?date=2099-03-02',
  'stock',
  'receipts',
] as const;

test('normal refresh uses the current invoice stylesheet with the driver worker active', async ({ page }) => {
  await loginOwner(page, 'fr');
  await page.goto('/fr/driver');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  await page.goto('/fr/invoices');
  const summary = page.getByTestId('module-summary');
  await expect(summary).toHaveCSS('display', 'grid');

  const prepared = await page.evaluate(async () => {
    const stylesheet = [...document.styleSheets].find(
      (sheet) => sheet.href && [...sheet.cssRules].some((rule) => rule.cssText.includes('.module-summary')),
    );
    const names = (await caches.keys()).filter((name) => name.startsWith('bb-field-'));
    if (!stylesheet?.href || !names.length || !navigator.serviceWorker.controller) return false;
    for (const name of names) {
      const cache = await caches.open(name);
      await cache.put(
        stylesheet.href,
        new Response('.module-summary { display: block !important; }', {
          headers: { 'Content-Type': 'text/css' },
        }),
      );
    }
    return true;
  });
  expect(prepared).toBe(true);

  await page.reload();
  await expect(summary).toHaveCSS('display', 'grid');
});

for (const locale of ['fr', 'ar'] as const) {
  test(`every ledger and operations screen renders correctly in ${locale}`, async ({ page }) => {
    const problems = watch(page);
    await loginOwner(page, locale);

    for (const screen of SCREENS) {
      await page.goto(`/${locale}/${screen}`);
      await page.waitForLoadState('networkidle');
      await checkScreen(page, locale, screen);
    }

    for (const list of ['quotes', 'orders', 'invoices', 'purchases', 'supplier-invoices'] as const) {
      await page.goto(`/${locale}/${list}`);
      const first = page.locator('table [data-record-trigger]').first();
      if ((await first.count()) === 0) continue;
      await first.click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await checkScreen(page, locale, `${list}-detail`);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }

    await page.goto(`/${locale}/loads`);
    const delivery = page.locator('table a[href*="/deliveries/"]').first();
    if ((await delivery.count()) > 0) {
      await delivery.click();
      await checkScreen(page, locale, 'loads-detail');
    }
    expect(problems).toEqual([]);
  });
}
