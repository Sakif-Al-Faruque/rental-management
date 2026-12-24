import { test, expect } from '../support/fixtures.js';
import { tc, details } from '../support/testcases.js';
import { ADMIN } from '../support/env.js';
import { monthName, thisMonth } from '../support/dates.js';

test.describe('Unpaid rent warning', () => {
  test.beforeEach(async ({ api }) => {
    await api.reset();
  });

  async function sevenWithDues(api) {
    for (let i = 1; i <= 7; i++) await api.property({ name: `Flat ${i}`, rent: 10000 + i * 1000, tenant: true });
  }

  test(tc('TC-044'), details('TC-044'), async ({ app, api }) => {
    await sevenWithDues(api);
    await app.loginAs(ADMIN, 'rent');
    await expect(app.rent.duesNote.locator('.dues-title')).toHaveText('⚠ 7 properties have unpaid rent');
    const items = app.rent.duesNote.locator('li');
    await expect(items).toHaveCount(5);
    for (let i = 0; i < 5; i++) await expect(items.nth(i)).toContainText(new RegExp(`has dues for ${monthName(thisMonth())} \\(৳[\\d,]+\\) · ৳[\\d,]+ in total`));
    await expect(app.rent.duesMore).toHaveText('Show more (2 more) ›');
  });

  test(tc('TC-045'), details('TC-045'), async ({ app, api }) => {
    await sevenWithDues(api);
    await app.loginAs(ADMIN, 'rent');
    await app.rent.duesMore.click();
    const win = app.dialog('Unpaid rent · 7 properties');
    await expect(win.locator('li')).toHaveCount(7);
    for (let i = 1; i <= 7; i++) await expect(win).toContainText(`Flat ${i}`);
    await win.getByRole('button', { name: 'Close' }).click();
    await expect(win).toBeHidden();
  });

  test(tc('TC-117'), details('TC-117'), async ({ app, api }) => {
    const a = await api.property({ name: 'Flat 1', rent: 20000, tenant: true });
    const b = await api.property({ name: 'Flat 2', rent: 15000, tenant: true });
    await app.loginAs(ADMIN, 'rent');
    await expect(app.rent.duesNote).toContainText('2 properties have unpaid rent');
    await api.collect(a.id, 20000);
    await app.rent.collect('Flat 2'); // the last one through the page
    await expect(app.rent.duesNote).toHaveCount(0);
    expect(b.id).toBeTruthy();
  });
});
