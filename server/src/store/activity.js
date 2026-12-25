// Rules shared by both stores: who may see a row, and what goes into the activity log.

/** The admin sees every row, staff only the rows they added. */
export const canSee = (actor, row) => actor.role === 'admin' || row.created_by === actor.id;

const FIELDS = {
  property: ['code', 'name', 'type', 'location', 'address', 'monthly_rent', 'due_day', 'notes'],
  tenant: ['property_name', 'name', 'nid', 'passport', 'phone', 'family_members', 'company_name', 'company_type', 'onboarded_on', 'advance_rent', 'left_on', 'nid_file', 'passport_file', 'deed_file'],
  payment: ['property_name', 'period', 'amount', 'paid_on', 'method', 'note', 'status', 'sent_on', 'sent_method', 'sent_note', 'received_on', 'received_method', 'received_note'],
  expense: ['property_name', 'category', 'amount', 'spent_on', 'description', 'vendor', 'status', 'petty_cash', 'memo_file'],
};

const LABEL = {
  property: (r) => r.name,
  tenant: (r) => `${r.name}, ${r.property_name}`,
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
    if (f === 'status' && action === 'create') continue; // always the same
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
    property_id: ['payment', 'tenant'].includes(type) ? row.property_id : null, // puts them in their property's log
    label: String(LABEL[type](row)).slice(0, 255),
    changes,
  };
}

/** The browser and system, from the User-Agent header, such as "Chrome on Windows" */
export function deviceOf(agent = '') {
  const browser = [[/Edg\//, 'Edge'], [/OPR\//, 'Opera'], [/SamsungBrowser/, 'Samsung Internet'], [/Firefox\//, 'Firefox'], [/Chrome\//, 'Chrome'], [/Safari\//, 'Safari']].find(([re]) => re.test(agent))?.[1];
  const system = [[/Windows/, 'Windows'], [/Android/, 'Android'], [/iPhone|iPad|iPod/, 'iOS'], [/Mac OS X/, 'macOS'], [/Linux/, 'Linux']].find(([re]) => re.test(agent))?.[1];
  return [browser, system].filter(Boolean).join(' on ') || 'Unknown device';
}

/**
 * A log entry for logging in (action login), logging out (logout) or a wrong password for an account (failed).
 * It belongs to the account; changes keep the address and the device it came from.
 */
/** A log entry of a category, the petty cash, a staff account or the data as a whole. changes: { field: [old, new] } */
export function otherEntry(actor, action, record_type, record_id, label, changes = {}) {
  return { user_id: actor.id, username: actor.username, role: actor.role, action, record_type, record_id, property_id: null, label: String(label).slice(0, 255), changes };
}

export function loginEntry(user, action, req) {
  return {
    user_id: user.id,
    username: user.username,
    role: user.role,
    action,
    record_type: 'account',
    record_id: user.id,
    property_id: null,
    label: user.username,
    changes: { ip: [null, String(req.ip ?? '').replace(/^::ffff:/, '').slice(0, 60) || null], device: [null, deviceOf(req.get('user-agent')).slice(0, 80)] },
  };
}

export const NO_DEED = 'The agreement of a past tenant is not kept, so it cannot be uploaded.';
export const dueChanged = (name) => `The due rent of ${name} has changed in the meantime, so nothing was saved. Check the amounts and try again.`;
export const TENANT_CHANGED = 'The tenant of this property was changed in the meantime. Close the form and open it again.';

/** A tenant's log entry. Replacing a picture is logged even when the file name stays the same. */
export function tenantEntry(actor, before, after, files = {}) {
  const entry = logEntry(actor, 'update', 'tenant', after, before, after);
  for (const kind of Object.keys(files)) entry.changes[`${kind}_file`] = [before[`${kind}_file`], after[`${kind}_file`]];
  return entry;
}

/**
 * What the property list shows about tenants. tenants: everyone who has rented this property; shown: the tenant of
 * the month on screen (see tenantOfMonth). tenant is the current one, which the property form edits; tenant_name,
 * tenant_phone and tenant_left_on are of the month's tenant, so a past month shows who lived there then.
 */
export function tenantInfo(tenants, shown) {
  const tenant = tenants.find((t) => !t.left_on) ?? null;
  const of = shown ? tenants.find((t) => t.id === shown.id) ?? null : null;
  return {
    tenant,
    tenant_name: of?.name ?? null,
    tenant_phone: of?.phone ?? null,
    tenant_left_on: of?.left_on ?? null,
    tenant_count: tenants.length,
  };
}
