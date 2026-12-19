import { Router } from 'express';
import { getStore } from '../store/index.js';
import { HttpError, MONTH_RE, parseId, parseProperty } from '../validate.js';

const router = Router();

function currentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

// Wraps async handlers so errors reach the error middleware
const handle = (fn) => (req, res, next) => fn(req, res).catch(next);

// List properties with what has been paid for the given month (?month=YYYY-MM)
router.get('/', handle(async (req, res) => {
  const month = req.query.month || currentMonth();
  if (!MONTH_RE.test(month)) throw new HttpError(400, 'month must be YYYY-MM');
  res.json(await getStore().listProperties(month));
}));

router.post('/', handle(async (req, res) => {
  res.status(201).json(await getStore().createProperty(parseProperty(req.body)));
}));

router.put('/:id', handle(async (req, res) => {
  const row = await getStore().updateProperty(parseId(req.params.id), parseProperty(req.body));
  if (!row) throw new HttpError(404, 'Property not found');
  res.json(row);
}));

router.delete('/:id', handle(async (req, res) => {
  if (!(await getStore().deleteProperty(parseId(req.params.id)))) throw new HttpError(404, 'Property not found');
  res.status(204).end();
}));

// Payment history for one property
router.get('/:id/payments', handle(async (req, res) => {
  res.json(await getStore().listPayments(parseId(req.params.id)));
}));

export default router;
