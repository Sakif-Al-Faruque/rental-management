// The rent each tenant owes. On the 1st of every month the property's rent is added to what its tenant owes
// (one "charge" per property and month); payments take it off again. Used by both stores.
import { todayInBangladesh } from '../validate.js';

const cents = (n) => Math.round(n * 100) / 100;
const nextPeriod = (period, step = 1) => {
  const [y, m] = period.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + step, 1)).toISOString().slice(0, 7);
};

export const currentPeriod = () => todayInBangladesh().slice(0, 7);

// The first month of which the tenant was there on the 1st
function firstPeriod({ onboarded_on }) {
  if (!onboarded_on) return '0000-00'; // not known: tenants from before this was recorded
  const period = onboarded_on.slice(0, 7);
  return onboarded_on.endsWith('-01') ? period : nextPeriod(period);
}

const addedIn = ({ created_at }) => {
  const date = created_at instanceof Date ? created_at : new Date(`${String(created_at).replace(' ', 'T')}Z`);
  return new Date(date.getTime() + 6 * 60 * 60 * 1000).toISOString().slice(0, 7);
};

/**
 * What to change so that every month up to now is charged. The server may have been asleep on the 1st, so this
 * runs whenever the rents are read, and before a rent changes.
 * tenant: the current one, or null; charges: those of the property; paid: Map of period -> amount paid for it.
 * Returns { add: [{ period, amount }], take: [charge], drop: [charge] }; "take" moves a charge to this tenant.
 */
export function planCharges({ rent, tenant, charges, paid, now = currentPeriod() }) {
  const plan = { add: [], take: [], drop: [] };
  if (!tenant) return plan;
  const first = firstPeriod(tenant);
  const added = addedIn(tenant);
  const byPeriod = new Map(charges.map((c) => [c.period, c]));
  const mine = charges.filter((c) => c.tenant_id === tenant.id);

  plan.drop = mine.filter((c) => c.period < first); // the onboarding day was corrected
  for (let period = first > added ? first : added; period <= now; period = nextPeriod(period)) {
    const charge = byPeriod.get(period);
    if (!charge) plan.add.push({ period, amount: rent });
    else if (charge.tenant_id !== tenant.id) plan.take.push(charge); // charged to a tenant who has left
  }

  // A tenant who was here before the app kept count: go back to the last month that was paid. What is older counts
  // as settled, because its rent may have been different; for the same reason 90% of today's rent counts as paid.
  const oldest = [...paid.keys()].sort()[0];
  if (!mine.length && oldest) {
    for (let period = nextPeriod(added, -1); period >= first && period >= oldest; period = nextPeriod(period, -1)) {
      if (byPeriod.has(period) || (paid.get(period) ?? 0) >= rent * 0.9) break;
      plan.add.push({ period, amount: rent });
    }
  }
  return plan;
}

/**
 * What the tenant owes, seen from a month. A payment first covers the month it was made for; anything above that
 * month's rent covers the oldest unpaid months.
 * charge: the rent added in this month (null if none); charge_due: what is left of it
 * due_amount, due_months: everything still unpaid up to and including this month
 */
export function duesOf({ tenant, charges, paid, month }) {
  const open = charges
    .filter((c) => tenant && c.tenant_id === tenant.id)
    .sort((a, b) => a.period.localeCompare(b.period))
    .map((c) => ({ period: c.period, amount: c.amount, left: cents(c.amount - (paid.get(c.period) ?? 0)) }));
  let extra = open.reduce((s, c) => s + Math.max(0, -c.left), 0);
  for (const c of open) {
    c.left = Math.max(0, c.left);
    const used = Math.min(extra, c.left);
    c.left = cents(c.left - used);
    extra -= used;
  }
  const due = open.filter((c) => c.period <= month && c.left > 0);
  // Rent of earlier months that was still unpaid when this month began. Paying it during this month counts
  // for this month, so those payments don't lower it.
  const before = open.filter((c) => c.period < month);
  const prevDue = cents(Math.max(0, before.reduce((s, c) => s + c.amount - (paid.get(c.period) ?? 0), 0)));
  const own = open.find((c) => c.period === month);
  return {
    charge: own?.amount ?? null,
    charge_due: own?.left ?? 0,
    due_amount: cents(due.reduce((s, c) => s + c.left, 0)),
    due_months: due.length,
    prev_due: prevDue,
    due_periods: due.map((c) => ({ period: c.period, amount: c.left })), // which months are unpaid, and how much of each
  };
}
