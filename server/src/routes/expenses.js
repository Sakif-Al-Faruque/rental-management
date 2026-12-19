import { Router } from 'express';
import { getStore } from '../store/index.js';
import { HttpError, parseExpense, parseId, parsePeriod } from '../validate.js';

const router = Router();
const handle = (fn) => (req, res, next) => fn(req, res).catch(next);

async function checkProperty(expense) {
  if (expense.property_id !== null && !(await getStore().getProperty(expense.property_id))) {
    throw new HttpError(404, 'Property not found');
  }
}

// Expenses for a month or year: ?period=YYYY-MM or ?period=YYYY
router.get('/', handle(async (req, res) => {
  res.json(await getStore().listExpenses(parsePeriod(req.query.period)));
}));

// Per-property rent collected vs. expenses for the period
router.get('/summary', handle(async (req, res) => {
  const range = parsePeriod(req.query.period);
  const store = getStore();
  const [properties, expenses, rent] = await Promise.all([
    store.listProperties(range.periodTo),
    store.listExpenses(range),
    store.rentCollected(range),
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
  await checkProperty(expense);
  res.status(201).json(await getStore().createExpense(expense));
}));

router.put('/:id', handle(async (req, res) => {
  const expense = parseExpense(req.body);
  await checkProperty(expense);
  const row = await getStore().updateExpense(parseId(req.params.id), expense);
  if (!row) throw new HttpError(404, 'Expense not found');
  res.json(row);
}));

router.delete('/:id', handle(async (req, res) => {
  if (!(await getStore().deleteExpense(parseId(req.params.id)))) throw new HttpError(404, 'Expense not found');
  res.status(204).end();
}));

export default router;
