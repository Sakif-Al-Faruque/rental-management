// Ready-made data that several test files use, set up through the API
import { firstOf, shiftMonth, thisMonth } from './dates.js';

/** A month with income 100,000 (received rent) and expenses 30,000: profit 70,000 */
export async function profitOf70k(api) {
  const p = await api.property({ name: 'Big Shop', type: 'shop', rent: 100000, tenant: true });
  await api.collectAndReceive(p.id, 100000);
  await api.confirmedExpense({ propertyId: p.id, amount: 30000, description: 'Roof repair' });
  return p;
}

/**
 * Lake View 3B (rent 15,000) and its tenants, by month (M = this month):
 *   M-4 to M-2  Rina: moved in on the 1st of M-4, paid M-4, archived on the 10th of M-2: owes M-3 and M-2
 *   M-1         empty
 *   M           Karim: moved in on the 1st, owes M
 */
export async function tenantsOverTime(api) {
  const m = (n) => shiftMonth(thisMonth(), n);
  const property = await api.property({ name: 'Lake View 3B', rent: 15000 });
  const archivedOn = `${m(-2)}-10`;
  await api.tenantHistory(property, [
    { name: 'Rina', from: firstOf(m(-4)), left: archivedOn },
    { name: 'Karim', from: firstOf(m(0)) },
  ]);
  await api.collect(property.id, 15000, { period: m(-4) });
  return { property, m, archivedOn };
}

/** How the Rent page writes an archive date: "10 Oct 2026" */
export const archiveDate = (day) => new Date(`${day}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
