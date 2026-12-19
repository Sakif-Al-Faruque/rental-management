import { Router } from 'express';
import { getStore } from '../store/index.js';
import { HttpError, parseId, parsePayment } from '../validate.js';

const router = Router();
const handle = (fn) => (req, res, next) => fn(req, res).catch(next);

router.post('/', handle(async (req, res) => {
  const payment = parsePayment(req.body);
  if (!(await getStore().getProperty(payment.property_id))) throw new HttpError(404, 'Property not found');
  res.status(201).json(await getStore().createPayment(payment));
}));

router.delete('/:id', handle(async (req, res) => {
  if (!(await getStore().deletePayment(parseId(req.params.id)))) throw new HttpError(404, 'Payment not found');
  res.status(204).end();
}));

export default router;
