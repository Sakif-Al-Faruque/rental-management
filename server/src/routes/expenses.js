import { Router } from 'express';
import { getStore } from '../store/index.js';
import { HttpError, parseExpense, parseId, parsePeriod } from '../validate.js';
import { requireAdmin } from '../auth.js';
import { logReads } from '../reads.js';

const router = Router();
const handle = (fn) => (req, res, next) => fn(req, res).catch(next);

async function checkProperty(expense, user) {
  if (expense.property_id !== null && !(await getStore().getProperty(expense.property_id, user))) {
    throw new HttpError(404, 'Property not found');
  }
}

// Expenses for a month or year: ?period=YYYY-MM or ?period=YYYY
router.get('/', handle(async (req, res) => {
  const rows = await getStore().listExpenses(parsePeriod(req.query.period), req.user);
  await logReads(req.user, 'expense', rows);
  res.json(rows);
}));

// Per-property rent collected vs. expenses for the period
router.get('/summary', handle(async (req, res) => {
  const range = parsePeriod(req.query.period);
  const store = getStore();
  const [properties, expenses, rent] = await Promise.all([
    store.listProperties(range.periodTo, req.user),
    store.listExpenses(range, req.user),
    store.rentCollected(range, req.user),
  ]);
  const rentBy = new Map(rent.map((r) => [r.property_id, r.total]));
  const expenseBy = new Map();
  let general = 0;
  for (const e of expenses) {
    if (e.property_id === null) general += e.amount;
    else expenseBy.set(e.property_id, (expenseBy.get(e.property_id) || 0) + e.amount);
  }
  res.json({
    properties: properties.map((p) => ({
      id: p.id,
      name: p.name,
      type: p.type,
      rent_collected: rentBy.get(p.id) || 0,
      expenses: expenseBy.get(p.id) || 0,
    })),
    general_expenses: general,
  });
}));

router.post('/', handle(async (req, res) => {
  const expense = parseExpense(req.body);
  await checkProperty(expense, req.user);
  res.status(201).json(await getStore().createExpense(expense, req.user));
}));

router.put('/:id', handle(async (req, res) => {
  const expense = parseExpense(req.body);
  await checkProperty(expense, req.user);
  const row = await getStore().updateExpense(parseId(req.params.id), expense, req.user);
  if (!row) throw new HttpError(404, 'Expense not found');
  res.json(row);
}));

router.delete('/:id', requireAdmin, handle(async (req, res) => {
  if (!(await getStore().deleteExpense(parseId(req.params.id), req.user))) throw new HttpError(404, 'Expense not found');
  res.status(204).end();
}));

export default router;
