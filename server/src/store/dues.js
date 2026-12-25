// The rent each tenant owes. On the 1st of every month the property's rent is added to what its tenant owes
// (one "charge" per property and month); payments take it off again. Used by both stores.
import { todayInBangladesh } from '../validate.js';

const cents = (n) => Math.round(n * 100) / 100;
const nextPeriod = (period, step = 1) => {
  const [y, m] = period.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + step, 1)).toISOString().slice(0, 7);
};

export const currentPeriod = () => todayInBangladesh().slice(0, 7);

// ---- Rent rates: the rent can differ from month to month ----
// A rate is the rent of a property from its month on, until the month of the next rate (see models.js). A property
// without rates has the same rent in every month: its monthly_rent. The first time the rent is changed, the old rent
// is kept as a rate from ALWAYS, so earlier months keep it.
export const ALWAYS = '1900-01';

/** The rent of a property in a month. rates: [{ period, amount }] of that property */
export function rentIn(property, rates, period) {
  let rate = null;
  for (const r of rates) if (r.period <= period && (!rate || r.period > rate.period)) rate = r;
  return Number(rate ? rate.amount : property.monthly_rent);
}

/**
 * What setting the rent `amount` from month `from` changes, or null if that month already has this rent.
 * The rent then holds from `from` until the next later rate, which stays. The rent charged for those months
 * changes with it, also for months that are paid: what was paid then covers more or less of them.
 * Returns { set: rates to add or overwrite, reprice: charges whose amount becomes `amount`, current: the rent of this
 * month afterwards (the property's monthly_rent), change: [old, new] for the log }.
 */
export function planRate(property, rates, charges, from, amount, now = currentPeriod()) {
  const before = rentIn(property, rates, from);
  if (before === amount) return null;
  const set = [...(rates.length ? [] : [{ period: ALWAYS, amount: Number(property.monthly_rent) }]), { period: from, amount }];
  const after = [...rates.filter((r) => !set.some((s) => s.period === r.period)), ...set];
  const until = after.map((r) => r.period).filter((p) => p > from).sort()[0] ?? '9999-12';
  return {
    set,
    reprice: charges.filter((c) => c.period >= from && c.period < until && Number(c.amount) !== amount),
    current: rentIn(property, after, now),
    change: [`${from}: ${before}`, `${from}: ${amount}`],
  };
}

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
 * The tenant who rented the property in a month: from the month they moved in to the month they were archived,
 * both included. When one tenant left and the next moved in during the same month, it is the one charged rent for
 * that month (the one who was there on the 1st); if neither was, the newer one. null if the property was empty.
 * tenants: everyone who has rented the property; charges: those of the property.
 */
export function tenantOfMonth(tenants, charges, month) {
  const there = tenants.filter((t) => {
    const from = t.onboarded_on ? String(t.onboarded_on).slice(0, 7) : addedIn(t);
    return from <= month && (!t.left_on || String(t.left_on).slice(0, 7) >= month);
  });
  const charged = charges.find((c) => c.period === month && there.some((t) => t.id === c.tenant_id));
  if (charged) return there.find((t) => t.id === charged.tenant_id);
  const start = (t) => String(t.onboarded_on ?? '');
  return there.sort((a, b) => start(b).localeCompare(start(a)) || b.id - a.id)[0] ?? null;
}

/**
 * What to change so that every month up to now is charged, from the tenant's first month (see firstPeriod): the
 * due rent is everything unpaid since the tenant moved in, also when they were entered into the app later. The server may have been asleep on the 1st, so this
 * runs whenever the rents are read, and before a rent changes.
 * rent(period): the rent of a month (see rentIn); tenant: the current one, or null; charges: those of the property;
 * paid: Map of period -> amount paid for it.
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
  // From the onboarding month; only a tenant without an onboarding day starts in the month they were added
  for (let period = tenant.onboarded_on ? first : added; period <= now; period = nextPeriod(period)) {
    const charge = byPeriod.get(period);
    if (!charge) plan.add.push({ period, amount: rent(period) });
    else if (charge.tenant_id !== tenant.id) plan.take.push(charge); // charged to a tenant who has left
  }

  // A tenant without an onboarding day, from before it was recorded: go back to the last month that was paid. What
  // is older counts as settled, because its rent may have been different; for the same reason 90% of the rent
  // counts as paid.
  const oldest = [...paid.keys()].sort()[0];
  if (!tenant.onboarded_on && !mine.length && oldest) {
    for (let period = nextPeriod(added, -1); period >= first && period >= oldest; period = nextPeriod(period, -1)) {
      if (byPeriod.has(period) || (paid.get(period) ?? 0) >= rent(period) * 0.9) break;
      plan.add.push({ period, amount: rent(period) });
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
