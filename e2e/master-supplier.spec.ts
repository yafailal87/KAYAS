import { expect, test } from '@playwright/test';
import { E2E_MD, loginAndEnrol, goNav } from './fixtures';

test.describe.configure({ mode: 'serial' });

const name = `Fournisseur E2E ${Date.now()}`;

test('office creates and edits a supplier in its detail modal; an app_admin archives it', async ({
  page,
  browser,
}) => {
  await loginAndEnrol(page, 'fr', E2E_MD.supplierOffice.email);
  await goNav(page, 'suppliers-link');
  await expect(page).toHaveURL('/fr/master-data/suppliers');
  await page.getByTestId('supplier-add').click();
  const form = page.getByTestId('supplier-new');
  await form.locator('input[name=name]').fill(name);
  await form.locator('select[name=category]').selectOption('cement');
  await form.locator('button[type=submit]').click();
  await expect(page.getByTestId('supplier-message')).toHaveText('Enregistré.');
  const row = page.getByTestId(`supplier-${name}`);
  await expect(row).toContainText('FRN-');
  const record = row.getByRole('button', { name });
  await record.click();
  const detail = page.getByRole('dialog', { name });
  await expect(detail).toBeVisible();
  await expect(detail.getByTestId('supplier-archive')).toHaveCount(0);
  await detail.getByTestId('supplier-edit').click();
  const edit = detail.getByTestId('supplier-edit-form');
  await edit.getByTestId('supplier-lead-time').fill('7');
  await edit.locator('button[type=submit]').click();
  await expect(detail.getByTestId('supplier-message')).toHaveText('Enregistré.');
  await expect(detail.locator('dd').filter({ hasText: /^7$/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(detail).toHaveCount(0);
  await expect(record).toBeFocused();

  const app_admin = await browser.newPage();
  await loginAndEnrol(app_admin, 'fr', E2E_MD.supplierAdmin.email);
  await goNav(app_admin, 'suppliers-link');
  const adminRow = app_admin.getByTestId(`supplier-${name}`);
  await adminRow.getByRole('cell', { name: 'Ciment' }).click();
  const adminDetail = app_admin.getByRole('dialog', { name });
  await adminDetail.getByTestId('supplier-archive').click();
  await expect(adminDetail.getByTestId('supplier-edit')).toHaveCount(0);
  await app_admin.keyboard.press('Escape');
  await expect(adminRow.getByTestId('supplier-archived')).toBeVisible();
  await app_admin.close();
});
