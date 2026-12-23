// Staff accounts. index.js only lets the admin reach these routes.
import { Router } from 'express';
import { getStore } from '../store/index.js';
import { HttpError, parseId, parsePassword, parsePhoto, parseStaffLocation, parseUser } from '../validate.js';
import { hashPassword, publicUser } from '../auth.js';
import { otherEntry } from '../store/activity.js';

const router = Router();
const handle = (fn) => (req, res, next) => fn(req, res).catch(next);

router.get('/', handle(async (req, res) => {
  res.json((await getStore().listStaff()).map(publicUser));
}));

router.post('/', handle(async (req, res) => {
  const { password, ...values } = parseUser(req.body);
  const photo = parsePhoto(req.body.photo);
  const location = parseStaffLocation(req.body.location);
  const user = await getStore().createUser({ ...values, photo, location, role: 'staff', password_hash: await hashPassword(password) });
  await getStore().addActivity([otherEntry(req.user, 'create', 'staff', user.id, user.username, { email: [null, user.email], phone: [null, user.phone], location: [null, location] })]);
  res.status(201).json(publicUser(user));
}));

router.put('/:id/password', handle(async (req, res) => {
  const id = parseId(req.params.id);
  const hash = await hashPassword(parsePassword(req.body.password));
  if (!(await getStore().setStaffPassword(id, hash))) throw new HttpError(404, 'Staff member not found');
  const who = (await getStore().listStaff()).find((u) => u.id === id);
  await getStore().addActivity([otherEntry(req.user, 'password', 'staff', id, who?.username ?? `Staff #${id}`)]);
  res.status(204).end();
}));

// Logs the staff member out everywhere. Their records and log entries stay.
router.delete('/:id', handle(async (req, res) => {
  const id = parseId(req.params.id);
  const who = (await getStore().listStaff()).find((u) => u.id === id);
  if (!(await getStore().deleteStaff(id))) throw new HttpError(404, 'Staff member not found');
  await getStore().addActivity([otherEntry(req.user, 'delete', 'staff', id, who.username, { email: [who.email, null], phone: [who.phone, null], location: [who.location ?? null, null] })]);
  res.status(204).end();
}));

export default router;
