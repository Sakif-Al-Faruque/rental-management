// Bangladeshi taka (BDT). Change this to show another currency.
export const CURRENCY_SYMBOL = '৳';

export const money = (n) => {
  const v = Number(n || 0);
  return `${v < 0 ? '-' : ''}${CURRENCY_SYMBOL}${Math.abs(v).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
};

// Short form for chart axes: ৳45K, -৳8.2K
export const moneyCompact = (n) => {
  const v = Number(n || 0);
  return `${v < 0 ? '-' : ''}${CURRENCY_SYMBOL}${Math.abs(v).toLocaleString(undefined, { notation: 'compact', maximumFractionDigits: 1 })}`;
};

const pad = (n) => String(n).padStart(2, '0');

export function currentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Today in Bangladesh (UTC+6 all year), whatever the computer's time zone is
export const todayInBangladesh = () => new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString().slice(0, 10);

export function monthLabel(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

export function shiftMonth(month, delta) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

// vacant | paid | pending | received | partial | overdue | due | clear
// The server works out what is owed (server/src/store/dues.js)
export function rentStatus(p, month) {
  if (!p.tenant_name) return 'vacant';
  // "clear": nothing was owed for this month, such as when the tenant moved in after the 1st
  if (!p.due_amount) {
    if (p.charge === null && p.paid_amount < p.monthly_rent) return 'clear';
    // Where the money is now. It counts as collected until all of it was sent on.
    if (p.collected_amount || !p.paid_amount) return 'paid';
    return p.pending_amount ? 'pending' : 'received';
  }
  if (p.due_months > (p.charge_due > 0 ? 1 : 0)) return 'overdue'; // an earlier month is unpaid
  if (p.charge_due < p.charge) return 'partial';
  const cur = currentMonth();
  const late = month < cur || (month === cur && new Date().getDate() > p.due_day);
  return late ? 'overdue' : 'due';
}

export const STATUS_LABEL = {
  vacant: 'Vacant',
  paid: 'Collected',
  pending: 'Pending',
  received: 'Received',
  partial: 'Partially collected',
  overdue: 'Overdue',
  due: 'Due',
  clear: 'No due',
};

export const PAYMENT_METHODS = [
  ['cash', 'Cash'],
  ['bank', 'Bank transfer'],
  ['mobile', 'Mobile payment'],
  ['cheque', 'Cheque'],
];

export const METHOD_LABEL = Object.fromEntries(PAYMENT_METHODS);

// on: the date the user chose; at: when it was saved. The time is only added when both are the same day in Bangladesh,
// as it says nothing about a payment that was entered later.
export function dateAndTime(on, at) {
  if (!at) return on;
  const time = new Date(at.includes('T') ? at : `${at.replace(' ', 'T')}Z`);
  const zone = { timeZone: 'Asia/Dhaka' };
  if (time.toLocaleDateString('en-CA', zone) !== on) return on;
  return `${on}, ${time.toLocaleTimeString(undefined, { ...zone, hour: 'numeric', minute: '2-digit' }).replace(/\s/g, '\u00a0')}`; // never split over two lines
}

// The month a payment of due rent is recorded for: the one on screen, but not one that has yet to begin
export const payMonth = (month) => (month < currentMonth() ? month : currentMonth());

// Who recorded a payment; payments from before there were accounts have no name
export const collectedBy = (names) => (names.some(Boolean) ? `collected by ${names.map(collectorName).join(', ')}` : 'collector not recorded');
export const collectorName = (name) => name ?? 'Not recorded';

export const monthsDue = (n) => `${n} ${n === 1 ? 'month' : 'months'} due`;

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

// Where properties can be. The server accepts the same values (server/src/validate.js).
export const LOCATIONS = [
  ['dhaka', 'DHAKA'],
  ['ishwardi', 'ISHWARDI'],
];
export const LOCATION_LABEL = Object.fromEntries(LOCATIONS);

// The built-in ones. The admin can add more; those are stored and shown by their name.
export const EXPENSE_CATEGORIES = [
  ['maintenance', 'Maintenance'],
  ['repair', 'Repair'],
  ['utilities', 'Utilities'],
  ['tax', 'Tax'],
  ['insurance', 'Insurance'],
  ['cleaning', 'Cleaning'],
  ['withdrawal', 'Withdrawal'], // profit taken out by the admin, on the dashboard
  ['other', 'Other'],
];
export const CATEGORY_LABEL = Object.fromEntries(EXPENSE_CATEGORIES);
/** The built-in categories that were not edited into an added one. added: [{ name, petty_cash, replaces }] */
export const builtInCategories = (added) => EXPENSE_CATEGORIES.filter(([value]) => !added.some((c) => c.replaces === value));

// [status, label, badge style]
export const EXPENSE_STATUSES = [
  ['pending', 'Request pending', 'pending'],
  ['confirmed', 'Confirmed', 'received'],
  ['later', 'Later', 'due'],
];
/** Expenses from before requests existed count as confirmed. Withdrawals need no confirmation and have no status. */
export const expenseStatus = (expense) => expense.status ?? (expense.category === 'withdrawal' ? null : 'confirmed');
/** A request that the admin has not confirmed yet. It doesn't count as an expense. */
export const isWaiting = (expense) => ['pending', 'later'].includes(expense.status);
