import { test, expect } from '../support/fixtures.js';
import { tc, details } from '../support/testcases.js';
import { ADMIN, STAFF } from '../support/env.js';
import { firstOf, thisMonth } from '../support/dates.js';

const HASAN = { name: 'Hasan', nid: '1234567890', phone: '01812345678', onboarded_on: firstOf(thisMonth()), company_name: 'Hasan Telecom', company_type: 'Mobile shop' };

test.describe('Properties & tenants', () => {
  test.beforeEach(async ({ api }) => {
    await api.reset();
  });

  test(tc('TC-017'), details('TC-017'), async ({ app }) => {
    await app.loginAs(ADMIN, 'rent');
    await app.rent.addProperty({ name: 'Green View 1A', location: 'DHAKA', address: 'Mirpur 10', rent: 20000, dueDay: 5 });
    await expect(app.rent.propertyForm()).toBeHidden();
    await expect(app.rent.status('Green View 1A')).toHaveText('Vacant');
    await expect(app.rent.cell('Green View 1A', 'Rent')).toContainText('৳20,000');
    // The property ID is made from the location, the date and the name, e.g. DH20261225GR1234
    await expect(app.rent.row('Green View 1A').locator('.code')).toHaveText(/^DH\d{8}GR\d{4}$/);
  });

  test(tc('TC-018'), details('TC-018'), async ({ app }) => {
    await app.loginAs(ADMIN, 'rent');
    await app.rent.addProperty({ type: 'shop', name: 'Shop A-1', location: 'ISHWARDI', rent: 12000, tenant: HASAN });
    await expect(app.rent.propertyForm()).toBeHidden();
    await expect(app.rent.cell('Shop A-1', 'Tenant')).toContainText('Hasan');
    await expect(app.rent.cell('Shop A-1', 'Due rent')).toHaveText('৳12,000');
    await app.tenants.goto();
    await expect(app.tenants.status('Hasan')).toHaveText('Current');
    await expect(app.tenants.row('Hasan')).toContainText('Hasan Telecom');
  });

  test(tc('TC-019'), details('TC-019'), async ({ app, api }) => {
    await api.property({ name: 'Green View 1A', rent: 20000, dueDay: 5 });
    await app.loginAs(ADMIN, 'rent');
    await app.rent.rowButton('Green View 1A', 'Edit').click();
    const form = app.rent.propertyForm();
    await app.field('Monthly rent', form).fill('22000');
    await form.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(form).toBeHidden();
    await expect(app.rent.cell('Green View 1A', 'Rent')).toContainText('৳22,000');
    await app.rent.rowButton('Green View 1A', 'Log').click();
    const log = app.dialog('Log · Green View 1A');
    await expect(app.log.withAction('Edited', log)).toContainText(/Rent:\s*৳?20,000 → ৳?22,000/);
  });

  test(tc('TC-020'), details('TC-020'), async ({ app, api }) => {
    await api.property({ name: 'Shop A-1', type: 'shop', location: 'ishwardi', rent: 12000, tenant: { name: 'Hasan', nid: '1234567890' } });
    await app.loginAs(ADMIN, 'rent');
    await app.rent.rowButton('Shop A-1', 'Edit').click();
    const form = app.rent.propertyForm();
    await form.getByRole('button', { name: 'Archive tenant and add a new one' }).click();
    await app.dialog('Archive Hasan?').getByRole('button', { name: 'Yes, archive' }).click();
    await expect(form.getByRole('status')).toContainText('Hasan is archived and the property is now vacant.');
    // Leave it vacant: switch to Vacant and save
    await form.getByRole('switch', { name: 'Occupied' }).click();
    await form.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(form).toBeHidden();
    await expect(app.rent.status('Shop A-1')).toHaveText('Vacant');
    await app.tenants.goto();
    await expect(app.tenants.status('Hasan')).toHaveText('Past');
  });

  test(tc('TC-021'), details('TC-021'), async ({ app, api }) => {
    await api.createStaff();
    await app.loginAs(STAFF, 'rent');
    await app.rent.addButton.click();
    const location = app.field('Location', app.rent.propertyForm());
    await expect(location).toBeDisabled();
    await expect(location).toHaveValue('dhaka');
    await expect(app.rent.propertyForm()).toContainText('Staff add properties only in their own location');
  });

  test(tc('TC-022'), details('TC-022'), async ({ app, api }) => {
    await api.property({ name: 'Dhaka Flat', location: 'dhaka', rent: 20000, tenant: true });
    await api.property({ name: 'Ishwardi Shop', type: 'shop', location: 'ishwardi', rent: 12000, tenant: true });
    await app.loginAs(ADMIN, 'rent');
    await expect(app.rent.rows).toHaveCount(2);

    await app.rent.filterLocation('DHAKA');
    await expect(app.rent.rows).toHaveCount(1);
    await expect(app.rent.row('Dhaka Flat')).toBeVisible();
    await expect(app.cardValue('Expected rent')).toHaveText('৳20,000');

    await app.rent.filterLocation('ISHWARDI');
    await expect(app.rent.rows).toHaveCount(1);
    await expect(app.rent.row('Ishwardi Shop')).toBeVisible();
    await expect(app.cardValue('Expected rent')).toHaveText('৳12,000');

    await app.rent.filterLocation('ISHWARDI'); // again: off
    await expect(app.rent.rows).toHaveCount(2);
    await expect(app.cardValue('Expected rent')).toHaveText('৳32,000');
  });

  test(tc('TC-103'), details('TC-103'), async ({ app, api }) => {
    await api.property({ name: 'Lake View 3B', rent: 18000, tenant: { name: 'Karim' } });
    const green = await api.property({ name: 'Green View 1A', rent: 20000 });
    await api.property({ name: 'Shop A-1', type: 'shop', rent: 12000 });
    await app.loginAs(ADMIN, 'rent');
    await app.rent.search.fill('Lake');
    await expect(app.rent.rows).toHaveCount(1);
    await expect(app.rent.row('Lake View 3B')).toBeVisible();
    await app.rent.search.fill('karim'); // the tenant, any case
    await expect(app.rent.rows).toHaveCount(1);
    await expect(app.rent.row('Lake View 3B')).toBeVisible();
    await app.rent.search.fill(green.code); // the property ID
    await expect(app.rent.rows).toHaveCount(1);
    await expect(app.rent.row('Green View 1A')).toBeVisible();
    await app.rent.search.fill('nothing like this');
    await expect(app.rent.emptyRow).toHaveText('No properties match the filters.');
  });

  test(tc('TC-104'), details('TC-104'), async ({ app, api }) => {
    await api.property({ name: 'Lake View 3B', rent: 18000, tenant: true });
    await api.property({ name: 'Green View 1A', rent: 20000 });
    await api.property({ name: 'Shop A-1', type: 'shop', rent: 12000 });
    await app.loginAs(ADMIN, 'rent');
    await app.rent.filterStatus('Vacant');
    await expect(app.rent.rows).toHaveCount(2);
    await expect(app.rent.rows.locator('td[data-label="Status"] .badge')).toHaveText(['Vacant', 'Vacant']);
    await app.rent.filterStatus('Occupied');
    await expect(app.rent.rows).toHaveCount(1);
    await expect(app.rent.row('Lake View 3B')).toBeVisible();
  });

  test(tc('TC-105'), details('TC-105'), async ({ app, api }) => {
    await api.property({ name: 'Green View 1A', rent: 20000 });
    await api.property({ name: 'Lake View 3B', rent: 18000 });
    await app.loginAs(ADMIN, 'rent');
    await expect(app.cardValue('Properties')).toHaveText('2');
    app.acceptNextConfirm();
    await app.rent.rowButton('Green View 1A', 'Delete').click();
    await expect(app.rent.row('Green View 1A')).toHaveCount(0);
    await expect(app.cardValue('Properties')).toHaveText('1');
    expect(await api.findProperty('Green View 1A')).toBeUndefined();
  });

  test(tc('TC-106'), details('TC-106'), async ({ app }) => {
    await app.loginAs(ADMIN, 'rent');
    await app.rent.addProperty({ name: 'Lake View 3B', location: 'DHAKA', rent: 18000, tenant: { ...HASAN, nid: '123456789', company_name: undefined, company_type: undefined } });
    const form = app.rent.propertyForm();
    await expect(form).toBeVisible(); // not saved
    const nid = app.field('NID number', form);
    expect(await nid.evaluate((el) => el.validity.patternMismatch)).toBe(true);
    await expect(nid).toHaveAttribute('title', '10, 13 or 17 digits');
  });

  test(tc('TC-107'), details('TC-107'), async ({ app, api }) => {
    await api.property({ name: 'Shop A-1', type: 'shop', rent: 12000, tenant: { name: 'Hasan', nid: '1234567890' } });
    await api.property({ name: 'Lake View 3B', rent: 18000, tenant: { name: 'Karim', nid: '9876543210' } });
    await app.loginAs(ADMIN, 'tenants');
    await expect(app.tenants.rows).toHaveCount(2);
    await app.tenants.search.fill('1234567890');
    await expect(app.tenants.rows).toHaveCount(1);
    await expect(app.tenants.row('Hasan')).toBeVisible();
  });
});
