import { test, expect } from '../support/fixtures.js';
import { tc, details } from '../support/testcases.js';
import { ADMIN, STAFF } from '../support/env.js';
import { monthName, nextMonth, today } from '../support/dates.js';

test.describe('Expenses', () => {
  let flat;

  test.beforeEach(async ({ api }) => {
    await api.reset();
    await api.createStaff();
    api.staff = await api.as(STAFF);
    flat = await api.staff.property({ name: 'Lake View 3B', rent: 18000, tenant: true });
  });

  test(tc('TC-055'), details('TC-055'), async ({ app }) => {
    await app.loginAs(STAFF, 'expenses');
    await app.expenses.requestExpense({ property: 'Lake View 3B', description: 'Kitchen tap', category: 'Repair', amount: 1800, date: today(), vendor: 'QuickFix' });
    await expect(app.expenses.status('Kitchen tap')).toHaveText('Request pending');
    await expect(app.expenses.amount('Kitchen tap')).toHaveText('৳1,800');
    await expect(app.expenses.row('Kitchen tap')).toContainText('QuickFix');
    // A request is not an expense yet
    await expect(app.cardValue('Total expenses')).toHaveText('৳0');
    await expect(app.cardValue('Remaining expenses')).toHaveText('৳1,800');
  });

  test(tc('TC-056'), details('TC-056'), async ({ app, api }) => {
    await api.staff.expense({ propertyId: flat.id, amount: 1800, description: 'Kitchen tap', vendor: 'QuickFix' });
    await app.loginAs(ADMIN, 'expenses');
    await expect(app.cardValue('Remaining expenses')).toHaveText('৳1,800');
    await app.expenses.rowButton('Kitchen tap', 'Confirm').click();
    const win = app.expenses.previewWindow();
    await expect(win).toContainText('Kitchen tap');
    await expect(win).toContainText('৳1,800');
    await win.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(win).toBeHidden();
    await expect(app.expenses.status('Kitchen tap')).toHaveText('Confirmed');
    await expect(app.cardValue('Total expenses')).toHaveText('৳1,800');
    await expect(app.cardValue('Remaining expenses')).toHaveText('৳0');
  });

  test(tc('TC-057'), details('TC-057'), async ({ app, api }) => {
    await api.staff.expense({ propertyId: flat.id, amount: 1800, description: 'Kitchen tap' });
    await app.loginAs(ADMIN, 'expenses');
    await app.expenses.rowButton('Kitchen tap', 'Confirm').click();
    const win = app.expenses.previewWindow();
    await win.getByRole('button', { name: 'Later' }).click();
    await app.field('New expense date', win).fill(`${nextMonth()}-10`);
    await expect(win).toContainText(`The request moves to ${monthName(nextMonth())}, so you will find it in that month.`);
    await win.getByRole('button', { name: 'Save for later' }).click();
    await expect(win).toBeHidden();
    // Gone from this month, and not in its total
    await expect(app.expenses.row('Kitchen tap')).toHaveCount(0);
    await expect(app.cardValue('Total expenses')).toHaveText('৳0');
    await app.page.getByRole('button', { name: 'Next' }).click();
    await expect(app.expenses.status('Kitchen tap')).toHaveText('Later');
    await expect(app.expenses.row('Kitchen tap')).toContainText(`${nextMonth()}-10`);
  });

  test(tc('TC-058'), details('TC-058'), async ({ app, api }) => {
    await api.staff.expense({ propertyId: flat.id, amount: 1800, description: 'Kitchen tap' });
    await app.loginAs(STAFF, 'expenses');
    await app.expenses.rowButton('Kitchen tap', 'Modify').click();
    const form = app.expenses.expenseForm();
    await app.field('Amount', form).fill('2000');
    await form.getByRole('button', { name: 'Modify request' }).click();
    await expect(form).toBeHidden();
    await expect(app.expenses.amount('Kitchen tap')).toHaveText('৳2,000');
    await expect(app.expenses.status('Kitchen tap')).toHaveText('Request pending');
  });

  test(tc('TC-059'), details('TC-059'), async ({ app, api }) => {
    for (const [amount, description] of [[1800, 'Tap'], [2400, 'Paint'], [2800, 'Wiring']]) {
      await api.staff.expense({ propertyId: flat.id, amount, description });
    }
    await app.loginAs(ADMIN, 'expenses');
    await app.expenses.tick('Tap', 'Paint', 'Wiring');
    await app.page.getByRole('button', { name: 'Confirm selected · ৳7,000' }).click();
    const win = app.dialog('Confirm 3 expenses');
    await expect(win.locator('.bulk-total')).toHaveText('Total ৳7,000');
    await win.getByRole('button', { name: 'Confirm ৳7,000' }).click();
    await expect(win).toBeHidden();
    for (const d of ['Tap', 'Paint', 'Wiring']) await expect(app.expenses.status(d)).toHaveText('Confirmed');
    await expect(app.cardValue('Total expenses')).toHaveText('৳7,000');
  });

  test(tc('TC-060'), details('TC-060'), async ({ app, api }) => {
    const done = await api.staff.expense({ propertyId: flat.id, amount: 1800, description: 'Kitchen tap' });
    await api.confirmExpense(done.id, 1800);
    await api.staff.expense({ propertyId: flat.id, amount: 600, description: 'Door lock' });
    await app.loginAs(STAFF, 'expenses');
    await expect(app.expenses.status('Kitchen tap')).toHaveText('Confirmed');
    await expect(app.expenses.rowButton('Kitchen tap', 'Modify')).toHaveCount(0);
    await expect(app.expenses.rowButton('Door lock', 'Modify')).toBeVisible();
    expect((await api.staff.call('PUT', `/expenses/${done.id}`, { property_id: flat.id, category: 'repair', amount: 100, spent_on: today(), description: 'Kitchen tap' })).status).toBe(409);
  });

  test(tc('TC-122'), details('TC-122'), async ({ app, api }) => {
    await api.confirmedExpense({ propertyId: flat.id, amount: 1800, description: 'Kitchen tap' });
    await api.confirmedExpense({ propertyId: flat.id, amount: 500, description: 'Bulbs' });
    await app.loginAs(ADMIN, 'expenses');
    await expect(app.cardValue('Total expenses')).toHaveText('৳2,300');
    app.acceptNextConfirm();
    await app.expenses.rowButton('Kitchen tap', 'Delete').click();
    await expect(app.expenses.row('Kitchen tap')).toHaveCount(0);
    await expect(app.cardValue('Total expenses')).toHaveText('৳500');
  });

  test(tc('TC-123'), details('TC-123'), async ({ app, api }) => {
    await api.confirmedExpense({ propertyId: flat.id, amount: 1800, description: 'Kitchen tap', vendor: 'QuickFix' });
    await api.confirmedExpense({ propertyId: flat.id, amount: 700, description: 'Door lock', vendor: 'QuickFix' });
    await api.confirmedExpense({ amount: 2400, description: 'Stairs cleaning', vendor: 'CleanCo', category: 'cleaning' });
    await app.loginAs(ADMIN, 'expenses');
    await expect(app.expenses.rows).toHaveCount(3);
    await app.expenses.search.fill('quickfix');
    await expect(app.expenses.rows).toHaveCount(2);
    await expect(app.expenses.footer).toContainText('2 expenses (filtered from 3)');
    await expect(app.expenses.footer).toContainText('৳2,500');
    await app.expenses.clearFilters.click();
    await expect(app.expenses.rows).toHaveCount(3);
    await expect(app.expenses.search).toHaveValue('');
  });

  test(tc('TC-124'), details('TC-124'), async ({ app, api }) => {
    await api.staff.expense({ propertyId: flat.id, amount: 1800, description: 'Kitchen tap' });
    await api.staff.expense({ propertyId: flat.id, amount: 600, description: 'Door lock' });
    await api.confirmedExpense({ propertyId: flat.id, amount: 900, description: 'Bulbs' });
    await app.loginAs(ADMIN, 'expenses');
    await expect(app.cardValue('Remaining expenses')).toHaveText('৳2,400');
    await expect(app.expenses.remainingCard).toContainText('2 requests pending');
    await app.expenses.remainingCard.click();
    await expect(app.expenses.statusFilter).toHaveValue('pending');
    await expect(app.expenses.rows).toHaveCount(2);
    await expect(app.expenses.row('Bulbs')).toHaveCount(0);
  });
});
