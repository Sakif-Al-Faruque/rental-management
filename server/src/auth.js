import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { isProduction } from './env.js';
import { getStore } from './store/index.js';
import { HttpError } from './validate.js';

// ---- Optional extra password for the whole site ----
// A browser login prompt in front of everything, turned on by setting APP_PASSWORD.

const digest = (s) => createHash('sha256').update(s).digest();

export function passwordGate(user, password) {
  const expected = digest(`${user}:${password}`);
  return (req, res, next) => {
    const [scheme, encoded = ''] = (req.headers.authorization || '').split(' ');
    const given = digest(Buffer.from(encoded, 'base64').toString('utf8'));
    if (scheme.toLowerCase() === 'basic' && timingSafeEqual(given, expected)) return next();
    res.set('WWW-Authenticate', 'Basic realm="Rent Management", charset="UTF-8"');
    res.status(401).send('Login required');
  };
}

// ---- Passwords ----
// Only a salted scrypt hash is stored, never the password itself. Format: scrypt$N$r$p$salt$hash
const COST = { N: 16384, r: 8, p: 5 };
const derive = promisify(scrypt);

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await derive(password, salt, 32, COST);
  return ['scrypt', COST.N, COST.r, COST.p, salt.toString('base64'), hash.toString('base64')].join('$');
}

async function verifyPassword(password, stored) {
  const [, N, r, p, salt, hash] = stored.split('$');
  const expected = Buffer.from(hash, 'base64');
  const given = await derive(password, Buffer.from(salt, 'base64'), expected.length, { N: Number(N), r: Number(r), p: Number(p) });
  return timingSafeEqual(given, expected);
}

// Checked when the user doesn't exist, so response time doesn't reveal which usernames are real
const unusedHash = hashPassword(randomBytes(16).toString('hex'));

// ---- Login attempts ----
// Slows down password guessing: too many failures from one address block it for a while
const WINDOW_MS = 15 * 60 * 1000;
const MAX_PER_ACCOUNT = 10;
const MAX_PER_ADDRESS = 50;
const attempts = new Map(); // key -> { count, resetAt }

function countAttempt(key, max) {
  const now = Date.now();
  if (attempts.size > 10000) for (const [k, a] of attempts) if (a.resetAt <= now) attempts.delete(k);
  let a = attempts.get(key);
  if (!a || a.resetAt <= now) attempts.set(key, (a = { count: 0, resetAt: now + WINDOW_MS }));
  if (++a.count > max) throw new HttpError(429, 'Too many failed logins. Try again in 15 minutes.');
}

/** Returns the user if the username (or email) and password are right, otherwise throws. */
export async function checkLogin(address, login, password) {
  const account = `${address}|${login}`;
  countAttempt(address, MAX_PER_ADDRESS);
  countAttempt(account, MAX_PER_ACCOUNT);
  const user = await getStore().findUserByLogin(login);
  const valid = await verifyPassword(password, user?.password_hash ?? (await unusedHash));
  if (!user || !valid) throw new HttpError(401, 'Wrong username or password');
  attempts.delete(account);
  const total = attempts.get(address);
  if (total) total.count--;
  return user;
}

// ---- Sessions ----
// The browser holds a random token in a cookie that page scripts can't read. The database only stores
// its hash, so a leaked database can't be used to log in.
const COOKIE = 'rm_session';
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const cookieOptions = { httpOnly: true, sameSite: 'strict', secure: isProduction, path: '/' };
const sessionId = (token) => createHash('sha256').update(token).digest('hex');

const readToken = (req) =>
  (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);

export async function startSession(res, user) {
  const token = randomBytes(32).toString('base64url');
  const expires_at = new Date(Date.now() + SESSION_MS);
  await getStore().deleteExpiredSessions(new Date());
  await getStore().createSession({ id: sessionId(token), user_id: user.id, expires_at });
  res.cookie(COOKIE, token, { ...cookieOptions, maxAge: SESSION_MS });
}

export async function endSession(req, res) {
  const token = readToken(req);
  if (token) await getStore().deleteSession(sessionId(token));
  res.clearCookie(COOKIE, cookieOptions);
}

export async function currentUser(req) {
  const token = readToken(req);
  return token ? getStore().getSessionUser(sessionId(token), new Date()) : null;
}

export const publicUser = ({ id, role, username, email, phone, photo, location = null, created_at }) =>
  ({ id, role, username, email, phone, photo, location, created_at });

// ---- Route guards ----
export async function requireUser(req, res, next) {
  try {
    req.user = await currentUser(req);
    next(req.user ? undefined : new HttpError(401, 'Please log in'));
  } catch (err) {
    next(err);
  }
}

export function requireAdmin(req, res, next) {
  next(req.user?.role === 'admin' ? undefined : new HttpError(403, 'Only the admin can do this'));
}
