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

export function monthLabel(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

export function shiftMonth(month, delta) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

// vacant | paid | partial | overdue | due
export function rentStatus(p, month) {
  if (!p.tenant_name) return 'vacant';
  if (p.paid_amount >= p.monthly_rent) return 'paid';
  if (p.paid_amount > 0) return 'partial';
  const cur = currentMonth();
  const late = month < cur || (month === cur && new Date().getDate() > p.due_day);
  return late ? 'overdue' : 'due';
}

export const STATUS_LABEL = {
  vacant: 'Vacant',
  paid: 'Paid',
  partial: 'Partial',
  overdue: 'Overdue',
  due: 'Due',
};

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export const EXPENSE_CATEGORIES = [
  ['maintenance', 'Maintenance'],
  ['repair', 'Repair'],
  ['utilities', 'Utilities'],
  ['tax', 'Tax'],
  ['insurance', 'Insurance'],
  ['cleaning', 'Cleaning'],
  ['other', 'Other'],
];
export const CATEGORY_LABEL = Object.fromEntries(EXPENSE_CATEGORIES);
