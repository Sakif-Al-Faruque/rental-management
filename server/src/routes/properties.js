import { Router } from 'express';
import { getStore } from '../store/index.js';
import { HttpError, MONTH_RE, parseId, parseProperty } from '../validate.js';
import { requireAdmin } from '../auth.js';
import { logReads } from '../reads.js';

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
  const rows = await getStore().listProperties(month, req.user);
  await logReads(req.user, 'property', rows);
  res.json(rows);
}));

router.post('/', handle(async (req, res) => {
  res.status(201).json(await getStore().createProperty(parseProperty(req.body), req.user));
}));

router.put('/:id', handle(async (req, res) => {
  const row = await getStore().updateProperty(parseId(req.params.id), parseProperty(req.body), req.user);
  if (!row) throw new HttpError(404, 'Property not found');
  res.json(row);
}));

router.delete('/:id', requireAdmin, handle(async (req, res) => {
  if (!(await getStore().deleteProperty(parseId(req.params.id), req.user))) throw new HttpError(404, 'Property not found');
  res.status(204).end();
}));

// The current tenant left: keeps them as a past tenant and makes the property vacant. Body: { tenant_id }
router.post('/:id/archive-tenant', handle(async (req, res) => {
  const row = await getStore().archiveTenant(parseId(req.params.id), parseId(req.body?.tenant_id), req.user);
  if (!row) throw new HttpError(404, 'Property not found');
  res.json(row);
}));

// Payment history for one property
router.get('/:id/payments', handle(async (req, res) => {
  const id = parseId(req.params.id);
  if (!(await getStore().getProperty(id, req.user))) throw new HttpError(404, 'Property not found');
  const rows = await getStore().listPayments(id, req.user);
  await logReads(req.user, 'payment', rows);
  res.json(rows);
}));

export default router;
