// Activity log. index.js only lets the admin reach these routes.
import { Router } from 'express';
import { getStore } from '../store/index.js';
import { HttpError, parseId } from '../validate.js';

const router = Router();
const handle = (fn) => (req, res, next) => fn(req, res).catch(next);
const PAGE_SIZE = 50;

function oneOf(value, allowed, name) {
  if (!value) return undefined;
  if (!allowed.includes(value)) throw new HttpError(400, `Invalid ${name}`);
  return value;
}

// Newest first. ?type=&id= one row, ?user_id=, ?action=, ?before=<entry id> for the next page
router.get('/', handle(async (req, res) => {
  const { type, id, user_id, action, before } = req.query;
  const entries = await getStore().listActivity({
    record_type: oneOf(type, ['property', 'tenant', 'payment', 'expense', 'category', 'petty_cash', 'staff', 'account'], 'type'),
    action: oneOf(action, ['create', 'read', 'update', 'delete', 'login', 'logout', 'failed', 'import', 'reset', 'sample', 'export', 'password'], 'action'),
    record_id: id && parseId(id),
    user_id: user_id && parseId(user_id),
    before: before && parseId(before),
    limit: PAGE_SIZE + 1,
  });
  res.json({ entries: entries.slice(0, PAGE_SIZE), more: entries.length > PAGE_SIZE });
}));

// Everyone who appears in the log, including deleted accounts
router.get('/users', handle(async (req, res) => {
  res.json(await getStore().listActivityUsers());
}));

export default router;
