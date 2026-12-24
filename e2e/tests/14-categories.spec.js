import { test, expect } from '../support/fixtures.js';
import { tc, details } from '../support/testcases.js';
import { ADMIN } from '../support/env.js';

test.describe('Expense categories', () => {
  test.beforeEach(async ({ api }) => {
    await api.reset();
  });

  async function addCategory(app, name, pettyCash = true) {
    await app.expenses.addCategoryButton.click();
    const win = app.expenses.categoryWindow();
    await app.field('Category name', win).fill(name);
    const box = win.getByRole('checkbox');
    if ((await box.isChecked()) !== pettyCash) await box.click();
    await win.getByRole('button', { name: 'Add category' }).click();
    return win;
  }

  test(tc('TC-072'), details('TC-072'), async ({ app }) => {
    await app.loginAs(ADMIN, 'expenses');
    const win = await addCategory(app, 'Security', false);
    await expect(win).toBeHidden();
    await app.expenses.requestButton.click();
    const options = app.field('Category', app.expenses.expenseForm()).locator('option');
    await expect(options.filter({ hasText: /^Security$/ })).toHaveCount(1);
  });

  test(tc('TC-073'), details('TC-073'), async ({ app, api }) => {
    await api.confirmedExpense({ amount: 1800, description: 'Old tap', category: 'repair' });
    await app.loginAs(ADMIN, 'expenses');
    await expect(app.expenses.row('Old tap').locator('td[data-label="Category"]')).toHaveText('Repair');
    await app.expenses.addCategoryButton.click();
    const win = app.expenses.categoryWindow();
    await win.locator('.category-item', { hasText: /^Repair/ }).click();
    await expect(win).toHaveAccessibleName('Edit expense category');
    await app.field('Category name', win).fill('Repairs');
    await expect(win).toContainText('Its expenses get the new name too.');
    await win.getByRole('button', { name: 'Save changes' }).click();
    await expect(win).toBeHidden();
    await expect(app.expenses.row('Old tap').locator('td[data-label="Category"]')).toHaveText('Repairs');
  });

  test(tc('TC-074'), details('TC-074'), async ({ app }) => {
    await app.loginAs(ADMIN, 'expenses');
    await app.expenses.addCategoryButton.click();
    const win = app.expenses.categoryWindow();
    const withdrawal = win.locator('.category-item.built-in');
    await expect(withdrawal).toContainText('Withdrawal');
    await expect(withdrawal).toContainText("built in · can't be edited");
    await expect(win.getByRole('button', { name: /^Withdrawal/ })).toHaveCount(0);
  });

  test(tc('TC-129'), details('TC-129'), async ({ app, api }) => {
    await api.category('Security', false);
    await app.loginAs(ADMIN, 'expenses');
    const win = await addCategory(app, 'security');
    await expect(win.getByRole('alert')).toHaveText('This category already exists');
    await expect(win).toBeVisible();
  });

  test(tc('TC-130'), details('TC-130'), async ({ app, api }) => {
    await api.addPettyCash(5000);
    await app.loginAs(ADMIN, 'expenses');
    await expect(await addCategory(app, 'Plumbing', true)).toBeHidden();
    await app.expenses.requestExpense({ description: 'Pipe fix', category: 'Plumbing', amount: 1200 });
    await expect(app.expenses.rowButton('Pipe fix', 'Cash')).toBeVisible();
    await expect(app.expenses.row('Pipe fix').locator('td[data-label="Category"]')).toHaveText('Plumbing');
  });
});
