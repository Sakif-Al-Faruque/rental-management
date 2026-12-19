// Rules shared by both stores: who may see a row, and what goes into the activity log.

/** The admin sees every row, staff only the rows they added. */
export const canSee = (actor, row) => actor.role === 'admin' || row.created_by === actor.id;

const FIELDS = {
  property: ['name', 'type', 'address', 'monthly_rent', 'due_day', 'tenant_name', 'tenant_phone', 'notes'],
  payment: ['property_name', 'period', 'amount', 'paid_on', 'method', 'note'],
  expense: ['property_name', 'category', 'amount', 'spent_on', 'description', 'vendor'],
};

const LABEL = {
  property: (r) => r.name,
  payment: (r) => `${r.property_name}, ${r.period}`,
  expense: (r) => r.description,
};

/**
 * One log entry. The username is copied, so the log stays readable after an account is deleted.
 * before/after: the row before and after the change; "changes" keeps { field: [old, new] }.
 */
export function logEntry(actor, action, type, row, before = {}, after = {}) {
  const changes = {};
  for (const f of FIELDS[type]) {
    const [a, b] = [before[f] ?? null, after[f] ?? null];
    if (a !== b) changes[f] = [a, b];
  }
  return {
    user_id: actor.id,
    username: actor.username,
    role: actor.role,
    action, // create | read | update | delete
    record_type: type,
    record_id: row.id,
    property_id: type === 'payment' ? row.property_id : null, // puts rent payments in their property's log
    label: String(LABEL[type](row)).slice(0, 255),
    changes,
  };
}
