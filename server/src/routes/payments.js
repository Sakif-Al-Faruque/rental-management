import { Router } from 'express';
import { getStore } from '../store/index.js';
import { HttpError, parseId, parsePayment, parsePayments, parseReceipt, parseTransfer } from '../validate.js';
import { requireAdmin } from '../auth.js';

const router = Router();
const handle = (fn) => (req, res, next) => fn(req, res).catch(next);

router.post('/', handle(async (req, res) => {
  const payment = parsePayment(req.body);
  if (!(await getStore().getProperty(payment.property_id, req.user))) throw new HttpError(404, 'Property not found');
  res.status(201).json(await getStore().createPayment(payment, req.user));
}));

// Collects the whole due rent of several properties: all of them, or none if anything is wrong
router.post('/bulk', handle(async (req, res) => {
  res.status(201).json(await getStore().createPayments(parsePayments(req.body), req.user));
}));

// Sends on what was collected for a month, again all or nothing. Only the admin confirms that it was received.
router.post('/send', handle(async (req, res) => {
  res.json(await getStore().movePayments('send', parseTransfer(req.body), req.user));
}));
router.post('/receive', requireAdmin, handle(async (req, res) => {
  res.json(await getStore().movePayments('receive', parseTransfer(req.body), req.user));
}));

// The same for one payment, from the history
router.post('/:id/receive', requireAdmin, handle(async (req, res) => {
  const row = await getStore().receivePayment(parseId(req.params.id), parseReceipt(req.body), req.user);
  if (!row) throw new HttpError(404, 'Payment not found');
  res.json(row);
}));

// One step back: received to pending, or pending to collected. Body: { status }, where the user saw the payment
router.post('/:id/cancel', requireAdmin, handle(async (req, res) => {
  const { status } = req.body ?? {};
  if (!['pending', 'received'].includes(status)) throw new HttpError(400, 'Status must be pending or received');
  const row = await getStore().cancelStep(parseId(req.params.id), status, req.user);
  if (!row) throw new HttpError(404, 'Payment not found');
  res.json(row);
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
