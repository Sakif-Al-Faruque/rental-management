import { Router } from 'express';
import { getStore } from '../store/index.js';
import { HttpError, parseLogin, parseUser } from '../validate.js';
import { loginEntry } from '../store/activity.js';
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

router.post('/logout', handle(async (req, res) => {
  const user = await currentUser(req);
  await endSession(req, res);
  if (user) await getStore().addActivity([loginEntry(user, 'logout', req)]);
  res.status(204).end();
}));

export default router;
