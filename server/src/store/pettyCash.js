// Petty cash is taken from the rent received, the same amount every month until the admin changes it.
// rows: [{ period, amount }], oldest first, each from the month it was set in.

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
