import { test, expect } from '../support/fixtures.js';
import { tc, details } from '../support/testcases.js';
import { ADMIN, STAFF } from '../support/env.js';

test.describe('Activity log', () => {
  test.beforeEach(async ({ api }) => {
    await api.reset();
  });

  async function addAndEdit(app) {
    await app.rent.addProperty({ name: 'Green View 1A', location: 'DHAKA', rent: 20000, dueDay: 5 });
    await expect(app.rent.propertyForm()).toBeHidden();
    await app.rent.rowButton('Green View 1A', 'Edit').click();
    await app.field('Monthly rent', app.rent.propertyForm()).fill('22000');
    await app.rent.propertyForm().getByRole('button', { name: 'Save', exact: true }).click();
    await expect(app.rent.propertyForm()).toBeHidden();
  }

  test(tc('TC-080'), details('TC-080'), async ({ app, api }) => {
    await app.loginAs(ADMIN, 'rent');
    await addAndEdit(app);
    const flat = await api.property({ name: 'Lake View 3B', rent: 18000, tenant: true });
    await app.rent.goto();
    await app.rent.collect('Lake View 3B');
    await api.confirmedExpense({ propertyId: flat.id, amount: 1800, description: 'Kitchen tap' });

    await app.log.goto();
    for (const action of ['Added', 'Edited', 'Rent paid', 'Expense confirmed', 'Tenant added']) {
      await expect(app.log.withAction(action).first(), action).toBeVisible();
    }
    const edit = app.log.withAction('Edited').first();
    await expect(edit.locator('td[data-label="Who"]')).toContainText(ADMIN.username);
    await expect(edit.locator('td[data-label="When"]')).not.toBeEmpty();
    await expect(edit).toContainText(/Rent:\s*৳?20,000 → ৳?22,000/);
  });

  test(tc('TC-081'), details('TC-081'), async ({ app, api }) => {
    await api.createStaff();
    const staff = await api.as(STAFF);
    await staff.property({ name: 'Staff Flat', rent: 9000 });
    await api.property({ name: 'Admin Flat', rent: 9000 });
    await app.loginAs(ADMIN, 'log');
    await app.log.person.selectOption({ label: STAFF.username });
    await app.log.action.selectOption({ label: 'Added' });
    await expect(app.log.rows.first()).toBeVisible();
    const count = await app.log.rows.count();
    for (let i = 0; i < count; i++) {
      await expect(app.log.rows.nth(i).locator('td[data-label="Who"]')).toContainText(STAFF.username);
      await expect(app.log.rows.nth(i).locator('td[data-label="Action"]')).toHaveText(/^(Added|Tenant added)$/);
    }
    await expect(app.log.rows.filter({ hasText: 'Admin Flat' })).toHaveCount(0);
    await expect(app.log.rows.filter({ hasText: 'Staff Flat' })).not.toHaveCount(0);
  });

  test(tc('TC-132'), details('TC-132'), async ({ app }) => {
    await app.loginAs(ADMIN, 'rent');
    await addAndEdit(app);
    await app.rent.rowButton('Green View 1A', 'Log').click();
    const win = app.dialog('Log · Green View 1A');
    await expect(app.log.withAction('Added', win)).toHaveCount(1);
    await expect(app.log.withAction('Edited', win)).toHaveCount(1);
  });

  test(tc('TC-133'), details('TC-133'), async ({ app, api }) => {
    await api.property({ name: 'Flat', rent: 9000 });
    await api.confirmedExpense({ amount: 1000, description: 'Tap' });
    await app.loginAs(ADMIN, 'log');
    await app.log.recordType.selectOption({ label: 'Expense' });
    await expect(app.log.rows.first()).toBeVisible();
    const records = app.log.rows.locator('td[data-label="Record"] .muted');
    const count = await records.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i++) await expect(records.nth(i)).toHaveText(/^Expense #\d+$/);
  });
});
