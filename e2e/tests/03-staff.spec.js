import { test, expect } from '../support/fixtures.js';
import { tc, details } from '../support/testcases.js';
import { ADMIN, STAFF, TINY_PNG } from '../support/env.js';

const photo = { name: 'staff1.png', mimeType: 'image/png', buffer: Buffer.from(TINY_PNG.split(',')[1], 'base64') };

test.describe('Staff accounts', () => {
  test.beforeEach(async ({ api, app }) => {
    await api.reset();
    await app.loginAs(ADMIN, 'staff');
  });

  test(tc('TC-012'), details('TC-012'), async ({ app, api }) => {
    await app.staff.fill({ ...STAFF, location: 'DHAKA', photo });
    await app.staff.createButton.click();
    await expect(app.staff.created).toHaveText(`Account created. ${STAFF.username} can now log in.`);
    await expect(app.staff.row(STAFF.username).locator('td[data-label="Location"]')).toHaveText('DHAKA');
    // The new account can log in
    const staff = await api.as(STAFF);
    expect((await staff.call('GET', '/auth/status')).body.user?.username).toBe(STAFF.username);
  });

  test(tc('TC-013'), details('TC-013'), async ({ app, api }) => {
    await app.staff.fill({ ...STAFF, location: undefined, photo });
    await app.staff.createButton.click();
    // The browser stops the form at the empty Location
    const location = app.field('Location', app.staff.form);
    expect(await location.evaluate((el) => el.validationMessage)).not.toBe('');
    await expect(app.staff.created).toHaveCount(0);
    // The server refuses it too
    const r = await api.call('POST', '/staff', { ...STAFF, location: '', photo: TINY_PNG });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/location/i);
  });

  test(tc('TC-014'), details('TC-014'), async ({ app, api }) => {
    await api.createStaff();
    await app.open('staff');
    await app.staff.fill({ ...STAFF, email: 'other@test.com', location: 'DHAKA', photo });
    await app.staff.createButton.click();
    await expect(app.staff.formError).toContainText(/already in use/i);
    await expect(app.staff.rows).toHaveCount(1);
  });

  test(tc('TC-015'), details('TC-015'), async ({ app, api }) => {
    await api.createStaff();
    const before = await api.as(STAFF); // a session from before the change
    await app.open('staff');
    await app.staff.setPassword(STAFF.username, 'NewPass@123');
    expect((await api.call('POST', '/auth/login', { login: STAFF.username, password: STAFF.password })).status).toBe(401);
    expect((await api.call('POST', '/auth/login', { login: STAFF.username, password: 'NewPass@123' })).status).toBe(200);
    await api.login(); // back to the admin
    // The old session was logged out
    expect((await before.call('GET', '/properties')).status).toBe(401);
  });

  test(tc('TC-016'), details('TC-016'), async ({ app, api }) => {
    await api.createStaff();
    const staff = await api.as(STAFF);
    await staff.property({ name: 'Staff Added', rent: 9000 });
    await app.open('staff');
    app.acceptNextConfirm();
    await app.staff.row(STAFF.username).getByRole('button', { name: 'Delete' }).click();
    await expect(app.staff.row(STAFF.username)).toHaveCount(0);
    expect((await api.call('POST', '/auth/login', { login: STAFF.username, password: STAFF.password })).status).toBe(401);
    await api.login();
    // Their records stay
    expect(await api.findProperty('Staff Added')).toBeTruthy();
    expect((await staff.call('GET', '/properties')).status).toBe(401);
  });

  test(tc('TC-101'), details('TC-101'), async ({ app, api }) => {
    await app.staff.fill({ ...STAFF, password: 'abc12', location: 'DHAKA', photo });
    await app.staff.createButton.click();
    await expect(app.staff.created).toHaveCount(0);
    const r = await api.call('POST', '/staff', { ...STAFF, password: 'abc12', photo: TINY_PNG });
    expect(r.status).toBe(400);
    expect(r.body.error).toBe('Password must be 8-128 characters');
  });

  test(tc('TC-102'), details('TC-102'), async ({ app }) => {
    // A real PNG header with 20 KB of padding
    const big = { name: 'big.png', mimeType: 'image/png', buffer: Buffer.concat([photo.buffer, Buffer.alloc(20 * 1024)]) };
    await app.staff.fill({ ...STAFF, location: 'DHAKA', photo: big });
    await expect(app.staff.formError).toContainText('It must be under 10 KB.');
    await app.staff.createButton.click();
    await expect(app.staff.created).toHaveCount(0);
    await expect(app.page.getByText('No staff yet.')).toBeVisible();
  });
});
