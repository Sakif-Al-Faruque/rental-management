import { readFile } from 'node:fs/promises';
import { test, expect } from '../support/fixtures.js';
import { tc, details } from '../support/testcases.js';
import { ADMIN, STAFF } from '../support/env.js';
import { today } from '../support/dates.js';

const asUpload = (name, data) => ({ name, mimeType: 'application/json', buffer: Buffer.from(typeof data === 'string' ? data : JSON.stringify(data)) });

test.describe('Settings – data', () => {
  test.beforeEach(async ({ api }) => {
    await api.reset();
  });

  /** 3 properties, 2 expenses */
  async function someData(api) {
    const a = await api.property({ name: 'Green View 1A', rent: 20000, tenant: true });
    await api.property({ name: 'Lake View 3B', rent: 18000 });
    await api.property({ name: 'Shop A-1', type: 'shop', rent: 12000 });
    await api.confirmedExpense({ propertyId: a.id, amount: 1800, description: 'Tap' });
    await api.confirmedExpense({ amount: 2400, description: 'Stairs', category: 'cleaning' });
  }

  test(tc('TC-086'), details('TC-086'), async ({ app, api }) => {
    await someData(api);
    await app.loginAs(ADMIN, 'settings');
    const progress = expect(app.dialog('Exporting data…').getByRole('progressbar')).toBeVisible({ timeout: 5000 });
    const file = await app.download(() => app.settings.exportButton.click());
    await progress;
    expect(file.suggestedFilename()).toBe(`rental-data-${today()}.json`);
    const done = app.dialog('Data exported');
    await expect(done).toContainText(`rental-data-${today()}.json`);
    await expect(done).toContainText(/\(\d+(\.\d)? KB\)|\(\d+ B\)/);
    await done.getByRole('button', { name: 'OK' }).click();
    await expect(done).toBeHidden();
  });

  test(tc('TC-087'), details('TC-087'), async ({ app, api, page }) => {
    await someData(api);
    const backup = await api.exportFile();
    await api.reset(); // empty now
    await app.loginAs(ADMIN, 'settings');
    await app.settings.importFile.setInputFiles(asUpload('backup.json', backup));
    const win = app.dialog('Import data');
    await expect(win.locator('.import-counts li', { hasText: 'Properties' }).locator('strong')).toHaveText('3');
    await expect(win.locator('.import-counts li', { hasText: 'Expenses' }).locator('strong')).toHaveText('2');
    const replace = win.getByRole('button', { name: 'Replace all data' });
    await expect(replace).toBeDisabled();
    await win.getByRole('checkbox').check();
    await app.field('Your admin password', win).fill(ADMIN.password);
    await expect(replace).toBeEnabled();
    const progress = expect(app.dialog('Importing data…').getByRole('progressbar')).toBeVisible({ timeout: 5000 });
    await replace.click();
    await progress;
    const done = app.dialog('Data imported');
    await expect(done).toContainText('All data was replaced with the data in backup.json.');
    await done.getByRole('button', { name: 'OK' }).click();
    await page.waitForLoadState('networkidle');
    await app.rent.goto();
    await expect(app.rent.rows).toHaveCount(3);
    await expect(app.rent.row('Green View 1A')).toBeVisible();
  });

  test(tc('TC-088'), details('TC-088'), async ({ app, api }) => {
    await someData(api);
    const backup = await api.exportFile();
    await api.property({ name: 'Added Later', rent: 5000 });
    await app.loginAs(ADMIN, 'settings');
    await app.settings.importFile.setInputFiles(asUpload('backup.json', backup));
    const win = app.dialog('Import data');
    await win.getByRole('checkbox').check();
    await app.field('Your admin password', win).fill('wrong123');
    await win.getByRole('button', { name: 'Replace all data' }).click();
    await expect(win.getByRole('alert')).toHaveText('Wrong password, so nothing was imported.');
    expect(await api.findProperty('Added Later')).toBeTruthy(); // nothing replaced
    expect(await api.properties()).toHaveLength(4);
  });

  test(tc('TC-089'), details('TC-089'), async ({ app }) => {
    await app.loginAs(ADMIN, 'settings');
    await app.settings.importFile.setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Shopping list: rice, oil') });
    const win = app.dialog('Import data');
    await expect(win.getByRole('alert')).toHaveText('This is not a JSON file exported from the app.');
    await expect(win).toContainText("notes.txt can't be imported.");
    await expect(win.getByRole('button', { name: 'Replace all data' })).toHaveCount(0);
    // A JSON file of something else
    await win.getByRole('button', { name: 'Cancel' }).click();
    await app.settings.importFile.setInputFiles(asUpload('other.json', { hello: 'world' }));
    await expect(app.dialog('Import data').getByRole('alert')).toContainText("This file can't be imported");
  });

  test(tc('TC-090'), details('TC-090'), async ({ app, api, page }) => {
    await api.createStaff();
    await app.loginAs(ADMIN, 'settings');
    await app.settings.dangerAction(app.settings.sampleButton, 'Load sample data', ADMIN.password);
    const done = app.dialog('Sample data loaded');
    await expect(done).toBeVisible({ timeout: 30_000 });
    await done.getByRole('button', { name: 'OK' }).click();
    await page.waitForLoadState('networkidle');
    await app.rent.goto();
    await expect(app.cardValue('Properties')).toHaveText('100');
    // Only the admin account is left
    expect(await api.ok('GET', '/staff')).toHaveLength(0);
    expect((await api.call('POST', '/auth/login', { login: STAFF.username, password: STAFF.password })).status).toBe(401);
    await api.login();
    // 3 months of rent and expenses
    const pnl = await api.pnl();
    expect(pnl.current.concat(pnl.previous).filter((m) => m.income.total > 0 || m.expenses.total > 0).length).toBeGreaterThanOrEqual(2);
  });

  test(tc('TC-091'), details('TC-091'), async ({ app, api, page }) => {
    await someData(api);
    await app.loginAs(ADMIN, 'settings');
    const progress = expect(app.dialog('Deleting all data…').locator('.progress.danger')).toBeVisible({ timeout: 5000 });
    await app.settings.dangerAction(app.settings.deleteButton, 'Delete all data', ADMIN.password);
    await progress;
    const done = app.dialog('All data deleted');
    await expect(done).toContainText('The app is empty now. Only your admin account is left.');
    await done.getByRole('button', { name: 'OK' }).click();
    await page.waitForLoadState('networkidle');
    await app.rent.goto();
    await expect(app.rent.emptyRow).toHaveText('No properties yet. Add your first apartment or shop.');
    await expect(app.profileButton).toContainText(ADMIN.username);
  });

  test(tc('TC-092'), details('TC-092'), async ({ app, api }) => {
    await someData(api);
    await app.loginAs(ADMIN, 'settings');
    const win = await app.settings.dangerAction(app.settings.deleteButton, 'Delete all data', 'wrong123');
    await expect(win.getByRole('alert')).toHaveText('Wrong password, so nothing was deleted.');
    expect(await api.properties()).toHaveLength(3);
  });

  test(tc('TC-136'), details('TC-136'), async ({ app, api }) => {
    await someData(api);
    await app.loginAs(ADMIN, 'settings');
    const file = await app.download(() => app.settings.exportButton.click());
    const data = JSON.parse(await readFile(await file.path(), 'utf8'));
    expect(data.app).toBe('rental-manager');
    expect(data.tables.properties.rows).toHaveLength(3);
    expect(data.tables.expenses.rows).toHaveLength(2);
    const names = data.tables.properties.rows.map((r) => r[data.tables.properties.columns.indexOf('name')]);
    expect(names.sort()).toEqual(['Green View 1A', 'Lake View 3B', 'Shop A-1']);
  });

  test(tc('TC-137'), details('TC-137'), async ({ app, api }) => {
    await someData(api);
    const backup = await api.exportFile();
    await api.property({ name: 'Added Later', rent: 5000 });
    await app.loginAs(ADMIN, 'settings');
    await app.settings.importFile.setInputFiles(asUpload('backup.json', backup));
    const win = app.dialog('Import data');
    await win.getByRole('button', { name: 'Cancel' }).click();
    await expect(win).toBeHidden();
    expect(await api.properties()).toHaveLength(4);
  });
});
