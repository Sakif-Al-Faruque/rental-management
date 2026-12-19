import { Router } from 'express';
import { getStore } from '../store/index.js';
import { HttpError, parseId, parsePayment } from '../validate.js';
import { requireAdmin } from '../auth.js';

const router = Router();
const handle = (fn) => (req, res, next) => fn(req, res).catch(next);

router.post('/', handle(async (req, res) => {
  const payment = parsePayment(req.body);
  if (!(await getStore().getProperty(payment.property_id, req.user))) throw new HttpError(404, 'Property not found');
  res.status(201).json(await getStore().createPayment(payment, req.user));
}));

// A payment always stays with its property
router.put('/:id', handle(async (req, res) => {
  const { property_id, ...values } = parsePayment(req.body);
  const row = await getStore().updatePayment(parseId(req.params.id), values, req.user);
  if (!row) throw new HttpError(404, 'Payment not found');
  res.json(row);
}));

router.delete('/:id', requireAdmin, handle(async (req, res) => {
  if (!(await getStore().deletePayment(parseId(req.params.id), req.user))) throw new HttpError(404, 'Payment not found');
  res.status(204).end();
}));

export default router;
