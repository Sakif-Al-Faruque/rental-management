import { Router } from 'express';
import { otherEntry } from '../store/activity.js';
import { getStore } from '../store/index.js';
import { EXPENSE_CATEGORIES, HttpError, parseCategory, parseConfirmations, parseDecision, parseExpense, parseId, parsePeriod, parsePettyCash } from '../validate.js';
import { requireAdmin } from '../auth.js';
import { logReads } from '../reads.js';
import { isSpent } from '../store/requests.js';
import { currentPeriod } from '../store/dues.js';
import { paidFromPettyCash, pettyCashIn, pettyCashOf, usedOf } from '../store/pettyCash.js';

const router = Router();
const handle = (fn) => (req, res, next) => fn(req, res).catch(next);

/** The added categories whose expenses can't be paid from the petty cash */
const noPettyCash = async () => (await getStore().listCategories()).filter((c) => !c.petty_cash).map((c) => c.name);

async function checkExpense(expense, user) {
  const added = await getStore().listCategories();
  const builtIn = EXPENSE_CATEGORIES.includes(expense.category) && !added.some((c) => c.replaces === expense.category);
  if (!builtIn && !added.some((c) => c.name === expense.category)) {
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
      location: p.location ?? null,
      rent_collected: rentBy.get(p.id) || 0,
      expenses: expenseBy.get(p.id) || 0,
    })),
    general_expenses: general,
    petty_cash: pettyCashOf(pettyCash, range, currentPeriod()),
    petty_cash_used: req.user.role === 'admin' ? usedOf(pettyCash, range, expenses) : null,
  });
}));

// Adds an expense as a request. A withdrawal is the admin's own and needs no request.
router.post('/', handle(async (req, res) => {
  const expense = parseExpense(req.body);
  await checkExpense(expense, req.user);
  res.status(201).json(await getStore().createExpense({ ...expense, status: expense.category === 'withdrawal' ? null : 'pending' }, req.user));
}));

// The petty cash of a month or year: { petty_cash, used, left }; petty_cash and left are null when it was never set
router.get('/petty-cash', requireAdmin, handle(async (req, res) => {
  const range = parsePeriod(req.query.period);
  const [rows, expenses] = await Promise.all([getStore().listPettyCash(), getStore().listExpenses(range, req.user)]);
  const pettyCash = pettyCashOf(rows, range, currentPeriod()), used = usedOf(rows, range, expenses);
  res.json({ petty_cash: pettyCash, used, left: pettyCash === null ? null : Math.round((pettyCash - used) * 100) / 100 });
}));

// Sets the petty cash of a month and the ones after it, until the next month it was set for. Body: { period: 'YYYY-MM', amount }
// Never less than what the Cash button already paid from it, so what is left never goes below zero.
router.put('/petty-cash', requireAdmin, handle(async (req, res) => {
  const { period, amount } = parsePettyCash(req.body);
  const used = paidFromPettyCash(await getStore().listExpenses(parsePeriod(period), req.user)); // counted from zero again
  if (amount < used) throw new HttpError(409, `The petty cash can't be less than the ৳${used.toLocaleString('en-US')} already paid from it.`);
  const before = pettyCashIn(await getStore().listPettyCash(), period);
  await getStore().setPettyCash(period, amount, req.user);
  await getStore().addActivity([otherEntry(req.user, 'update', 'petty_cash', Number(period.replace('-', '')), `Petty cash ${period}`, { amount: [before, amount] })]);
  res.json({ period, amount });
}));

// Adds to what is left of the petty cash of a month; what was used counts from zero again. Body: { period: 'YYYY-MM', amount } (more than 0)
// Only that month gets more: the months after it keep the amount they had. The first amount ever added
// becomes the petty cash of every month from then on.
router.post('/petty-cash/add', requireAdmin, handle(async (req, res) => {
  const { period, amount } = parsePettyCash(req.body);
  if (!(amount > 0)) throw new HttpError(400, 'Amount must be more than 0');
  const store = getStore(), rows = await store.listPettyCash(), range = parsePeriod(period);
  const paid = paidFromPettyCash(await store.listExpenses(range, req.user)), now = Math.max(0, (pettyCashIn(rows, period) ?? 0) - usedOf(rows, range, await store.listExpenses(range, req.user)));
  const [y, m] = period.split('-').map(Number), next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  const nextAmount = pettyCashIn(rows, next);
  if (nextAmount !== null && !rows.some((r) => r.period === next)) await store.setPettyCash(next, nextAmount, req.user);
  const total = Math.round((now + amount) * 100) / 100;
  if (total >= 1e10) throw new HttpError(400, 'Amount is too large');
  await store.setPettyCash(period, total, req.user, paid);
  await store.addActivity([otherEntry(req.user, 'update', 'petty_cash', Number(period.replace('-', '')), `Petty cash ${period}`, { added: [null, amount], amount: [now, total] })]);
  res.json({ period, amount: total });
}));

// The categories the admin added to the built-in ones: [{ name, petty_cash }]
router.get('/categories', handle(async (req, res) => {
  res.json(await getStore().listCategories());
}));
router.post('/categories', requireAdmin, handle(async (req, res) => {
  const category = parseCategory(req.body);
  await getStore().createCategory(category, req.user);
  await getStore().addActivity([otherEntry(req.user, 'create', 'category', 0, category.name, { name: [null, category.name], petty_cash: [null, category.petty_cash] })]);
  res.status(201).json(category);
}));

// Changes a category; its expenses move to the new name. Body: { name, petty_cash }
// A built-in one (by its key) becomes an added one in its place. Withdrawals stay as they are: the P&L and invoices need them.
router.put('/categories/:name', requireAdmin, handle(async (req, res) => {
  const oldName = String(req.params.name);
  const builtIn = EXPENSE_CATEGORIES.includes(oldName) ? oldName : undefined;
  if (builtIn === 'withdrawal') throw new HttpError(400, "Withdrawal can't be edited");
  const category = parseCategory(req.body, builtIn);
  const old = (await getStore().listCategories()).find((c) => c.name === oldName);
  const found = await getStore().updateCategory(oldName, category, req.user, builtIn);
  if (!found) throw new HttpError(404, 'Category not found');
  await getStore().addActivity([otherEntry(req.user, 'update', 'category', 0, category.name, { name: [oldName, category.name], petty_cash: [old ? old.petty_cash : true, category.petty_cash] })]);
  res.json(category);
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
