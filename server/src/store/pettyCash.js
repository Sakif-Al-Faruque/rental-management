import { HttpError } from '../validate.js';
import { isSpent } from './requests.js';

// Petty cash is taken from the rent received, the same amount every month until the admin changes it.
// rows: [{ period, amount }], oldest first, each from the month it was set in.

/** What counts as used in a month: paid from it since the amount was last added to it (never below 0) */
export const usedSinceAdded = (rows, period, used) => Math.max(0, Math.round((used - (rows.find((r) => r.period === period)?.used_before ?? 0)) * 100) / 100);

/** The used amount of a month or year: see usedSinceAdded. expenses: the ones of that range */
export function usedOf(rows, { periodFrom, periodTo }, expenses) {
  const months = new Set(expenses.map((e) => e.spent_on.slice(0, 7)));
  for (const r of rows) if (r.period >= periodFrom && r.period <= periodTo) months.add(r.period);
  return Math.round([...months].reduce((s, m) => s + usedSinceAdded(rows, m, paidFromPettyCash(expenses.filter((e) => e.spent_on.startsWith(m)))), 0) * 100) / 100;
}

/** The petty cash of one month; null before it was ever set */
export const pettyCashIn = (rows, period) => rows.findLast((r) => r.period <= period)?.amount ?? null;

/** One month, or a whole year up to the current month. null when there is none. */
export function pettyCashOf(rows, { periodFrom, periodTo }, currentMonth) {
  if (periodFrom === periodTo) return pettyCashIn(rows, periodFrom);
  const amounts = Array.from({ length: 12 }, (_, i) => `${periodFrom.slice(0, 4)}-${String(i + 1).padStart(2, '0')}`)
    .filter((period) => period <= currentMonth)
    .map((period) => pettyCashIn(rows, period))
    .filter((amount) => amount !== null);
  return amounts.length ? Math.round(amounts.reduce((s, a) => s + a, 0) * 100) / 100 : null;
}

const round = (n) => Math.round(n * 100) / 100;
const taka = (n) => `৳${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
const monthName = (period) => new Date(`${period}-01T00:00:00Z`).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** What was paid from the petty cash: expenses confirmed with the Cash button */
export const paidFromPettyCash = (expenses) => round(expenses.filter((e) => e.petty_cash && isSpent(e)).reduce((s, e) => s + Number(e.amount), 0));

/**
 * Throws unless the petty cash of the month still has the amount.
 * used: what the other expenses of the month already took from it.
 */
export function checkPettyCash(rows, period, used, amount) {
  const set = pettyCashIn(rows, period);
  if (set === null) throw new HttpError(409, `No petty cash is set for ${monthName(period)}, so this expense can't be paid from it.`);
  const left = round(set - usedSinceAdded(rows, period, used));
  if (round(amount) > left) {
    throw new HttpError(409, `Not enough petty cash: ${taka(Math.max(0, left))} is left for ${monthName(period)}, but this expense is ${taka(round(amount))}.`);
  }
}
