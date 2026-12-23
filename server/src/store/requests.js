// The steps of an expense request. Used by both stores.
import { HttpError } from '../validate.js';

// Requested, or put off by the admin: not counted as spent yet. Withdrawals, and expenses from before requests
// existed, have no status and do count.
const WAITING = ['pending', 'later'];
export const isSpent = (expense) => !WAITING.includes(expense.status);

/**
 * Throws unless the expense is still the request the admin looked at.
 * noPettyCash: only when it is paid from the petty cash: the categories that can't be
 */
export function checkDecision(expense, amount, noPettyCash = []) {
  if (isSpent(expense) || Number(expense.amount) !== amount) {
    throw new HttpError(409, 'This request was changed in the meantime, so nothing was saved. Close this window and look at it again.');
  }
  if (noPettyCash.includes(expense.category)) throw new HttpError(409, `Expenses in the category ${expense.category} can't be paid from the petty cash.`);
}

/** The same for several requests at once. Those put off until later are left out: they are confirmed one by one. */
export function checkPending(expense, amount) {
  if (expense.status !== 'pending' || Number(expense.amount) !== amount) {
    throw new HttpError(409, `The request "${expense.description}" was changed in the meantime, so nothing was confirmed. Close this window and look at it again.`);
  }
}

export const CATEGORY_EXISTS = 'This category already exists';

/** What the admin confirmed must stay as it is, unless the admin changes it. */
export function checkModify(expense, actor) {
  // Its invoice was given out with this amount and date
  if (expense.category === 'withdrawal') throw new HttpError(409, "A withdrawal can't be modified. Delete it and withdraw again if it is wrong.");
  if (isSpent(expense) && actor.role !== 'admin') throw new HttpError(409, 'This expense is confirmed, so only the admin can modify it.');
}
