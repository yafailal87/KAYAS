import { mkdirSync } from 'node:fs';
import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { buildNav } from '../src/app/shell/nav-model';
import { E2E_BASE_URL, E2E_PASSWORD, E2E_TRAINING_URL, E2E_TRAINING_USER, loginOwner } from './fixtures';

// T8-D: the phone frame (390 and 522 px), fr and ar. Screenshots of FICTITIOUS data go to .logs/visual-checks (git-ignored).
const OUT = '.logs/visual-checks';
const WIDTHS = [390, 522] as const;
const LOCALES = ['fr', 'ar'] as const;
test.describe.configure({ mode: 'serial' });

const phone = (browser: import('@playwright/test').Browser, baseURL: string) =>
  browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, baseURL });

test.describe('owner', () => {
  let ctx: BrowserContext;
  let page: Page;
  test.beforeAll(async ({ browser }) => {
    mkdirSync(OUT, { recursive: true });
    ctx = await phone(browser, E2E_BASE_URL);
    page = await ctx.newPage();
    await loginOwner(page, 'fr');
  });
  test.afterAll(async () => ctx.close());

  for (const locale of LOCALES) {
    for (const width of WIDTHS) {
      test(`top category disclosures, ${locale}, ${width} px`, async () => {
        await page.setViewportSize({ width, height: 844 });
        await page.goto(`/${locale}`);
        await page.waitForLoadState('networkidle');
        const rtl = locale === 'ar';
        expect(await page.locator('html').getAttribute('dir')).toBe(rtl ? 'rtl' : 'ltr');
        await page.screenshot({ path: `${OUT}/phone-home-${locale}-${width}.png` });

        const nav = page.locator('.crm-top-navigation');
        const menu = nav.locator('.crm-top-navigation-popover');
        const sales = nav.getByTestId('top-category-sales');
        const purchases = nav.getByTestId('top-category-purchases');
        await expect(page.locator('#app-drawer, .sidebar')).toHaveCount(0);
        await expect(nav.getByTestId('top-category-dashboard')).toHaveAttribute('href', `/${locale}`);
        await expect(sales).toHaveAttribute('aria-expanded', 'false');
        await expect(purchases).toHaveAttribute('aria-expanded', 'false');
        await expect(menu).toHaveCount(0);

        await sales.click();
        await expect(sales).toHaveAttribute('aria-expanded', 'true');
        await expect(menu.getByTestId('top-nav-link-clients-link')).toBeVisible();
        await purchases.click();
        await expect(sales).toHaveAttribute('aria-expanded', 'false');
        await expect(purchases).toHaveAttribute('aria-expanded', 'true');
        await expect(menu.getByTestId('top-nav-link-suppliers-link')).toBeVisible();
        await page.screenshot({ path: `${OUT}/phone-top-menu-${locale}-${width}.png` });
        await purchases.click();
        await expect(menu).toHaveCount(0);

        await sales.focus();
        await sales.press('Enter');
        await expect(menu).toBeVisible();
        const small = await page.locator('.crm-top-navigation :is(button, a):visible').evaluateAll((els) =>
          els
            .map((el) => ({ id: el.getAttribute('data-testid'), r: el.getBoundingClientRect() }))
            .filter(({ r }) => r.width < 44 || r.height < 44)
            .map(({ id, r }) => `${id}:${Math.round(r.width)}x${Math.round(r.height)}`),
        );
        expect(small).toEqual([]);

        await page.keyboard.press('Escape');
        await expect(menu).toHaveCount(0);
        await expect(sales).toBeFocused();
      });
    }
  }

  test('current destination is marked and navigation search filters across categories', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/fr/master-data/clients');
    const sales = page.getByTestId('top-category-sales');
    await expect(sales).toHaveAttribute('data-current', 'true');
    await sales.click();
    const link = page.getByTestId('top-nav-link-clients-link');
    await expect(link).toHaveAttribute('aria-current', 'page');

    const search = page.getByTestId('top-navigation-search-button');
    await search.click();
    const box = page.getByTestId('top-navigation-search');
    const matches = page.getByTestId('top-navigation-results');
    await expect(box).toBeFocused();
    await expect(matches).toBeVisible();
    const allLinks = matches.getByRole('link');
    const total = await allLinks.count();
    expect(total).toBeGreaterThan(2);
    await box.fill('client');
    await expect(matches.getByRole('link', { name: 'Clients', exact: true })).toBeVisible();
    await expect.poll(() => allLinks.count()).toBeLessThan(total);
    await box.fill('zzzzzzzz');
    await expect(page.getByTestId('top-navigation-no-match')).toBeVisible();
    await box.fill('');
    await expect(allLinks).toHaveCount(total);
    await page.keyboard.press('Escape');
    await expect(box).toBeHidden();
    await expect(search).toBeFocused();
  });

  test('no main page scrolls sideways at 390 px (fr and ar)', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    const paths = [
      '',
      '/orders',
      '/invoices',
      '/stock',
      '/quotes',
      '/payments',
      '/deliveries',
      '/purchases',
      '/receipts',
      '/dispatch',
      '/trips',
      '/documents',
      '/documents/requests',
      '/credit-limits',
      '/approvals',
      '/cash',
      '/deadlines',
      '/instruments',
      '/statements',
      '/master-data/clients',
      '/master-data/suppliers',
      '/master-data/concrete-types',
      '/master-data/components',
      '/master-data/trucks',
      '/admin/users',
      '/alerts',
      '/notifications',
    ];
    const bad: string[] = [];
    for (const locale of LOCALES) {
      for (const path of paths) {
        await page.goto(`/${locale}${path}`);
        await page.waitForLoadState('load');
        const over = await page.evaluate(() => ({
          sw: document.documentElement.scrollWidth,
          iw: window.innerWidth,
        }));
        if (over.sw > over.iw) bad.push(`${locale}${path}: ${over.sw} > ${over.iw}`);
        if (path === '/orders' || path === '/invoices' || path === '/stock')
          await page.screenshot({ path: `${OUT}/phone-${path.slice(1)}-${locale}-390.png` });
      }
    }
    expect(bad).toEqual([]);
  });

  test('tables become cards on a phone and stay tables on a desktop; document numbers do not wrap', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/fr/master-data/concrete-types');
    const table = page.locator('table.data-table').first();
    await expect(table).toBeVisible();
    await expect(table).toHaveAttribute('data-mobile', 'cards');
    const row = table.locator('tbody tr').first();
    expect(await row.evaluate((el) => getComputedStyle(el).display)).toBe('block');
    expect(await table.locator('tbody td[data-label]:not([data-label=""])').count()).toBeGreaterThan(0);
    expect(
      await table.evaluate(
        (el) => (el.parentElement as HTMLElement).scrollWidth <= el.parentElement!.clientWidth + 1,
      ),
    ).toBe(true);
    await page.screenshot({ path: `${OUT}/phone-cards-fr-390.png` });
    await page.setViewportSize({ width: 1280, height: 800 });
    expect(await row.evaluate((el) => getComputedStyle(el).display)).toBe('table-row');
    // a code isolated left-to-right never wraps
    const wraps = await page.evaluate(() =>
      [...document.querySelectorAll('bdi[dir="ltr"]')].every(
        (b) => getComputedStyle(b).whiteSpace === 'nowrap',
      ),
    );
    expect(wraps).toBe(true);
  });

  test('touch targets: header and tab strip on a phone are at least 44 px', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/fr/master-data/clients');
    await page.waitForLoadState('networkidle');
    const small = await page.evaluate(() => {
      const out: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement>(
        '.crm-top-navigation :is(a, button), .workspace-dock :is(a, button)',
      )) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === 'hidden') continue;
        if (r.width < 44 || r.height < 44)
          out.push(
            `${el.getAttribute('data-testid') ?? el.tagName}:${Math.round(r.width)}x${Math.round(r.height)}`,
          );
      }
      return out;
    });
    expect(small).toEqual([]);
  });

  test('the top category strip reaches every category without squeezing labels (fr and ar)', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const locale of LOCALES) {
      await page.goto(`/${locale}/orders`);
      const strip = page.locator('.crm-top-categories');
      await expect(strip).toBeVisible();
      const categories = strip.locator('[data-nav-links]');
      const squeezed = await categories.evaluateAll((els) =>
        els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent),
      );
      expect(squeezed, 'tabs whose text overflows their box').toEqual([]);
      const overlaps = await categories.evaluateAll((els) => {
        const boxes = els.map((a) => a.getBoundingClientRect());
        return boxes.filter(
          (b, i) =>
            i > 0 && Math.abs(b.left - boxes[i - 1]!.left) < Math.min(b.width, boxes[i - 1]!.width) - 1,
        ).length;
      });
      expect(overlaps).toBe(0);
      await categories.last().scrollIntoViewIfNeeded();
      await expect(categories.last()).toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.screenshot({ path: `${OUT}/phone-subnav-${locale}-390.png` });
    }
  });

  test('branded 404 in French and Arabic', async () => {
    for (const locale of LOCALES) {
      const res = await page.goto(`/${locale}/cette-page-n-existe-pas`);
      expect(res?.status()).toBe(404);
      await expect(page.getByTestId('not-found-body')).toBeVisible();
      await expect(page.getByTestId('not-found-home')).toHaveAttribute('href', `/${locale}`);
      expect(await page.locator('html').getAttribute('dir')).toBe(locale === 'ar' ? 'rtl' : 'ltr');
      expect(
        await page
          .locator('header')
          .first()
          .evaluate((el) => getComputedStyle(el).backgroundColor),
      ).toBe('rgb(1, 89, 43)');
      await page.screenshot({ path: `${OUT}/phone-404-${locale}-390.png` });
    }
  });
});

test.describe('office_sales (training server)', () => {
  for (const locale of LOCALES) {
    for (const width of WIDTHS) {
      test(`sees only its allowed categories and links, ${locale}, ${width} px`, async ({ browser }) => {
        const ctx = await phone(browser, E2E_TRAINING_URL);
        const page = await ctx.newPage();
        await page.setViewportSize({ width, height: 844 });
        await page.goto(`/${locale}/login`);
        await page.fill('input[name=email]', E2E_TRAINING_USER.email);
        await page.fill('input[name=password]', E2E_PASSWORD);
        await page.click('button[type=submit]');
        await expect(page).toHaveURL(`${E2E_TRAINING_URL}/${locale}`);
        const expected = buildNav('office_sales', locale, (key) => key, {
          cancellations: true,
          documents: true,
          finance: false,
        });
        const categories = page.locator('.crm-top-navigation [data-nav-links]');
        await expect(categories).toHaveCount(expected.length);
        for (const group of expected) {
          await expect(page.getByTestId(`top-category-${group.id}`)).toHaveAttribute(
            'data-nav-links',
            group.links.map((link) => link.testId).join(' '),
          );
        }
        await page.getByTestId('top-navigation-search-button').click();
        const matches = page.getByTestId('top-navigation-results');
        await expect(matches).toBeVisible();
        const allowed = expected.flatMap((group) => group.links.map((link) => link.href)).sort();
        const shown = await matches
          .getByRole('link')
          .evaluateAll((els) => els.map((el) => el.getAttribute('href')).sort());
        expect(shown).toEqual(allowed);
        await page.screenshot({ path: `${OUT}/phone-top-menu-office-sales-${locale}-${width}.png` });
        await ctx.close();
      });
    }
  }
});
