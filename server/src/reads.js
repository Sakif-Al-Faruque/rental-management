// Logs which rows were shown to whom. Pages reload often, so the same person
// viewing the same row again within an hour is not logged again.
import { getStore } from './store/index.js';
import { logEntry } from './store/activity.js';

const HOUR = 60 * 60 * 1000;
const seen = new Map(); // "user|type|row" -> time logged

export async function logReads(user, type, rows) {
  const now = Date.now();
  if (seen.size > 20000) for (const [key, at] of seen) if (now - at >= HOUR) seen.delete(key);
  const keyOf = (row) => `${user.id}|${type}|${row.id}`;
  const fresh = rows.filter((row) => !(now - seen.get(keyOf(row)) < HOUR));
  if (!fresh.length) return;
  for (const row of fresh) seen.set(keyOf(row), now);
  try {
    await getStore().addActivity(fresh.map((row) => logEntry(user, 'read', type, row)));
  } catch (err) {
    for (const row of fresh) seen.delete(keyOf(row));
    throw err; // data is not shown if the view can't be logged
  }
}
