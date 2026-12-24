import { test, expect } from '../support/fixtures.js';
import { tc, details } from '../support/testcases.js';
import { ADMIN } from '../support/env.js';

test.describe('Admin registration & login', () => {
  test(tc('TC-001'), details('TC-001'), async ({ app, api }) => {
    test.skip(await api.adminExists(), 'The admin is registered already: this runs only on a fresh test server (npm test starts one).');
    await app.login.goto();
    await app.login.register(ADMIN);
    // Logged in at once: the cover, then the dashboard
    await app.login.openCover();
    await expect(app.heading).toHaveText('Dashboard');
    await expect(app.profileButton).toContainText(ADMIN.username);
  });

  test.describe('with the admin registered', () => {
    test.beforeEach(async ({ api }) => {
      await api.reset();
    });

    test(tc('TC-002'), details('TC-002'), async ({ app, api }) => {
      await app.login.goto();
      await app.login.registerTab.click();
      await expect(app.login.card.getByRole('heading', { name: 'Registration is closed' })).toBeVisible();
      await expect(app.login.registerButton).toHaveCount(0);
      // The API refuses a second admin too
      const r = await api.call('POST', '/auth/register', { username: 'admin2', email: 'admin2@test.com', phone: '01700000002', password: 'Admin2@1234' });
      expect(r.status).toBe(403);
      expect(r.body.error).toMatch(/admin/i);
    });

    test(tc('TC-003'), details('TC-003'), async ({ app }) => {
      await app.login.goto();
      await app.login.login(ADMIN.username, ADMIN.password);
      await app.login.openCover();
      await expect(app.heading).toHaveText('Dashboard');
    });

    test(tc('TC-004'), details('TC-004'), async ({ app }) => {
      await app.login.goto();
      await app.login.login(ADMIN.email, ADMIN.password);
      await app.login.openCover();
      await expect(app.profileButton).toContainText(ADMIN.username);
    });

    test(tc('TC-005'), details('TC-005'), async ({ app }) => {
      await app.login.goto();
      await app.login.login(ADMIN.username, 'wrong123');
      await expect(app.login.error).toHaveText('Wrong username or password');
      await expect(app.login.card).toBeVisible();
      // The failed try is in the log
      await app.loginAs(ADMIN, 'log');
      await expect(app.log.withAction('Wrong password').first()).toBeVisible();
    });

    test(tc('TC-006'), details('TC-006'), async ({ app, page }) => {
      await app.loginAs(ADMIN, 'rent');
      await app.logOut();
      await expect(app.login.card).toBeVisible();
      // The pages need a login again
      await page.goto('/#expenses');
      await expect(app.login.card).toBeVisible();
      expect((await page.request.get('/api/properties')).status()).toBe(401);
    });

    test(tc('TC-096'), details('TC-096'), async ({ app, page }) => {
      await app.loginAs(ADMIN, 'expenses');
      await page.reload();
      await expect(app.heading).toHaveText('Expenses');
      await expect(app.profileButton).toContainText(ADMIN.username);
    });

    test(tc('TC-097'), details('TC-097'), async ({ app, page }) => {
      await page.goto('/#rent');
      await expect(app.login.card).toBeVisible();
      await expect(app.login.card.getByRole('heading', { name: 'Log in' })).toBeVisible();
      expect((await page.request.get('/api/properties')).status()).toBe(401);
      expect((await page.request.get('/api/expenses')).status()).toBe(401);
    });

    test(tc('TC-098'), details('TC-098'), async ({ app, api }) => {
      // A staff account of its own, so locking it doesn't get in the way of the other tests
      const lockme = { username: `lockme${Date.now() % 100000}`, email: `lock${Date.now() % 100000}@test.com`, phone: '01722222222', password: 'Lock@12345', location: 'dhaka' };
      await api.createStaff(lockme);
      for (let i = 0; i < 10; i++) {
        const r = await api.call('POST', '/auth/login', { login: lockme.username, password: 'wrong123' });
        expect(r.status).toBe(401);
      }
      await app.login.goto();
      await app.login.login(lockme.username, lockme.password);
      await expect(app.login.error).toContainText(/too many/i);
      await expect(app.login.card).toBeVisible();
    });
  });
});
