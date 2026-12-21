// What happens to rent after it is collected: it is sent on ("pending") and then received.
// Every payment is in one of these states. Shared by both stores.
export const STEPS = {
  send: { from: 'collected', to: 'pending', key: 'sent' },
  receive: { from: 'pending', to: 'received', key: 'received' },
};

/** The fields of a payment that nobody has sent yet */
export const UNSENT = {
  status: 'collected',
  sent_on: null, sent_at: null, sent_method: null, sent_note: null, sent_by: null,
  received_on: null, received_at: null, received_method: null, received_note: null, received_by: null,
};

export const SENT = 'This collection was already sent. Cancel the sending first to change it.';
export const MOVED = 'This collection has changed in the meantime. Close the history and open it again.';
export const collectionChanged = (name) => `The collection of ${name} has changed in the meantime, so nothing was saved. Check the amounts and try again.`;

export const sumOf = (payments) => Math.round(payments.reduce((s, p) => s + Number(p.amount), 0) * 100) / 100;

/** The values a step saves in a payment. values: { on, method, note }; on is the date the user chose, at the real time */
export const stepValues = ({ to, key }, { on, method, note }, actor) => ({
  status: to,
  [`${key}_on`]: on,
  [`${key}_at`]: new Date(),
  [`${key}_method`]: method,
  [`${key}_note`]: note,
  [`${key}_by`]: actor.id,
});

/** Cancelling goes one step back and forgets what that step saved. status: where the payment is now */
export function undoValues(status) {
  const { from, key } = Object.values(STEPS).find((s) => s.to === status);
  return { status: from, [`${key}_on`]: null, [`${key}_at`]: null, [`${key}_method`]: null, [`${key}_note`]: null, [`${key}_by`]: null };
}

// Who did a step, when and how. Payments that were sent or received together are shown once.
function stepsOf(payments, key, nameOf) {
  const steps = payments
    .filter((p) => p[`${key}_on`])
    .map((p) => ({ by: nameOf(p[`${key}_by`]), on: p[`${key}_on`], at: p[`${key}_at`], method: p[`${key}_method`], note: p[`${key}_note`] }));
  return [...new Map(steps.map((s) => [JSON.stringify(s), s])).values()];
}

/** What the property list shows about one month's payments of a property, oldest first */
export function paymentInfo(payments, nameOf) {
  const inState = (status) => sumOf(payments.filter((p) => p.status === status));
  return {
    paid_amount: sumOf(payments),
    last_paid_on: payments.map((p) => p.paid_on).sort().pop() ?? null,
    collected_by: [...new Set(payments.map((p) => p.created_by))].map(nameOf),
    collections: payments.map((p) => ({ by: nameOf(p.created_by), on: p.paid_on, at: p.created_at, method: p.method, note: p.note })),
    sendings: stepsOf(payments, 'sent', nameOf),
    receipts: stepsOf(payments, 'received', nameOf),
    collected_amount: inState('collected'),
    pending_amount: inState('pending'),
    received_amount: inState('received'),
  };
}
