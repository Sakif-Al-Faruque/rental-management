import { test, expect } from '../support/fixtures.js';
import { tc, details } from '../support/testcases.js';
import { ADMIN, STAFF } from '../support/env.js';

const OWNER = { username: 'owner', email: 'owner@test.com', phone: '01800000000' };
const NEW_PASSWORD = 'Owner@5678';

test.describe('Settings – admin information', () => {
  test.beforeEach(async ({ api, app }) => {
    await api.reset();
    await app.loginAs(ADMIN, 'settings');
  });

  // These tests change the admin account: put it back, also when a test failed halfway
  test.afterEach(async ({ api }) => {
    await api.restoreAdmin([[OWNER.username, ADMIN.password], [ADMIN.username, NEW_PASSWORD], [OWNER.username, NEW_PASSWORD]]);
  });

  test(tc('TC-082'), details('TC-082'), async ({ app, api }) => {
    const s = app.settings;
    await s.adminField('Username').fill(OWNER.username);
    await s.adminField('Email').fill(OWNER.email);
    await s.adminField('Phone number').fill(OWNER.phone);
    await s.adminField('Current password').fill(ADMIN.password);
    await s.saveChanges.click();
    await expect(s.adminSaved).toHaveText('Saved.');
    await expect(app.profileButton).toContainText(OWNER.username);
    expect((await api.call('POST', '/auth/login', { login: OWNER.username, password: ADMIN.password })).status).toBe(200);
    expect((await api.call('POST', '/auth/login', { login: ADMIN.username, password: ADMIN.password })).status).toBe(401);
  });

  test(tc('TC-083'), details('TC-083'), async ({ app, api }) => {
    const before = await api.as(ADMIN); // logged in on another device
    const s = app.settings;
    await s.adminField('New password').fill(NEW_PASSWORD);
    await s.adminField('Current password').fill(ADMIN.password);
    await s.saveChanges.click();
    await expect(s.adminSaved).toHaveText('Saved. Your password is changed and other devices are logged out.');
    expect((await before.call('GET', '/properties')).status).toBe(401);
    expect((await app.page.request.get('/api/properties')).status()).toBe(200); // this browser stays logged in
    expect((await api.call('POST', '/auth/login', { login: ADMIN.username, password: NEW_PASSWORD })).status).toBe(200);
  });

  test(tc('TC-084'), details('TC-084'), async ({ app, api }) => {
    const s = app.settings;
    await s.adminField('Phone number').fill('01899999999');
    await s.adminField('Current password').fill('wrong123');
    await s.saveChanges.click();
    await expect(s.adminError).toHaveText('Wrong current password, so nothing was changed.');
    await api.login();
    expect((await api.ok('GET', '/auth/status')).user.phone).toBe(ADMIN.phone);
  });

  test(tc('TC-085'), details('TC-085'), async ({ app, api }) => {
    await api.createStaff();
    const s = app.settings;
    await s.adminField('Username').fill(STAFF.username);
    await s.adminField('Current password').fill(ADMIN.password);
    await s.saveChanges.click();
    await expect(s.adminError).toHaveText('This username is already in use');
  });

  test(tc('TC-134'), details('TC-134'), async ({ app }) => {
    const s = app.settings;
    await expect(s.saveChanges).toBeDisabled();
    await s.adminField('Phone number').fill('01899999999');
    await expect(s.saveChanges).toBeEnabled();
    await s.undoChanges.click();
    await expect(s.adminField('Phone number')).toHaveValue(ADMIN.phone);
    await expect(s.saveChanges).toBeDisabled();
  });

  test(tc('TC-135'), details('TC-135'), async ({ app, api }) => {
    await api.createStaff();
    const s = app.settings;
    await s.adminField('Email').fill(STAFF.email);
    await s.adminField('Current password').fill(ADMIN.password);
    await s.saveChanges.click();
    await expect(s.adminError).toHaveText('This email is already in use');
  });
});
