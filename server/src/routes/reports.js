import { Router } from 'express';
import { getStore } from '../store/index.js';
import { HttpError } from '../validate.js';
import { pettyCashIn, usedSinceAdded } from '../store/pettyCash.js';

const router = Router();
const handle = (fn) => (req, res, next) => fn(req, res).catch(next);
const pad = (n) => String(n).padStart(2, '0');

// Profit & loss. ?year=YYYY returns that year and the previous one month by month,
// plus yearly totals for every year that has data. Income is the rent received; petty cash is taken from it.
// What is left of the petty cash is shown as income of its own, so the rent is shown without it: nothing counts twice.
// Staff see only their own rows, so they don't see what is left of the petty cash.
router.get('/pnl', handle(async (req, res) => {
  const year = Number(req.query.year || new Date().getFullYear());
  if (!Number.isInteger(year) || year < 1900 || year > 9999) throw new HttpError(400, 'year must be YYYY');

  const store = getStore();
  const [{ income, expenses }, pettyCash] = await Promise.all([
    store.monthlyReport(req.user),
    req.user.role === 'admin' ? store.listPettyCash() : [],
  ]);

  // period -> { apartment, shop, expenses: { category: amount } }
  const byPeriod = new Map();
  const entry = (period) => {
    if (!byPeriod.has(period)) byPeriod.set(period, { apartment: 0, shop: 0, expenses: {} });
    return byPeriod.get(period);
  };
  for (const r of income) entry(r.period)[r.type] += r.total;
  for (const r of expenses) {
    const e = entry(r.period).expenses;
    e[r.category] = (e[r.category] || 0) + r.total;
  }

  const month = (period) => {
    const e = byPeriod.get(period) || { apartment: 0, shop: 0, expenses: {} };
    const incomeTotal = e.apartment + e.shop;
    // No more than was received can be put into the petty cash
    const left = Math.min(Math.max(0, (pettyCashIn(pettyCash, period) ?? 0) - usedSinceAdded(pettyCash, period, e.expenses.petty_cash ?? 0)), incomeTotal);
    const expenseTotal = Object.values(e.expenses).reduce((s, v) => s + v, 0);
    return {
      period,
      income: { rent: incomeTotal - left, petty_cash: left, total: incomeTotal },
      expenses: { ...e.expenses, total: expenseTotal },
      profit: incomeTotal - expenseTotal,
    };
  };
  const months = (y) => Array.from({ length: 12 }, (_, i) => month(`${y}-${pad(i + 1)}`));

  const years = new Map();
  for (const period of byPeriod.keys()) {
    const m = month(period);
    const y = years.get(period.slice(0, 4)) || { year: Number(period.slice(0, 4)), income: 0, expenses: 0 };
    y.income += m.income.total;
    y.expenses += m.expenses.total;
    years.set(period.slice(0, 4), y);
  }

  res.json({
    year,
    current: months(year),
    previous: months(year - 1),
    years: [...years.values()]
      .map((y) => ({ ...y, profit: y.income - y.expenses }))
      .sort((a, b) => b.year - a.year),
  });
}));

export default router;
