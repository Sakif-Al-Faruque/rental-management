import { test, expect } from '../support/fixtures.js';
import { tc, details } from '../support/testcases.js';
import { ADMIN } from '../support/env.js';
import { expectPdf } from '../support/files.js';
import { monthName, thisMonth } from '../support/dates.js';
import { profitOf70k } from '../support/scenarios.js';

test.describe('Withdraw profit', () => {
  test.beforeEach(async ({ api }) => {
    await api.reset();
  });

  test(tc('TC-051'), details('TC-051'), async ({ app, api }) => {
    await profitOf70k(api);
    await app.loginAs(ADMIN, 'dashboard');
    await app.dashboard.goto();
    const win = await app.dashboard.openWithdraw();
    await app.field('Amount to withdraw', win).fill('20000');
    const invoice = await app.download(() => win.getByRole('button', { name: 'Withdraw', exact: true }).click());
    await expectPdf(invoice, /^withdrawal-invoice-.+\.pdf$/);
    await expect(win).toBeHidden();
    await expect(app.dashboard.ringDigits).toHaveText('৳50,000');
    await expect(app.dashboard.ringNote).toContainText('৳20,000 withdrawn, counted as an expense');
    await app.expenses.goto();
    await expect(app.expenses.row('Profit withdrawal').locator('td[data-label="Category"]')).toHaveText('Withdrawal');
    await expect(app.expenses.row('Profit withdrawal').locator('td[data-label="Amount"]')).toHaveText('৳20,000');
  });

  test(tc('TC-052'), details('TC-052'), async ({ app, api }) => {
    await profitOf70k(api);
    await api.expense({ category: 'withdrawal', amount: 20000, description: 'Profit withdrawal' }); // profit now 50,000
    await app.loginAs(ADMIN, 'dashboard');
    await app.dashboard.goto();
    await expect(app.dashboard.ringDigits).toHaveText('৳50,000');
    const win = await app.dashboard.openWithdraw();
    await expect(win).toContainText('(at most ৳50,000)');
    const amount = app.field('Amount to withdraw', win);
    await amount.fill('60000');
    await win.getByRole('button', { name: 'Withdraw', exact: true }).click();
    await expect(win).toBeVisible(); // not saved
    expect(await amount.evaluate((el) => el.validity.rangeOverflow)).toBe(true);
    await win.getByRole('button', { name: 'Cancel' }).click();
    await expect(app.dashboard.ringDigits).toHaveText('৳50,000');
  });

  test(tc('TC-053'), details('TC-053'), async ({ app, api }) => {
    const p = await api.property({ name: 'Small Flat', rent: 20000, tenant: true });
    await api.collectAndReceive(p.id, 20000);
    await api.confirmedExpense({ propertyId: p.id, amount: 30000, description: 'New pump' });
    await app.loginAs(ADMIN, 'dashboard');
    await app.dashboard.goto();
    await expect(app.dashboard.ringButton).toBeDisabled();
    await expect(app.dashboard.ringButton).toHaveAccessibleName(/Withdrawal is possible only with a profit\.$/);
    await expect(app.dashboard.ringNote).toContainText('Withdrawal is possible only with a profit');
  });

  test(tc('TC-054'), details('TC-054'), async ({ app, api }) => {
    await profitOf70k(api);
    await api.expense({ category: 'withdrawal', amount: 20000, description: 'Profit withdrawal' });
    await app.loginAs(ADMIN, 'expenses');
    await expect(app.expenses.row('Profit withdrawal')).toBeVisible();
    await expect(app.expenses.rowButton('Profit withdrawal', 'Modify')).toHaveCount(0);
    await expect(app.expenses.rowButton('Profit withdrawal', 'Delete')).toBeVisible();
    await expect(app.expenses.rowButton('Profit withdrawal', 'Invoice')).toBeVisible();
    // Other expenses can be modified
    await expect(app.expenses.rowButton('Roof repair', 'Modify')).toBeVisible();
  });

  test(tc('TC-121'), details('TC-121'), async ({ app, api }) => {
    await profitOf70k(api);
    await app.loginAs(ADMIN, 'dashboard');
    await app.dashboard.goto();
    const win = await app.dashboard.openWithdraw();
    await expect(win).toContainText(`Profit in ${monthName(thisMonth())}: ৳70,000`);
    await app.field('Amount to withdraw', win).fill('20000');
    await expect(win.getByRole('status')).toHaveText(`After this, ${monthName(thisMonth())} shows a profit of ৳50,000.`);
    await win.getByRole('button', { name: 'Cancel' }).click();
  });
});
