import { test, expect } from '../support/fixtures.js';
import { tc, details } from '../support/testcases.js';
import { ADMIN } from '../support/env.js';
import { firstOf, lastMonth, thisMonth } from '../support/dates.js';

const now = thisMonth();

test.describe('Profit & Loss', () => {
  let shop;

  test.beforeEach(async ({ api }) => {
    await api.reset();
    shop = await api.property({ name: 'Big Shop', type: 'shop', rent: 100000, tenant: true });
  });

  /** Received rent 100,000; Repair 3,800 + Cleaning 2,400 + Withdrawal 20,000 = 26,200 */
  async function month100k(api) {
    await api.collectAndReceive(shop.id, 100000);
    await api.confirmedExpense({ propertyId: shop.id, amount: 3800, description: 'Shutter', category: 'repair' });
    await api.confirmedExpense({ propertyId: shop.id, amount: 2400, description: 'Floor', category: 'cleaning' });
    await api.expense({ category: 'withdrawal', amount: 20000, description: 'Profit withdrawal' });
  }

  test(tc('TC-075'), details('TC-075'), async ({ app, api }) => {
    await api.collectAndReceive(shop.id, 100000);
    await api.addPettyCash(5000);
    await app.loginAs(ADMIN, 'pnl');
    await expect(app.pnl.cell('Received rent', now)).toHaveText('৳95,000');
    await expect(app.pnl.cell('Remaining petty cash', now)).toHaveText('৳5,000');
    await expect(app.pnl.cell('Total income', now)).toHaveText('৳100,000');
  });

  test(tc('TC-076'), details('TC-076'), async ({ app, api }) => {
    await month100k(api);
    await app.loginAs(ADMIN, 'pnl');
    await expect(app.pnl.cell('Repair', now)).toHaveText('৳3,800');
    await expect(app.pnl.cell('Cleaning', now)).toHaveText('৳2,400');
    await expect(app.pnl.cell('Withdrawal', now)).toHaveText('৳20,000');
    await expect(app.pnl.cell('Total expenses', now)).toHaveText('৳26,200');
  });

  test(tc('TC-077'), details('TC-077'), async ({ app, api }) => {
    await month100k(api);
    await app.loginAs(ADMIN, 'pnl');
    await expect(app.pnl.cell('Net profit', now)).toHaveText('৳73,800');
    await expect(app.pnl.cell('Margin', now)).toHaveText('74%');
  });

  test(tc('TC-078'), details('TC-078'), async ({ app, api }) => {
    const flat = await api.property({ name: 'Flat', rent: 20000, tenant: true });
    await api.collect(flat.id, 20000); // collected, not received
    await app.loginAs(ADMIN, 'pnl');
    await expect(app.pnl.cell('Total income', now)).toHaveText('0');
    await expect(app.cardValue(`Income ${now.slice(0, 4)}`)).toHaveText('৳0');
    await api.send([{ property_id: flat.id, amount: 20000 }]);
    await api.receive([{ property_id: flat.id, amount: 20000 }]);
    await app.pnl.goto();
    await expect(app.pnl.cell('Total income', now)).toHaveText('৳20,000');
  });

  test(tc('TC-079'), details('TC-079'), async ({ app, api }) => {
    test.skip(now.endsWith('-01'), 'In January last month is in another year.');
    // Last month: no income, 130,400 of expenses. This month: 1,050,000 received, 19,200 of expenses.
    const big = await api.property({ name: 'Tower', type: 'shop', rent: 950000, tenant: true });
    await api.confirmedExpense({ amount: 130400, description: 'Generator', spentOn: firstOf(lastMonth()) });
    await api.collectAndReceive(shop.id, 100000);
    await api.collectAndReceive(big.id, 950000);
    await api.confirmedExpense({ amount: 19200, description: 'Lift service' });
    await app.loginAs(ADMIN, 'pnl');
    await expect(app.pnl.cell('Net profit', lastMonth())).toHaveText('-৳130,400');
    await expect(app.pnl.cell('Net profit', now)).toHaveText('৳1,030,800');
    await expect(app.pnl.cell('Net profit', 'year')).toHaveText('৳900,400');
    await expect(app.cardValue(`Net profit ${now.slice(0, 4)}`)).toHaveText('৳900,400');
  });

  test(tc('TC-131'), details('TC-131'), async ({ app, api }) => {
    const flat = await api.property({ name: 'Flat', rent: 30000, tenant: true });
    await api.collectAndReceive(flat.id, 30000);
    await api.addPettyCash(50000);
    await app.loginAs(ADMIN, 'pnl');
    await expect(app.pnl.cell('Total income', now)).toHaveText('৳30,000');
    const pnl = await api.pnl();
    const month = pnl.current.find((m) => m.period === now);
    expect(month.income.total).toBe(30000);
    expect(month.income.rent + month.income.petty_cash).toBe(30000);
  });
});
