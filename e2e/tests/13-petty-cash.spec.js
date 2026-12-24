import { test, expect } from '../support/fixtures.js';
import { tc, details } from '../support/testcases.js';
import { ADMIN } from '../support/env.js';
import { thisMonth } from '../support/dates.js';

test.describe('Petty cash', () => {
  let flat;

  test.beforeEach(async ({ api }) => {
    await api.reset();
    flat = await api.property({ name: 'Lake View 3B', rent: 18000, tenant: true });
  });

  /** 15,000 petty cash, of which 3,800 was used: 11,200 left */
  async function used3800(api) {
    await api.addPettyCash(15000);
    const e = await api.expense({ propertyId: flat.id, amount: 3800, description: 'Deep clean', category: 'cleaning' });
    await api.confirmExpense(e.id, 3800, true);
  }

  test(tc('TC-067'), details('TC-067'), async ({ app }) => {
    await app.loginAs(ADMIN, 'expenses');
    await expect(app.cardValue('Petty cash')).toHaveText('৳0');
    await app.expenses.addPetty(15000);
    await expect(app.cardValue('Petty cash')).toHaveText('৳15,000');
    await expect(app.card('Petty cash')).toContainText('৳15,000 − ৳0 used');
  });

  test(tc('TC-068'), details('TC-068'), async ({ app, api }) => {
    await api.addPettyCash(15000);
    await api.expense({ propertyId: flat.id, amount: 3800, description: 'Deep clean', category: 'cleaning' });
    await app.loginAs(ADMIN, 'expenses');
    await app.expenses.rowButton('Deep clean', 'Cash').click();
    const win = app.expenses.previewWindow(true);
    await expect(win.locator('dd strong.good')).toHaveText('৳15,000'); // petty cash left
    await win.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(win).toBeHidden();
    await expect(app.expenses.status('Deep clean')).toHaveText('Confirmed');
    await expect(app.expenses.row('Deep clean').locator('.petty-note')).toHaveText('petty cash');
    await expect(app.cardValue('Petty cash')).toHaveText('৳11,200');
    await expect(app.card('Petty cash')).toContainText('৳15,000 − ৳3,800 used');
  });

  test(tc('TC-069'), details('TC-069'), async ({ app, api }) => {
    await used3800(api);
    await api.expense({ propertyId: flat.id, amount: 12000, description: 'New pump' });
    await app.loginAs(ADMIN, 'expenses');
    await app.expenses.rowButton('New pump', 'Cash').click();
    const win = app.expenses.previewWindow(true);
    await expect(win.getByRole('alert')).toHaveText('Not enough petty cash: ৳11,200 is left, but this expense is ৳12,000.');
    await expect(win.getByRole('button', { name: 'Confirm', exact: true })).toBeDisabled();
    // The server refuses it too
    const e = (await api.ok('GET', `/expenses?period=${thisMonth()}`)).find((x) => x.description === 'New pump');
    expect((await api.call('POST', `/expenses/${e.id}/decide`, { status: 'confirmed', amount: 12000, petty_cash: true })).status).toBeGreaterThanOrEqual(400);
  });

  test(tc('TC-070'), details('TC-070'), async ({ app, api }) => {
    await api.addPettyCash(15000);
    await api.category('Security', false);
    await api.expense({ propertyId: flat.id, amount: 5000, description: 'Night guard', category: 'Security' });
    await app.loginAs(ADMIN, 'expenses');
    await expect(app.expenses.rowButton('Night guard', 'Confirm')).toBeVisible();
    await expect(app.expenses.rowButton('Night guard', 'Cash')).toHaveCount(0);
  });

  test(tc('TC-071'), details('TC-071'), async ({ app, api }) => {
    await used3800(api);
    await app.loginAs(ADMIN, 'expenses');
    await expect(app.cardValue('Petty cash')).toHaveText('৳11,200');
    await app.expenses.addPettyCash.click();
    const win = app.page.getByRole('dialog', { name: /^Add petty cash for / });
    await app.field('Amount to add', win).fill('5000');
    await expect(win).toContainText('৳11,200 left + ৳5,000 = ৳16,200 petty cash');
    await win.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(win).toBeHidden();
    await expect(app.cardValue('Petty cash')).toHaveText('৳16,200');
    await expect(app.card('Petty cash')).toContainText('৳16,200 − ৳0 used');
  });

  test(tc('TC-127'), details('TC-127'), async ({ app }) => {
    await app.loginAs(ADMIN, 'expenses');
    await app.expenses.addPettyCash.click();
    const win = app.page.getByRole('dialog', { name: /^Add petty cash for / });
    await expect(win.getByRole('button', { name: 'Add', exact: true })).toBeDisabled();
    await app.field('Amount to add', win).fill('0');
    await expect(win.getByRole('button', { name: 'Add', exact: true })).toBeDisabled();
    await app.field('Amount to add', win).fill('100');
    await expect(win.getByRole('button', { name: 'Add', exact: true })).toBeEnabled();
  });

  test(tc('TC-128'), details('TC-128'), async ({ app, api }) => {
    await used3800(api);
    await app.loginAs(ADMIN, 'pnl');
    await expect(app.pnl.cell('Used petty cash', thisMonth())).toHaveText('৳3,800');
  });
});
