// Dates as the app sees them: Bangladesh time (UTC+6)
const bd = () => new Date(Date.now() + 6 * 60 * 60 * 1000);

export const today = () => bd().toISOString().slice(0, 10);
export const dayOfMonth = () => bd().getUTCDate();
export const thisMonth = () => today().slice(0, 7);

/** YYYY-MM, moved by n months */
export function shiftMonth(month, n) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}
export const lastMonth = () => shiftMonth(thisMonth(), -1);
export const nextMonth = () => shiftMonth(thisMonth(), 1);
export const firstOf = (month) => `${month}-01`;

/** "December 2026" */
export const monthName = (month) => new Date(`${month}-01T00:00:00Z`).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** ৳ amounts as the app shows them: ৳20,000 */
export const money = (n) => `${n < 0 ? '-' : ''}৳${Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
