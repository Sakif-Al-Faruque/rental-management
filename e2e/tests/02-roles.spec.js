import { test, expect } from '../support/fixtures.js';
import { tc, details } from '../support/testcases.js';
import { ADMIN, STAFF } from '../support/env.js';

test.describe('Roles & access', () => {
  test.beforeEach(async ({ api }) => {
    await api.reset();
    await api.createStaff();
  });

  test(tc('TC-007'), details('TC-007'), async ({ app }) => {
    await app.loginAs(ADMIN, 'rent');
    await expect(app.menuLinks()).toHaveText([/Dashboard$/, /Rent$/, /Expenses$/, /Profit & Loss$/, /Staff$/]);
    await app.openProfileMenu();
    await expect(app.profileMenu.getByRole('menuitem')).toHaveText(['🕓 Log', '⚙️ Settings', 'Log out']);
  });

  test(tc('TC-008'), details('TC-008'), async ({ app }) => {
    await app.loginAs(STAFF, 'rent');
    await expect(app.menuLinks()).toHaveText([/Rent$/, /Expenses$/]);
    await expect(app.rent.locationToggle).toHaveCount(0);
    await app.openProfileMenu();
    await expect(app.profileMenu.getByRole('menuitem')).toHaveText(['Log out']);
  });

  test(tc('TC-009'), details('TC-009'), async ({ app, page }) => {
    await app.loginAs(STAFF, 'rent');
    for (const hash of ['pnl', 'staff', 'settings', 'tenants', 'dashboard', 'log']) {
      await page.goto(`/#${hash}`);
      await expect(app.heading, `#${hash}`).toHaveText('Rent collection');
    }
  });

  test(tc('TC-010'), details('TC-010'), async ({ app, api }) => {
    await api.property({ name: 'Property A', rent: 20000, tenant: true });
    const staff = await api.as(STAFF);
    await staff.property({ name: 'Property B', rent: 15000, tenant: true });

    await app.loginAs(STAFF, 'rent');
    await expect(app.rent.rows).toHaveCount(1);
    await expect(app.rent.row('Property B')).toBeVisible();
    await expect(app.rent.row('Property A')).toHaveCount(0);
    await expect(app.cardValue('Properties')).toHaveText('1');
    await expect(app.cardValue('Expected rent')).toHaveText('৳15,000');
  });

  test(tc('TC-011'), details('TC-011'), async ({ app, api }) => {
    const staff = await api.as(STAFF);
    const p = await staff.property({ name: 'Staff Flat', rent: 15000, tenant: true });
    await staff.expense({ propertyId: p.id, amount: 900, description: 'Bulb change' });

    await app.loginAs(STAFF, 'rent');
    await expect(app.rent.row('Staff Flat')).toBeVisible();
    await expect(app.page.getByRole('button', { name: 'Delete', exact: true })).toHaveCount(0);
    await app.expenses.goto();
    await expect(app.expenses.row('Bulb change')).toBeVisible();
    await expect(app.page.getByRole('button', { name: 'Delete', exact: true })).toHaveCount(0);
  });

  test(tc('TC-099'), details('TC-099'), async ({ api }) => {
    const staff = await api.as(STAFF);
    for (const path of ['/reports/pnl?year=2026', '/staff', '/activity?', '/data/export']) {
      expect((await staff.call('GET', path)).status, path).toBe(403);
    }
    expect((await staff.call('POST', '/data/reset', { password: STAFF.password })).status).toBe(403);
  });

  test(tc('TC-100'), details('TC-100'), async ({ api }) => {
    const staff = await api.as(STAFF);
    const p = await staff.property({ name: 'Keep Me', rent: 10000 });
    expect((await staff.call('DELETE', `/properties/${p.id}`)).status).toBe(403);
    expect(await staff.findProperty('Keep Me')).toBeTruthy();
  });
});
