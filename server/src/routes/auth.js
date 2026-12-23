import { Router } from 'express';
import { getStore } from '../store/index.js';
import { HttpError, parseAccount, parseLogin, parseUser } from '../validate.js';
import { loginEntry, otherEntry } from '../store/activity.js';
import { checkLogin, currentUser, endSession, hashPassword, publicUser, startSession } from '../auth.js';

const router = Router();
const handle = (fn) => (req, res, next) => fn(req, res).catch(next);

// Tells the page what to show: the app, the login page, or admin registration
router.get('/status', handle(async (req, res) => {
  const user = await currentUser(req);
  res.json({ user: user && publicUser(user), adminExists: Boolean(user) || (await getStore().hasAdmin()) });
}));

// Registers the admin. Works only once: the database also allows just one admin.
router.post('/register', handle(async (req, res) => {
  if (await getStore().hasAdmin()) throw new HttpError(403, 'An admin is already registered. Please log in.');
  const { password, ...values } = parseUser(req.body);
  const user = await getStore().createUser({ ...values, role: 'admin', password_hash: await hashPassword(password) });
  await getStore().addActivity([loginEntry(user, 'login', req)]);
  await startSession(res, user);
  res.status(201).json(publicUser(user));
}));

// Same login for the admin and staff. Logins, and wrong passwords for an account that exists, are logged.
router.post('/login', handle(async (req, res) => {
  const { login, password } = parseLogin(req.body);
  let user;
  try {
    user = await checkLogin(req.ip, login, password);
  } catch (err) {
    const account = err.status === 401 && (await getStore().findUserByLogin(login));
    if (account) await getStore().addActivity([loginEntry(account, 'failed', req)]);
    throw err;
  }
  await getStore().addActivity([loginEntry(user, 'login', req)]);
  await startSession(res, user);
  res.json(publicUser(user));
}));

// The admin changes their own username, email, phone or password. The current password is checked first.
router.put('/account', handle(async (req, res) => {
  const user = await currentUser(req);
  if (!user) throw new HttpError(401, 'Please log in');
  if (user.role !== 'admin') throw new HttpError(403, 'Only the admin can do this');
  const { password, current, ...values } = parseAccount(req.body);
  try {
    await checkLogin(req.ip, user.username, current);
  } catch (err) {
    if (err.status === 401) throw new HttpError(403, 'Wrong current password, so nothing was changed.');
    throw err;
  }
  const changes = Object.fromEntries(Object.entries(values).filter(([k, v]) => v !== user[k]).map(([k, v]) => [k, [user[k], v]]));
  const updated = await getStore().updateAccount(user.id, { ...values, ...(password && { password_hash: await hashPassword(password) }) });
  const entries = [];
  if (Object.keys(changes).length) entries.push(otherEntry(updated, 'update', 'account', user.id, updated.username, changes));
  if (password) entries.push(otherEntry(updated, 'password', 'account', user.id, updated.username));
  if (entries.length) await getStore().addActivity(entries);
  if (password) await startSession(res, updated); // a new password logs out every other device; this one stays in
  res.json(publicUser(updated));
}));

router.post('/logout', handle(async (req, res) => {
  const user = await currentUser(req);
  await endSession(req, res);
  if (user) await getStore().addActivity([loginEntry(user, 'logout', req)]);
  res.status(204).end();
}));

export default router;
