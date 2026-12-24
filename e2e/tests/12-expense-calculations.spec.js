import { test, expect } from '../support/fixtures.js';
import { tc, details } from '../support/testcases.js';
import { ADMIN } from '../support/env.js';
import { firstOf, shiftMonth, thisMonth } from '../support/dates.js';

test.describe('Expense calculations', () => {
  let flat;

  test.beforeEach(async ({ api }) => {
    await api.reset();
    flat = await api.property({ name: 'Lake View 3B', rent: 29500, tenant: true });
  });

  test(tc('TC-061'), details('TC-061'), async ({ app, api }) => {
    await api.confirmedExpense({ propertyId: flat.id, amount: 6000, description: 'Paint' });
    await api.confirmedExpense({ amount: 4000, description: 'Stairs', category: 'cleaning' });
    await api.expense({ propertyId: flat.id, amount: 4000, description: 'Wiring' });
    await app.loginAs(ADMIN, 'expenses');
    await expect(app.cardValue('Total expenses')).toHaveText('৳10,000');
    await expect(app.card('Total expenses')).toContainText('৳4,000 more not confirmed yet');
    await expect(app.cardValue('Remaining expenses')).toHaveText('৳4,000');
  });

  test(tc('TC-062'), details('TC-062'), async ({ app, api }) => {
    await api.confirmedExpense({ propertyId: flat.id, amount: 10000, description: 'Paint' });
    await api.addPettyCash(15000);
    await app.loginAs(ADMIN, 'expenses');
    await expect(app.cardValue('Exceeded amount')).toHaveText('-৳5,000');
    await expect(app.cardValue('Exceeded amount')).toHaveClass(/good/);
    await expect(app.card('Exceeded amount')).toContainText('petty cash not used up');
  });

  test(tc('TC-063'), details('TC-063'), async ({ app, api }) => {
    await api.confirmedExpense({ propertyId: flat.id, amount: 20000, description: 'New pump' });
    await api.addPettyCash(15000);
    await app.loginAs(ADMIN, 'expenses');
    await expect(app.cardValue('Exceeded amount')).toHaveText('৳5,000');
    await expect(app.cardValue('Exceeded amount')).toHaveClass(/bad/);
    await expect(app.card('Exceeded amount')).toContainText('total expenses − petty cash');
  });

  test(tc('TC-064'), details('TC-064'), async ({ app, api }) => {
    await api.confirmedExpense({ propertyId: flat.id, amount: 1800, description: 'Tap', category: 'repair' });
    await api.confirmedExpense({ propertyId: flat.id, amount: 3800, description: 'Deep clean', category: 'cleaning' });
    await api.confirmedExpense({ propertyId: flat.id, amount: 2400, description: 'Water bill', category: 'utilities' });
    await app.loginAs(ADMIN, 'expenses');
    await expect(app.cardValue('Biggest cost')).toHaveText('Cleaning');
    await expect(app.card('Biggest cost')).toContainText('৳3,800 ·');
  });

  test(tc('TC-065'), details('TC-065'), async ({ app, api }) => {
    await api.collect(flat.id, 29500);
    await api.confirmedExpense({ propertyId: flat.id, amount: 3800, description: 'Deep clean', category: 'cleaning' });
    await app.loginAs(ADMIN, 'expenses');
    const row = app.expenses.propertyRow('Lake View 3B');
    await expect(row.locator('td').nth(1)).toHaveText('৳29,500');
    await expect(row.locator('td').nth(2)).toHaveText('৳3,800');
    await expect(row.locator('td').nth(3)).toHaveText('৳25,700');
  });

  test(tc('TC-066'), details('TC-066'), async ({ app, api }) => {
    // Up to 3 months of this year, ending with this month
    const month = thisMonth();
    const months = [-2, -1, 0].map((n) => shiftMonth(month, n)).filter((m) => m.slice(0, 4) === month.slice(0, 4));
    const amounts = [1000, 2000, 3000].slice(-months.length);
    for (const [i, m] of months.entries()) await api.confirmedExpense({ propertyId: flat.id, amount: amounts[i], description: `Work ${m}`, spentOn: firstOf(m) });
    const sum = amounts.reduce((s, a) => s + a, 0);
    await app.loginAs(ADMIN, 'expenses');
    await expect(app.cardValue('Total expenses')).toHaveText('৳3,000'); // this month only
    await app.page.getByRole('button', { name: 'Year', exact: true }).click();
    await expect(app.cardValue('Total expenses')).toHaveText(`৳${sum.toLocaleString('en-US')}`);
    await expect(app.expenses.rows).toHaveCount(months.length);
  });

  test(tc('TC-125'), details('TC-125'), async ({ app, api }) => {
    await api.confirmedExpense({ propertyId: flat.id, amount: 3000, description: 'Tap', category: 'repair' });
    await api.confirmedExpense({ propertyId: flat.id, amount: 1000, description: 'Clean', category: 'cleaning' });
    await app.loginAs(ADMIN, 'expenses');
    await expect(app.expenses.categoryBar('Repair').locator('.bar-value')).toHaveText('৳3,000 · 75%');
    await expect(app.expenses.categoryBar('Cleaning').locator('.bar-value')).toHaveText('৳1,000 · 25%');
  });

  test(tc('TC-126'), details('TC-126'), async ({ app, api }) => {
    await api.confirmedExpense({ propertyId: flat.id, amount: 1000, description: 'Tap' });
    await api.expense({ propertyId: flat.id, amount: 500, description: 'Lock' });
    await app.loginAs(ADMIN, 'expenses');
    await expect(app.expenses.propertyRow('Lake View 3B').locator('td').nth(2)).toHaveText('৳1,000');
    await expect(app.cardValue('Total expenses')).toHaveText('৳1,000');
  });
});
