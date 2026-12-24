import { test, expect } from '../support/fixtures.js';
import { tc, details } from '../support/testcases.js';
import { ADMIN } from '../support/env.js';
import { monthName, thisMonth } from '../support/dates.js';
import { profitOf70k } from '../support/scenarios.js';

test.describe('Dashboard', () => {
  test.beforeEach(async ({ api }) => {
    await api.reset();
  });

  test(tc('TC-046'), details('TC-046'), async ({ app, api }) => {
    const a = await api.property({ name: 'Flat 1', rent: 20000, tenant: true });
    const b = await api.property({ name: 'Flat 2', rent: 15000, tenant: true });
    await api.collect(a.id, 20000);
    await api.collectAndReceive(b.id, 15000);
    await app.loginAs(ADMIN, 'rent');
    const collected = await app.cardValue('Collected').textContent();
    const received = await app.cardValue('Received').textContent();
    const expected = await app.cardValue('Expected rent').textContent();
    expect([collected, received, expected]).toEqual(['৳35,000', '৳15,000', '৳35,000']);

    await app.dashboard.goto();
    await expect(app.dashboard.rentFigure('Collected')).toHaveText(collected);
    await expect(app.dashboard.rentFigure('Received')).toHaveText(received);
    await expect(app.dashboard.section(`Rent collected in ${monthName(thisMonth())}`)).toContainText(`/ ${expected}`);
  });

  test(tc('TC-047'), details('TC-047'), async ({ app, api }) => {
    await profitOf70k(api);
    await app.loginAs(ADMIN, 'dashboard');
    await app.dashboard.goto();
    await expect(app.dashboard.ringLabel).toHaveText('Profit');
    await expect(app.dashboard.ringDigits).toHaveText('৳70,000');
    await expect(app.dashboard.ringNote).toContainText('70% of income is profit');
    await expect(app.dashboard.ring).not.toHaveClass(/loss/);
    await expect(app.dashboard.ringButton).toBeEnabled();
  });

  test(tc('TC-048'), details('TC-048'), async ({ app, api }) => {
    const p = await api.property({ name: 'Small Flat', rent: 20000, tenant: true });
    await api.collectAndReceive(p.id, 20000);
    await api.confirmedExpense({ propertyId: p.id, amount: 30000, description: 'New pump' });
    await app.loginAs(ADMIN, 'dashboard');
    await app.dashboard.goto();
    await expect(app.dashboard.ringLabel).toHaveText('Loss');
    await expect(app.dashboard.ringDigits).toHaveText('৳10,000');
    await expect(app.dashboard.ring).toHaveClass(/loss/);
    await expect(app.dashboard.ringNote).toContainText('33% of expenses not covered by income');
  });

  test(tc('TC-049'), details('TC-049'), async ({ app, api }) => {
    for (const [name, rent] of [['V 20000', 20000], ['V 31500', 31500], ['V 36500', 36500], ['V 31000', 31000], ['V 33000', 33000]]) {
      await api.property({ name, rent });
    }
    await app.loginAs(ADMIN, 'dashboard');
    await app.dashboard.goto();
    const section = app.dashboard.section('Not rented yet');
    await expect(section.locator('h2 .count')).toHaveText('5');
    await expect(app.dashboard.cards('Not rented yet').locator('.prop .strong')).toHaveText(['V 36500', 'V 33000', 'V 31500', 'V 31000']);
    await expect(section.locator('.grid-more')).toHaveText('1 more on the Rent page ›');
  });

  test(tc('TC-050'), details('TC-050'), async ({ app, api }) => {
    for (const rent of [29500, 93500, 30000, 57000, 38500]) await api.property({ name: `Due ${rent}`, rent, tenant: true });
    await app.loginAs(ADMIN, 'dashboard');
    await app.dashboard.goto();
    const title = `Rent not fully paid for ${monthName(thisMonth())}`;
    await expect(app.dashboard.section(title).locator('h2 .count')).toHaveText('5');
    await expect(app.dashboard.cards(title).locator('.prop .strong')).toHaveText(['Due 93500', 'Due 57000', 'Due 38500', 'Due 30000']);
    await expect(app.dashboard.cards(title).first()).toContainText('৳93,500 to collect');
  });

  test(tc('TC-118'), details('TC-118'), async ({ app, api }) => {
    await api.property({ name: 'Flat 1', rent: 20000, tenant: true });
    await api.property({ name: 'Flat 2', rent: 15000, tenant: true });
    await app.loginAs(ADMIN, 'dashboard');
    await app.dashboard.goto();
    await app.page.getByRole('button', { name: 'Open Flat 2 in Rent' }).click();
    await expect(app.heading).toHaveText('Rent collection');
    await expect(app.rent.row('Flat 2')).toHaveClass(/selected/);
    await expect(app.rent.row('Flat 1')).not.toHaveClass(/selected/);
  });

  test(tc('TC-119'), details('TC-119'), async ({ app, api }) => {
    await api.confirmedExpense({ amount: 3800, description: 'Gate repair' });
    await api.expense({ amount: 9000, description: 'Lift service' }); // still a request
    await app.loginAs(ADMIN, 'dashboard');
    await app.dashboard.goto();
    await expect(app.dashboard.topExpenses.locator('tbody tr')).toHaveCount(1);
    await expect(app.dashboard.topExpenses).toContainText('Gate repair');
    await expect(app.dashboard.topExpenses).toContainText('৳3,800');
    await expect(app.dashboard.topExpenses).not.toContainText('Lift service');
  });

  test(tc('TC-120'), details('TC-120'), async ({ app }) => {
    await app.loginAs(ADMIN, 'dashboard');
    await app.dashboard.goto();
    await app.dashboard.showCover.click();
    await expect(app.dashboard.cover).toBeVisible();
    await app.dashboard.coverHandle.click();
    await expect(app.dashboard.cover).toBeHidden();
    await expect(app.heading).toHaveText('Dashboard');
  });
});
