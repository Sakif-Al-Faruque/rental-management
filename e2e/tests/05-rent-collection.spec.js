import { test, expect } from '../support/fixtures.js';
import { tc, details } from '../support/testcases.js';
import { ADMIN } from '../support/env.js';
import { downloadsDuring, expectPdf } from '../support/files.js';
import { lastMonth, today } from '../support/dates.js';
import { tenantsOverTime } from '../support/scenarios.js';

const INVOICE = /^collection-invoice-CL-\d{8}-\d+\.pdf$/;

test.describe('Rent collection', () => {
  test.beforeEach(async ({ api }) => {
    await api.reset();
  });

  test(tc('TC-023'), details('TC-023'), async ({ app, api }) => {
    await api.property({ name: 'Green View 1A', rent: 20000, tenant: true });
    await app.loginAs(ADMIN, 'rent');
    await expect(app.rent.cell('Green View 1A', 'Due rent')).toHaveText('৳20,000');
    await app.rent.rowButton('Green View 1A', 'Collect').click();
    const form = app.rent.paymentForm();
    await expect(app.field('Amount', form)).toHaveValue('20000');
    await expect(app.field('Method', form)).toHaveValue('cash');
    const invoice = await app.download(() => form.getByRole('button', { name: 'Save collection' }).click());
    await expectPdf(invoice, INVOICE);
    await expect(app.rent.cell('Green View 1A', 'Collected')).toContainText('৳20,000');
    await expect(app.rent.status('Green View 1A')).toHaveText('Collected');
    await expect(app.rent.cell('Green View 1A', 'Due rent')).toHaveText('৳0');
  });

  test(tc('TC-024'), details('TC-024'), async ({ app, api }) => {
    await api.property({ name: 'Green View 1A', rent: 20000, tenant: true });
    await app.loginAs(ADMIN, 'rent');
    await expectPdf(await app.rent.collect('Green View 1A', 8000), INVOICE);
    await expect(app.rent.cell('Green View 1A', 'Collected')).toContainText('৳8,000');
    await expect(app.rent.cell('Green View 1A', 'Due rent')).toHaveText('৳12,000');
    await expect(app.rent.status('Green View 1A')).toHaveText('Partially collected');
    await expect(app.rent.cell('Green View 1A', 'Status')).toContainText('৳12,000 left');
  });

  test(tc('TC-025'), details('TC-025'), async ({ app, api }) => {
    const p = await api.property({ name: 'Green View 1A', rent: 20000, tenant: true });
    await api.collect(p.id, 8000);
    await app.loginAs(ADMIN, 'rent');
    await app.rent.rowButton('Green View 1A', 'Collect').click();
    await expect(app.field('Amount', app.rent.paymentForm())).toHaveValue('12000'); // the rest is filled in
    await app.download(() => app.rent.paymentForm().getByRole('button', { name: 'Save collection' }).click());
    await expect(app.rent.cell('Green View 1A', 'Due rent')).toHaveText('৳0');
    await expect(app.rent.cell('Green View 1A', 'Collected')).toContainText('৳20,000');
    await expect(app.rent.status('Green View 1A')).toHaveText('Collected');
  });

  test(tc('TC-026'), details('TC-026'), async ({ app, api, page }) => {
    await api.property({ name: 'Flat 1', rent: 18500, tenant: true });
    await api.property({ name: 'Flat 2', rent: 22500, tenant: true });
    await api.property({ name: 'Flat 3', rent: 20000, tenant: true });
    await app.loginAs(ADMIN, 'rent');
    await app.rent.tick('Flat 1', 'Flat 2', 'Flat 3');
    await expect(app.rent.selectedCount).toHaveText('3/3');
    await app.rent.bulkButton('Collect selected').click();
    const form = app.rent.bulkForm();
    await expect(form.locator('.bulk-total')).toHaveText('Total ৳61,000');
    const invoices = await downloadsDuring(page, 3, () => form.getByRole('button', { name: 'Collect ৳61,000' }).click());
    expect(invoices).toHaveLength(3);
    for (const file of invoices) await expectPdf(file, INVOICE);
    await expect(form).toBeHidden();
    for (const name of ['Flat 1', 'Flat 2', 'Flat 3']) await expect(app.rent.status(name)).toHaveText('Collected');
    await expect(app.cardValue('Collected')).toHaveText('৳61,000');
  });

  test(tc('TC-027'), details('TC-027'), async ({ app, api }) => {
    for (let i = 1; i <= 10; i++) await api.property({ name: `Shop ${i}`, type: 'shop', rent: 10000, tenant: true });
    await api.property({ name: 'Flat 1', rent: 20000, tenant: true });
    await api.property({ name: 'Flat 2', rent: 20000, tenant: true });
    await app.loginAs(ADMIN, 'rent');
    await app.rent.filterType('Shops');
    await expect(app.rent.rows).toHaveCount(10);
    await app.rent.selectAll.check();
    await expect(app.rent.selectedCount).toHaveText('10/10');
    await expect(app.rent.bulkButton('Collect selected')).toHaveText('Collect selected · ৳100,000');
    // The apartments, not shown, were not ticked
    await app.rent.filterType('All');
    await expect(app.rent.selectedCount).toHaveText('10/12');
    await expect(app.rent.row('Flat 1').getByRole('checkbox')).not.toBeChecked();
  });

  test(tc('TC-028'), details('TC-028'), async ({ app, api }) => {
    const p = await api.property({ name: 'Green View 1A', rent: 20000, tenant: true });
    await api.collect(p.id, 20000);
    await app.loginAs(ADMIN, 'rent');
    const history = await app.rent.openHistory('Green View 1A');
    await expect(app.rent.historyTab(history, 'Collected')).toHaveAttribute('aria-pressed', 'true');
    await history.getByRole('button', { name: 'Change' }).click();
    const form = app.dialog('Edit collection · Green View 1A');
    await app.field('Amount', form).fill('19000');
    await form.getByRole('button', { name: 'Save collection' }).click();
    await expect(history.locator('td[data-label="Amount"]')).toHaveText('৳19,000');
    await history.getByRole('button', { name: 'Close' }).click();
    await expect(app.rent.cell('Green View 1A', 'Due rent')).toHaveText('৳1,000');
    await expect(app.rent.status('Green View 1A')).toHaveText('Partially collected');
  });

  test(tc('TC-029'), details('TC-029'), async ({ app, api }) => {
    const p = await api.property({ name: 'Green View 1A', rent: 20000, tenant: true });
    const payment = await api.collect(p.id, 20000);
    await app.loginAs(ADMIN, 'rent');
    const history = await app.rent.openHistory('Green View 1A');
    await history.getByRole('button', { name: 'Change' }).click();
    const form = app.dialog('Edit collection · Green View 1A');
    const invoice = await app.download(() => form.getByRole('button', { name: '⬇ Download summary invoice (PDF)' }).click());
    // The number is CL-<paid on date>-<collection id>; the page itself is a picture of the summary
    await expectPdf(invoice, new RegExp(`^collection-invoice-CL-${today().replaceAll('-', '')}-${payment.id}\\.pdf$`));
  });

  test(tc('TC-030'), details('TC-030'), async ({ app, api }) => {
    const p = await api.property({ name: 'Green View 1A', rent: 20000, tenant: true });
    await api.collect(p.id, 20000);
    await app.loginAs(ADMIN, 'rent');
    const history = await app.rent.openHistory('Green View 1A');
    await history.getByRole('button', { name: 'Cancel', exact: true }).click();
    const ask = app.dialog('Cancel this collection?');
    await expect(ask).toContainText('৳20,000');
    await ask.getByRole('button', { name: 'Yes, cancel it' }).click();
    await expect(history.getByText('Nothing collected.')).toBeVisible();
    await expect(app.rent.historyTab(history, 'Collected')).toHaveText('Collected (0)');
    await history.getByRole('button', { name: 'Close' }).click();
    await expect(app.rent.cell('Green View 1A', 'Due rent')).toHaveText('৳20,000');
  });

  test(tc('TC-108'), details('TC-108'), async ({ app, api }) => {
    await api.property({ name: 'Empty Flat', rent: 15000 });
    const paid = await api.property({ name: 'Paid Flat', rent: 20000, tenant: true });
    await api.collect(paid.id, 20000);
    await app.loginAs(ADMIN, 'rent');
    await expect(app.rent.status('Empty Flat')).toHaveText('Vacant');
    await expect(app.rent.status('Paid Flat')).toHaveText('Collected');
    await expect(app.rent.rowButton('Empty Flat', 'Collect')).toHaveCount(0);
    await expect(app.rent.rowButton('Paid Flat', 'Collect')).toHaveCount(0);
    await expect(app.rent.rowButton('Paid Flat', 'History')).toBeVisible();
  });

  test(tc('TC-109'), details('TC-109'), async ({ app, api }) => {
    await api.property({ name: 'Green View 1A', rent: 20000, tenant: true });
    await app.loginAs(ADMIN, 'rent');
    await app.rent.rowButton('Green View 1A', 'Collect').click();
    const form = app.rent.paymentForm();
    await app.field('Amount', form).fill('0');
    await form.getByRole('button', { name: 'Save collection' }).click();
    await expect(form).toBeVisible();
    expect(await app.field('Amount', form).evaluate((el) => el.validity.rangeUnderflow)).toBe(true);
    // The server refuses it too
    const p = await api.findProperty('Green View 1A');
    const r = await api.call('POST', '/payments', { property_id: p.id, period: p.period ?? today().slice(0, 7), amount: 0, paid_on: today(), method: 'cash' });
    expect(r.status).toBe(400);
    expect(r.body.error).toBe('Amount must be greater than 0');
  });

  test(tc('TC-110'), details('TC-110'), async ({ app, api }) => {
    const p = await api.property({ name: 'Green View 1A', rent: 20000, tenant: true });
    await api.backdate([p.id], 1); // last month is charged too
    await api.collect(p.id, 20000, { period: lastMonth() });
    await api.send([{ property_id: p.id, amount: 20000 }], lastMonth());
    await api.collect(p.id, 20000);
    await app.loginAs(ADMIN, 'rent');
    const history = await app.rent.openHistory('Green View 1A');
    await expect(app.rent.historyTab(history, 'Collected')).toHaveText('Collected (1)');
    await expect(app.rent.historyTab(history, 'Pending')).toHaveText('Pending (1)');
    await expect(app.rent.historyTab(history, 'Received')).toHaveText('Received (0)');
  });

  test(tc('TC-144'), details('TC-144'), async ({ app, api }) => {
    const { m } = await tenantsOverTime(api);
    await app.loginAs(ADMIN, 'rent');
    await app.rent.showMonth(m(-2));
    await expect(app.rent.cell('Lake View 3B', 'Due rent')).toHaveText('৳30,000');
    await expectPdf(await app.rent.collect('Lake View 3B'), INVOICE);
    await expect(app.rent.paymentForm()).toBeHidden();
    await expect(app.rent.status('Lake View 3B')).toHaveText('Collected');
    await expect(app.rent.cell('Lake View 3B', 'Due rent')).toHaveText('৳0');
    await app.rent.showMonth(m(0));
    await expect(app.rent.cell('Lake View 3B', 'Tenant')).toContainText('Karim');
    await expect(app.rent.cell('Lake View 3B', 'Due rent')).toHaveText('৳15,000');
  });
});
