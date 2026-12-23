// Exporting all data to a file and importing it again. index.js only lets the admin reach these routes.
import { Router } from 'express';
import { getStore } from '../store/index.js';
import { countsOf, readFile } from '../store/backup.js';
import { HttpError, todayInBangladesh } from '../validate.js';
import { checkLogin } from '../auth.js';
import { otherEntry } from '../store/activity.js';

const router = Router();
const handle = (fn) => (req, res, next) => fn(req, res).catch(next);

// Downloads everything except uploaded pictures and PDFs, as one compact JSON file
router.get('/export', handle(async (req, res) => {
  const file = await getStore().exportData(req.user);
  await getStore().addActivity([otherEntry(req.user, 'export', 'account', req.user.id, 'Data exported')]);
  res.attachment(`rental-data-${todayInBangladesh()}.json`);
  res.type('application/json').send(JSON.stringify(file));
}));

// Checks a file without changing anything: what it holds
router.post('/check', handle(async (req, res) => {
  const { tables, exportedAt } = readFile(req.body);
  res.json({ exported_at: exportedAt, counts: countsOf(tables) });
}));

// Replaces all data with the file. Body: { password, file } (the admin's password and the exported file)
router.post('/import', handle(async (req, res) => {
  await checkPassword(req, 'imported');
  const data = readFile(req.body.file);
  await getStore().importData(data, req.user);
  res.json({ counts: countsOf(data.tables) });
}));

// The admin's password, checked again before data is deleted. Failed tries count like at the login.
async function checkPassword(req, what) {
  const password = req.body?.password;
  if (typeof password !== 'string' || !password) throw new HttpError(400, 'Enter your password');
  try {
    await checkLogin(req.ip, req.user.username, password);
  } catch (err) {
    // 401 would log the admin out in the page: a wrong password here is only refused
    throw err.status === 401 ? new HttpError(403, `Wrong password, so nothing was ${what}.`) : err;
  }
}

// Deletes all data except the admin's own account. Body: { password } (the admin's)
router.post('/reset', handle(async (req, res) => {
  await checkPassword(req, 'deleted');
  await getStore().resetData(req.user);
  res.status(204).end();
}));

// Replaces all data with the standard sample data. Body: { password }
router.post('/sample', handle(async (req, res) => {
  await checkPassword(req, 'changed');
  await getStore().resetData(req.user, true);
  res.status(204).end();
}));

export default router;
