import { Router } from 'express';
import { getStore } from '../store/index.js';
import { EXPENSE_CATEGORIES, HttpError, parseCategory, parseConfirmations, parseDecision, parseExpense, parseId, parsePeriod, parsePettyCash } from '../validate.js';
import { requireAdmin } from '../auth.js';
import { logReads } from '../reads.js';
import { isSpent } from '../store/requests.js';
import { currentPeriod } from '../store/dues.js';
import { pettyCashOf } from '../store/pettyCash.js';

const router = Router();
const handle = (fn) => (req, res, next) => fn(req, res).catch(next);

/** The added categories whose expenses can't be paid from the petty cash */
const noPettyCash = async () => (await getStore().listCategories()).filter((c) => !c.petty_cash).map((c) => c.name);

async function checkExpense(expense, user) {
  if (!EXPENSE_CATEGORIES.includes(expense.category) && !(await getStore().listCategories()).some((c) => c.name === expense.category)) {
    throw new HttpError(400, 'Invalid category');
  }
  if (expense.category === 'withdrawal' && user.role !== 'admin') throw new HttpError(403, 'Only the admin can withdraw money');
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

// Per-property rent collected vs. expenses for the period. Expenses are what is confirmed: no waiting requests, and no
// withdrawals, which are profit taken out (the P&L does count those). petty_cash is only for the admin.
router.get('/summary', handle(async (req, res) => {
  const range = parsePeriod(req.query.period);
  const store = getStore();
  const [properties, expenses, rent, pettyCash] = await Promise.all([
    store.listProperties(range.periodTo, req.user),
    store.listExpenses(range, req.user),
    store.rentCollected(range, req.user),
    req.user.role === 'admin' ? store.listPettyCash() : [],
  ]);
  const rentBy = new Map(rent.map((r) => [r.property_id, r.total]));
  const expenseBy = new Map();
  let general = 0;
  for (const e of expenses.filter((x) => isSpent(x) && x.category !== 'withdrawal')) {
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
    petty_cash: pettyCashOf(pettyCash, range, currentPeriod()),
  });
}));

// Adds an expense as a request. A withdrawal is the admin's own and needs no request.
router.post('/', handle(async (req, res) => {
  const expense = parseExpense(req.body);
  await checkExpense(expense, req.user);
  res.status(201).json(await getStore().createExpense({ ...expense, status: expense.category === 'withdrawal' ? null : 'pending' }, req.user));
}));

// The petty cash of a month or year: { petty_cash }, null when it was never set
router.get('/petty-cash', requireAdmin, handle(async (req, res) => {
  res.json({ petty_cash: pettyCashOf(await getStore().listPettyCash(), parsePeriod(req.query.period), currentPeriod()) });
}));

// Sets the petty cash of a month and the ones after it, until the next month it was set for. Body: { period: 'YYYY-MM', amount }
router.put('/petty-cash', requireAdmin, handle(async (req, res) => {
  const { period, amount } = parsePettyCash(req.body);
  await getStore().setPettyCash(period, amount, req.user);
  res.json({ period, amount });
}));

// The categories the admin added to the built-in ones: [{ name, petty_cash }]
router.get('/categories', handle(async (req, res) => {
  res.json(await getStore().listCategories());
}));
router.post('/categories', requireAdmin, handle(async (req, res) => {
  const category = parseCategory(req.body);
  await getStore().createCategory(category, req.user);
  res.status(201).json(category);
}));

// Confirms several pending requests: all of them, or none if one was changed in the meantime
router.post('/confirm', requireAdmin, handle(async (req, res) => {
  const items = parseConfirmations(req.body);
  await getStore().confirmExpenses(items, req.user);
  res.json({ count: items.length });
}));

// The cash memo, shown in the browser
router.get('/:id/memo', handle(async (req, res) => {
  const file = await getStore().getMemo(parseId(req.params.id), req.user);
  if (!file) throw new HttpError(404, 'File not found');
  await logReads(req.user, 'expense', [file.expense]);
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${file.file_name}"`, 'X-Content-Type-Options': 'nosniff' });
  res.send(file.data);
}));

router.put('/:id', handle(async (req, res) => {
  const expense = parseExpense(req.body);
  await checkExpense(expense, req.user);
  if ((await noPettyCash()).includes(expense.category)) expense.petty_cash = null; // moved to a category without petty cash
  const row = await getStore().updateExpense(parseId(req.params.id), expense, req.user);
  if (!row) throw new HttpError(404, 'Expense not found');
  res.json(row);
}));

// The admin confirms a request, or puts it off to a future date.
// Body: { status: 'confirmed', amount } or { status: 'later', amount, spent_on }, with the amount as it was shown.
// petty_cash: true with 'confirmed' notes that it was paid from the petty cash
router.post('/:id/decide', requireAdmin, handle(async (req, res) => {
  const decision = parseDecision(req.body);
  if (decision.values.petty_cash) decision.noPettyCash = await noPettyCash();
  const row = await getStore().decideExpense(parseId(req.params.id), decision, req.user);
  if (!row) throw new HttpError(404, 'Expense not found');
  res.json(row);
}));

router.delete('/:id', requireAdmin, handle(async (req, res) => {
  if (!(await getStore().deleteExpense(parseId(req.params.id), req.user))) throw new HttpError(404, 'Expense not found');
  res.status(204).end();
}));

export default router;
