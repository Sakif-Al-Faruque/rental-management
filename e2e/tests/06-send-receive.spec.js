import { test, expect } from '../support/fixtures.js';
import { tc, details } from '../support/testcases.js';
import { ADMIN, STAFF } from '../support/env.js';

const NAME = 'Lake View 3B';

test.describe('Send & receive collections', () => {
  let property;

  // A staff property with 16,000 collected by the staff
  test.beforeEach(async ({ api }) => {
    await api.reset();
    await api.createStaff();
    const staff = await api.as(STAFF);
    property = await staff.property({ name: NAME, rent: 16000, tenant: true });
    await staff.collect(property.id, 16000);
    api.staff = staff;
  });
  const item = () => [{ property_id: property.id, amount: 16000 }];

  test(tc('TC-031'), details('TC-031'), async ({ app }) => {
    await app.loginAs(STAFF, 'rent');
    await expect(app.rent.status(NAME)).toHaveText('Collected');
    await app.rent.tick(NAME);
    await app.rent.bulkButton('Send collection').click();
    const form = app.rent.bulkForm();
    await expect(form).toHaveAccessibleName('Send collection of 1 property');
    await form.getByRole('button', { name: 'Send ৳16,000' }).click();
    await expect(form).toBeHidden();
    await expect(app.rent.status(NAME)).toHaveText('Pending');
    const history = await app.rent.openHistory(NAME);
    await expect(app.rent.historyTab(history, 'Pending')).toHaveText('Pending (1)');
    await expect(history.locator('td[data-label="Amount"]')).toHaveText('৳16,000');
    await expect(history.locator('td[data-label="Sent by"]')).toContainText(STAFF.username);
  });

  test(tc('TC-032'), details('TC-032'), async ({ app, api }) => {
    await api.staff.send(item());
    await app.loginAs(STAFF, 'rent');
    const history = await app.rent.openHistory(NAME);
    await expect(app.rent.historyTab(history, 'Pending')).toHaveAttribute('aria-pressed', 'true');
    await expect(history.locator('tbody tr')).toHaveCount(1);
    await expect(history.getByRole('button', { name: 'Change', exact: true })).toHaveCount(0);
    await expect(history.getByRole('button', { name: 'Receive', exact: true })).toHaveCount(0);
    await expect(history.getByRole('button', { name: 'Cancel', exact: true })).toHaveCount(0);
    // Nor through the API
    const [payment] = (await api.staff.ok('GET', `/properties/${property.id}/payments`));
    expect((await api.staff.call('PUT', `/payments/${payment.id}`, { property_id: property.id, period: payment.period, amount: 15000, paid_on: payment.paid_on, method: 'cash' })).status).toBe(409);
  });

  test(tc('TC-033'), details('TC-033'), async ({ app, api }) => {
    await api.staff.send(item());
    await app.loginAs(ADMIN, 'rent');
    await expect(app.cardValue('Received')).toHaveText('৳0');
    await expect(app.rent.status(NAME)).toHaveText('Pending');
    await app.rent.tick(NAME);
    await app.rent.bulkButton('Receive collection').click();
    const form = app.rent.bulkForm();
    await form.getByRole('button', { name: 'Receive ৳16,000' }).click();
    await expect(form).toBeHidden();
    await expect(app.rent.status(NAME)).toHaveText('Received');
    await expect(app.cardValue('Received')).toHaveText('৳16,000');
  });

  test(tc('TC-034'), details('TC-034'), async ({ app, api }) => {
    await api.staff.send(item());
    await api.receive(item());
    await app.loginAs(ADMIN, 'rent');
    await expect(app.cardValue('Received')).toHaveText('৳16,000');
    const history = await app.rent.openHistory(NAME);
    await app.rent.historyTab(history, 'Received').click();
    await history.getByRole('button', { name: 'Cancel', exact: true }).click();
    await app.dialog('Cancel the receiving?').getByRole('button', { name: 'Yes, cancel it' }).click();
    await expect(app.rent.historyTab(history, 'Pending')).toHaveText('Pending (1)');
    await expect(app.rent.historyTab(history, 'Received')).toHaveText('Received (0)');
    await history.getByRole('button', { name: 'Close' }).click();
    await expect(app.rent.status(NAME)).toHaveText('Pending');
    await expect(app.cardValue('Received')).toHaveText('৳0');
  });

  test(tc('TC-111'), details('TC-111'), async ({ app, api }) => {
    await api.staff.send(item());
    await app.loginAs(STAFF, 'rent');
    await app.rent.tick(NAME);
    await expect(app.rent.selectedCount).toHaveText('1/1');
    await expect(app.rent.bulkButton('Receive collection')).toHaveCount(0);
    await expect(app.rent.selectBar.getByRole('button')).toHaveCount(0);
    // The server refuses it too
    expect((await api.staff.call('POST', '/payments/receive', { period: property.period ?? new Date().toISOString().slice(0, 7), on: '2026-01-01', method: 'cash', items: item() })).status).toBe(403);
  });

  test(tc('TC-112'), details('TC-112'), async ({ app, api }) => {
    await api.staff.send(item());
    await app.loginAs(ADMIN, 'rent');
    const history = await app.rent.openHistory(NAME);
    await history.getByRole('button', { name: 'Cancel', exact: true }).click();
    await app.dialog('Cancel the sending?').getByRole('button', { name: 'Yes, cancel it' }).click();
    await expect(app.rent.historyTab(history, 'Collected')).toHaveText('Collected (1)');
    await expect(app.rent.historyTab(history, 'Pending')).toHaveText('Pending (0)');
    await history.getByRole('button', { name: 'Close' }).click();
    await expect(app.rent.status(NAME)).toHaveText('Collected');
    await app.rent.tick(NAME);
    await expect(app.rent.bulkButton('Send collection')).toHaveText('Send collection · ৳16,000');
  });

  test(tc('TC-113'), details('TC-113'), async ({ app, api }) => {
    await api.staff.send(item());
    await app.loginAs(ADMIN, 'rent');
    const history = await app.rent.openHistory(NAME);
    await history.getByRole('button', { name: 'Receive', exact: true }).click();
    const form = app.dialog('Please confirm sent amount');
    await expect(app.field('Amount', form)).toHaveValue('৳16,000');
    await form.getByRole('button', { name: 'Received', exact: true }).click();
    await expect(app.rent.historyTab(history, 'Received')).toHaveText('Received (1)');
    await history.getByRole('button', { name: 'Close' }).click();
    await expect(app.rent.status(NAME)).toHaveText('Received');
    await expect(app.cardValue('Received')).toHaveText('৳16,000');
  });
});
