import { test, expect } from '../support/fixtures.js';
import { tc, details } from '../support/testcases.js';
import { ADMIN } from '../support/env.js';
import { dayOfMonth, firstOf, lastMonth, monthName, shiftMonth, thisMonth } from '../support/dates.js';
import { tenantsOverTime } from '../support/scenarios.js';

// Three occupied properties, rents 20,000 + 15,000 + 10,000. The 15,000 one still owes 5,000 from last month.
// Expected rent = 45,000 + 5,000 = 50,000.
async function threeRented(api) {
  const a = await api.property({ name: 'Flat 20k', rent: 20000, tenant: true });
  const b = await api.property({ name: 'Flat 15k', rent: 15000, tenant: true });
  const c = await api.property({ name: 'Flat 10k', rent: 10000, tenant: true });
  await api.backdate([b.id], 1);
  await api.collect(b.id, 10000, { period: lastMonth() });
  return { a, b, c };
}

test.describe('Rent calculations', () => {
  test.beforeEach(async ({ api }) => {
    await api.reset();
  });

  test(tc('TC-035'), details('TC-035'), async ({ app, api }) => {
    await threeRented(api);
    await app.loginAs(ADMIN, 'rent');
    await expect(app.cardValue('Expected rent')).toHaveText('৳50,000');
    await expect(app.card('Expected rent')).toContainText('৳45,000 rent of 3 occupied + ৳5,000 due from earlier months');
  });

  test(tc('TC-036'), details('TC-036'), async ({ app, api }) => {
    await threeRented(api);
    await api.property({ name: 'Empty Flat', rent: 30000 });
    await app.loginAs(ADMIN, 'rent');
    await expect(app.rent.status('Empty Flat')).toHaveText('Vacant');
    await expect(app.cardValue('Expected rent')).toHaveText('৳50,000');
    await expect(app.card('Occupied')).toContainText('1 vacant');
  });

  test(tc('TC-037'), details('TC-037'), async ({ app, api }) => {
    const { a, c } = await threeRented(api);
    await api.collect(a.id, 20000);
    await api.collect(c.id, 8000);
    await app.loginAs(ADMIN, 'rent');
    await expect(app.cardValue('Collected')).toHaveText('৳28,000');
    await expect(app.card('Collected')).toContainText('56% of ৳50,000 expected');
    await expect(app.card('Collected').locator('.progress > div')).toHaveAttribute('style', /width: 56%/);
  });

  test(tc('TC-038'), details('TC-038'), async ({ app, api }) => {
    const { a, c } = await threeRented(api);
    await api.collect(a.id, 20000);
    await api.collect(c.id, 8000);
    await app.loginAs(ADMIN, 'rent');
    await expect(app.cardValue('Outstanding')).toHaveText('৳22,000');
    await expect(app.card('Outstanding')).toContainText('expected rent − collected');
  });

  test(tc('TC-039'), details('TC-039'), async ({ app, api }) => {
    const a = await api.property({ name: 'Flat 20k', rent: 20000, tenant: true });
    const c = await api.property({ name: 'Flat 10k', rent: 10000, tenant: true });
    await api.collectAndReceive(a.id, 20000);
    await api.collectAndReceive(c.id, 10000);
    await api.addPettyCash(5000);
    await app.loginAs(ADMIN, 'rent');
    await expect(app.cardValue('Received')).toHaveText('৳25,000');
    await expect(app.card('Received')).toContainText('৳30,000 received − ৳5,000 petty cash');
  });

  test(tc('TC-040'), details('TC-040'), async ({ app, api }) => {
    const p = await api.property({ name: 'Flat 15k', rent: 15000, tenant: true });
    await api.backdate([p.id], 1); // last month was not paid
    await app.loginAs(ADMIN, 'rent');
    await expect(app.rent.cell('Flat 15k', 'Due rent')).toHaveText('৳30,000');
    await expect(app.rent.duesNote).toContainText(
      `Flat 15k (${p.code}) has dues for ${monthName(lastMonth())} (৳15,000) and ${monthName(thisMonth())} (৳15,000) · ৳30,000 in total`
    );
    // Last month's view shows only its own month
    await app.page.getByRole('button', { name: 'Previous' }).click();
    await expect(app.rent.cell('Flat 15k', 'Due rent')).toHaveText('৳15,000');
  });

  test(tc('TC-041'), details('TC-041'), async ({ app, api }) => {
    const a = await api.property({ name: 'Flat 20k', rent: 20000, tenant: true });
    await api.property({ name: 'Flat 15k', rent: 15000, tenant: true });
    await api.collect(a.id, 8000);
    await app.loginAs(ADMIN, 'rent');
    await expect(app.rent.totalRow).toContainText('Total · 2 properties');
    await expect(app.rent.total('Rent')).toHaveText('৳35,000');
    await expect(app.rent.total('Due rent')).toHaveText('৳27,000');
    await expect(app.rent.total('Collected')).toHaveText('৳8,000');
  });

  test(tc('TC-042'), details('TC-042'), async ({ app, api }) => {
    test.skip(dayOfMonth() === 1, 'On the 1st there is no earlier day in this month to onboard on.');
    const day = String(Math.min(15, dayOfMonth())).padStart(2, '0');
    await api.property({ name: 'Flat 20k', rent: 20000, tenant: true });
    await api.property({ name: 'Mid Month', rent: 10000, tenant: { onboarded_on: `${thisMonth()}-${day}` } });
    await app.loginAs(ADMIN, 'rent');
    await expect(app.rent.status('Mid Month')).toHaveText('No due');
    await expect(app.rent.cell('Mid Month', 'Due rent')).toHaveText('৳0');
    await expect(app.rent.rowButton('Mid Month', 'Collect')).toBeVisible(); // advance rent can still be collected
    await expect(app.cardValue('Expected rent')).toHaveText('৳20,000');
  });

  test(tc('TC-043'), details('TC-043'), async ({ app, api }) => {
    if (dayOfMonth() > 1) {
      // Due on the 1st, not paid by today
      await api.property({ name: 'Late Flat', rent: 12000, dueDay: 1, tenant: true });
    } else {
      // Today is the 1st: last month is unpaid instead
      const p = await api.property({ name: 'Late Flat', rent: 12000, dueDay: 1, tenant: true });
      await api.backdate([p.id], 1);
    }
    await app.loginAs(ADMIN, 'rent');
    await expect(app.rent.status('Late Flat')).toHaveText('Overdue');
    await expect(app.card('Outstanding')).toContainText('1 overdue');
    await app.rent.filterStatus('Due');
    await expect(app.rent.row('Late Flat')).toBeVisible();
  });

  test(tc('TC-114'), details('TC-114'), async ({ app, api }) => {
    await api.property({ name: 'Flat 20k', rent: 20000, tenant: true });
    await app.loginAs(ADMIN, 'rent');
    await app.rent.collect('Flat 20k', 25000);
    await expect(app.cardValue('Collected')).toHaveText('৳25,000');
    await expect(app.cardValue('Outstanding')).toHaveText('৳0');
    await expect(app.card('Outstanding')).toContainText('৳5,000 more collected than expected');
    await expect(app.card('Collected')).toContainText('100% of ৳20,000 expected');
  });

  test(tc('TC-115'), details('TC-115'), async ({ app, api }) => {
    await api.property({ name: 'Flat 20k', rent: 20000, tenant: true });
    await api.property({ name: 'Flat 15k', rent: 15000 });
    await api.property({ name: 'Shop 12k', type: 'shop', rent: 12000, tenant: true });
    await app.loginAs(ADMIN, 'rent');
    await expect(app.rent.total('Rent')).toHaveText('৳47,000');
    await app.rent.filterType('Shops');
    await expect(app.rent.totalRow).toContainText('Total · 1 property');
    await expect(app.rent.total('Rent')).toHaveText('৳12,000');
    await expect(app.rent.total('Due rent')).toHaveText('৳12,000');
  });

  test(tc('TC-116'), details('TC-116'), async ({ app, api }) => {
    await api.property({ name: 'Flat 20k', rent: 20000, tenant: true });
    await api.property({ name: 'Flat 15k', rent: 15000 });
    await api.property({ name: 'Shop 12k', type: 'shop', rent: 12000, tenant: true });
    await app.loginAs(ADMIN, 'rent');
    await expect(app.cardValue('Properties')).toHaveText('3');
    await expect(app.card('Properties').locator('.card-sub')).toHaveText('2 apartments · 1 shop');
    await expect(app.cardValue('Occupied')).toHaveText('2 / 3');
    await expect(app.card('Occupied')).toContainText('1 vacant');
    await expect(app.cardValue('Tenants onboarded')).toHaveText('2');
  });

  test(tc('TC-145'), details('TC-145'), async ({ app, api }) => {
    const { m } = await tenantsOverTime(api);
    await app.loginAs(ADMIN, 'rent');
    await app.rent.showMonth(m(-3));
    await expect(app.rent.cell('Lake View 3B', 'Due rent')).toHaveText('৳15,000');
    await app.rent.showMonth(m(-2));
    await expect(app.rent.cell('Lake View 3B', 'Due rent')).toHaveText('৳30,000');
    await expect(app.rent.status('Lake View 3B')).toHaveText('Overdue');
    // This month is Karim's: Rina's unpaid months are not his
    await app.rent.showMonth(m(0));
    await expect(app.rent.cell('Lake View 3B', 'Due rent')).toHaveText('৳15,000');
    await expect(app.cardValue('Expected rent')).toHaveText('৳15,000');
  });

  // ---- Due rent: every unpaid month since the onboarding month ----
  test(tc('TC-146'), details('TC-146'), async ({ app, api }) => {
    const m = (n) => shiftMonth(thisMonth(), n);
    await app.loginAs(ADMIN, 'rent');
    // Entered today, but onboarded three months ago
    await app.rent.addProperty({
      name: 'Old Tenant Flat',
      location: 'DHAKA',
      rent: 10000,
      tenant: { name: 'Nasir', nid: '1234567891', phone: '01812345679', onboarded_on: firstOf(m(-3)) },
    });
    await expect(app.rent.propertyForm()).toBeHidden();
    const p = await api.findProperty('Old Tenant Flat');
    await api.collect(p.id, 10000, { period: m(-2) });
    await app.page.reload(); // shows the collection made through the API
    await expect(app.rent.cell('Old Tenant Flat', 'Due rent')).toHaveText('৳30,000');
    await expect(app.rent.status('Old Tenant Flat')).toHaveText('Overdue');
    for (const month of [m(-3), m(-1), m(0)]) await expect(app.rent.duesNote).toContainText(monthName(month));
    await expect(app.rent.duesNote).not.toContainText(monthName(m(-2)));
    await app.rent.showMonth(m(-1));
    await expect(app.rent.cell('Old Tenant Flat', 'Due rent')).toHaveText('৳20,000');
  });

  test(tc('TC-147'), details('TC-147'), async ({ app, api }) => {
    const m = (n) => shiftMonth(thisMonth(), n);
    await api.property({ name: 'Mid Month Flat', rent: 10000, tenant: { onboarded_on: `${m(-2)}-15` } });
    await app.loginAs(ADMIN, 'rent');
    await expect(app.rent.cell('Mid Month Flat', 'Due rent')).toHaveText('৳20,000');
    await expect(app.rent.duesNote).toContainText(monthName(m(-1)));
    await expect(app.rent.duesNote).not.toContainText(monthName(m(-2)));
    await app.rent.showMonth(m(-2));
    await expect(app.rent.cell('Mid Month Flat', 'Due rent')).toHaveText('৳0');
  });
});
