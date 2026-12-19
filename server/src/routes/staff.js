// Staff accounts. index.js only lets the admin reach these routes.
import { Router } from 'express';
import { getStore } from '../store/index.js';
import { HttpError, parseId, parsePassword, parsePhoto, parseUser } from '../validate.js';
import { hashPassword, publicUser } from '../auth.js';

const router = Router();
const handle = (fn) => (req, res, next) => fn(req, res).catch(next);

router.get('/', handle(async (req, res) => {
  res.json((await getStore().listStaff()).map(publicUser));
}));

router.post('/', handle(async (req, res) => {
  const { password, ...values } = parseUser(req.body);
  const photo = parsePhoto(req.body.photo);
  const user = await getStore().createUser({ ...values, photo, role: 'staff', password_hash: await hashPassword(password) });
  res.status(201).json(publicUser(user));
}));

router.put('/:id/password', handle(async (req, res) => {
  const id = parseId(req.params.id);
  const hash = await hashPassword(parsePassword(req.body.password));
  if (!(await getStore().setStaffPassword(id, hash))) throw new HttpError(404, 'Staff member not found');
  res.status(204).end();
}));

// Logs the staff member out everywhere. Their records and log entries stay.
router.delete('/:id', handle(async (req, res) => {
  if (!(await getStore().deleteStaff(parseId(req.params.id)))) throw new HttpError(404, 'Staff member not found');
  res.status(204).end();
}));

export default router;
