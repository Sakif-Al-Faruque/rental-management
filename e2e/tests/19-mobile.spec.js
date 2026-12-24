import { test, expect } from '../support/fixtures.js';
import { tc, details } from '../support/testcases.js';
import { ADMIN } from '../support/env.js';
import { expectPdf } from '../support/files.js';

// iPhone XS: 375 × 812 CSS pixels, a touch screen (run in Chrome with the phone's size)
test.use({
  viewport: { width: 375, height: 812 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 12_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.0 Mobile/15A372 Safari/604.1',
});

/** The element lies fully inside the screen's width */
async function expectInsideScreen(locator) {
  const box = await locator.boundingBox();
  expect(box, 'it is on the screen').toBeTruthy();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(375 + 0.5);
}

test.describe('Mobile (iPhone XS)', () => {
  test.beforeEach(async ({ api }) => {
    await api.reset();
    const p = await api.property({ name: 'Lake View 3B', rent: 18000, tenant: true });
    await api.property({ name: 'Green View 1A', rent: 20000 });
    await api.confirmedExpense({ propertyId: p.id, amount: 1800, description: 'Kitchen tap' });
    await api.createStaff();
  });

  test(tc('TC-093'), details('TC-093'), async ({ app, page }) => {
    await app.loginAs(ADMIN, 'rent');
    for (const hash of ['dashboard', 'rent', 'tenants', 'expenses', 'pnl', 'staff', 'log', 'settings']) {
      await app.open(hash);
      if (hash === 'dashboard' && (await app.dashboard.cover.isVisible())) await app.dashboard.coverHandle.click();
      await expect(app.heading).toBeVisible();
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(wide, `#${hash} scrolls sideways by ${wide}px`).toBeLessThanOrEqual(0);
      // Lists show as cards: no table header row
      const stacked = page.locator('table.stack').first();
      if (await stacked.count()) await expect(stacked.locator('thead')).toBeHidden();
    }
  });

  test(tc('TC-094'), details('TC-094'), async ({ app }) => {
    await app.loginAs(ADMIN, 'rent');
    await app.rent.rowButton('Lake View 3B', 'Collect').click();
    const form = app.rent.paymentForm();
    await expect(form).toBeVisible();
    await expectInsideScreen(form);
    const invoice = await app.download(() => form.getByRole('button', { name: 'Save collection' }).click());
    await expectPdf(invoice, /^collection-invoice-CL-\d{8}-\d+\.pdf$/);
    await expect(app.rent.status('Lake View 3B')).toHaveText('Collected');
  });

  test(tc('TC-095'), details('TC-095'), async ({ app }) => {
    await app.loginAs(ADMIN, 'rent');
    await app.openProfileMenu();
    await expectInsideScreen(app.profileMenu);
    for (const item of await app.profileMenu.getByRole('menuitem').all()) await expect(item).toBeInViewport({ ratio: 1 });
  });

  test(tc('TC-138'), details('TC-138'), async ({ app }) => {
    await app.loginAs(ADMIN, 'expenses');
    await app.expenses.requestButton.click();
    const form = app.expenses.expenseForm();
    await expectInsideScreen(form);
    await app.field('Property', form).selectOption({ label: 'Lake View 3B' });
    await app.field('Description', form).fill('Window glass');
    await app.field('Amount', form).fill('1500');
    await form.getByRole('button', { name: 'Request expense', exact: true }).click();
    await expect(form).toBeHidden();
    await expect(app.expenses.status('Window glass')).toHaveText('Request pending');
  });
});
