// The data file: everything in the app except uploaded pictures and PDFs. Used by both stores.
// Format: { app, version, exported_at, admin: { id, username }, tables: { name: { columns: [...], rows: [[...], ...] } } }
// Each table lists its columns once, so the file stays small.
import { HttpError } from '../validate.js';

export const APP = 'rental-manager';
export const VERSION = 1;

// Column kinds. A trailing ? means it may be empty.
const TRANSFER = Object.fromEntries(['sent', 'received'].flatMap((s) => [[`${s}_on`, 'date?'], [`${s}_at`, 'time?'], [`${s}_method`, 'str40?'], [`${s}_note`, 'str255?'], [`${s}_by`, 'user?']]));
export const TABLES = {
  users: { id: 'id', username: 'str30', email: 'str190', phone: 'str25', password_hash: 'str200', photo: 'str20000?', location: 'enum:dhaka,ishwardi?', created_at: 'time?' },
  properties: {
    id: 'id', code: 'str20?', name: 'str120', type: 'enum:apartment,shop', location: 'enum:dhaka,ishwardi?', address: 'str255?', monthly_rent: 'money',
    due_day: 'day', notes: 'str65535?', created_by: 'user?', created_at: 'time?',
  },
  tenants: {
    id: 'id', property_id: 'id', name: 'str120', nid: 'str20?', passport: 'str20?', phone: 'str40?', family_members: 'count?', company_name: 'str120?',
    company_type: 'str60?', onboarded_on: 'date?', advance_rent: 'money?', left_on: 'date?', created_at: 'time?',
  },
  payments: {
    id: 'id', property_id: 'id', period: 'month', amount: 'money', paid_on: 'date', method: 'str40', note: 'str255?',
    status: 'enum:collected,pending,received', ...TRANSFER, created_by: 'user?', created_at: 'time?',
  },
  rent_charges: { property_id: 'id', tenant_id: 'id', period: 'month', amount: 'money', created_at: 'time?' },
  rent_rates: { property_id: 'id', period: 'month', amount: 'money', created_at: 'time?' },
  expenses: {
    id: 'id', property_id: 'id?', category: 'str40', amount: 'money', spent_on: 'date', description: 'str255', vendor: 'str120?', petty_cash: 'bool?',
    status: 'enum:pending,confirmed,later?', created_by: 'user?', created_at: 'time?',
  },
  expense_categories: { name: 'str40', petty_cash: 'bool', replaces: 'str20?', created_by: 'user?', created_at: 'time?' },
  petty_cash: { period: 'month', amount: 'money', used_before: 'money?', created_by: 'user?', created_at: 'time?' },
  activity_log: {
    id: 'id', user_id: 'user', username: 'str30', role: 'enum:admin,staff', action: 'str10', record_type: 'str20', record_id: 'count',
    property_id: 'id?', label: 'str255', changes: 'json', created_at: 'time',
  },
};
const MAX_ROWS = 500000;
// Tables that files from earlier versions don't have: they import as empty
const ADDED_LATER = new Set(['rent_rates']);

/** A date or time from either store, as text for the file */
export function timeText(v) {
  if (v === null || v === undefined || v === '') return null;
  const d = v instanceof Date ? v : new Date(String(v).includes('T') || String(v).endsWith('Z') ? v : `${String(v).replace(' ', 'T')}Z`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Turns { table: [objects] } into the file */
export function makeFile(admin, data) {
  const tables = {};
  for (const [name, spec] of Object.entries(TABLES)) {
    const columns = Object.keys(spec);
    tables[name] = {
      columns,
      rows: (data[name] ?? []).map((row) => columns.map((c) => {
        const v = row[c] ?? null;
        if (v === null) return null;
        if (spec[c].startsWith('time')) return timeText(v);
        if (spec[c].startsWith('money')) return Number(v);
        if (spec[c].startsWith('bool')) return Boolean(v);
        if (spec[c] === 'json') return typeof v === 'string' ? JSON.parse(v) : v;
        return v;
      })),
    };
  }
  return { app: APP, version: VERSION, exported_at: new Date().toISOString(), admin: { id: admin.id, username: admin.username }, tables };
}

const bad = (message) => new HttpError(400, `This file can't be imported: ${message}`);

function checkValue(kind, v, where) {
  const optional = kind.endsWith('?');
  const k = optional ? kind.slice(0, -1) : kind;
  if (v === null || v === undefined || v === '') {
    if (optional) return null;
    throw bad(`${where} is missing`);
  }
  const isInt = (x) => Number.isInteger(x) && x >= 0 && x < 2 ** 31;
  if (k === 'id' || k === 'user') {
    if (!isInt(v) || v === 0) throw bad(`${where} must be a positive whole number`);
    return v;
  }
  if (k === 'count') {
    if (!isInt(v)) throw bad(`${where} must be a whole number`);
    return v;
  }
  if (k === 'day') {
    if (!isInt(v) || v < 1 || v > 31) throw bad(`${where} must be a day of the month`);
    return v;
  }
  if (k === 'money') {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v >= 1e10) throw bad(`${where} must be an amount`);
    return Math.round(v * 100) / 100;
  }
  if (k === 'bool') {
    if (typeof v !== 'boolean') throw bad(`${where} must be true or false`);
    return v;
  }
  if (k === 'date') {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) throw bad(`${where} must be a date (YYYY-MM-DD)`);
    return v;
  }
  if (k === 'month') {
    if (typeof v !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) throw bad(`${where} must be a month (YYYY-MM)`);
    return v;
  }
  if (k === 'time') {
    const t = typeof v === 'string' ? timeText(v) : null;
    if (!t) throw bad(`${where} must be a date and time`);
    return t;
  }
  if (k === 'json') {
    if (typeof v !== 'object' || Array.isArray(v)) throw bad(`${where} must be an object`);
    const text = JSON.stringify(v);
    if (text.length > 65535) throw bad(`${where} is too long`);
    return text;
  }
  if (k.startsWith('enum:')) {
    if (!k.slice(5).split(',').includes(v)) throw bad(`${where} has an unknown value`);
    return v;
  }
  if (k.startsWith('str')) {
    if (typeof v !== 'string' || v.length > Number(k.slice(3))) throw bad(`${where} must be text of at most ${k.slice(3)} characters`);
    return v;
  }
  throw new Error(`unknown kind ${kind}`);
}

/**
 * Checks a file and returns { admin, tables: { name: [objects] } }.
 * Times come back as ISO text, activity changes as JSON text.
 */
export function readFile(file) {
  if (!file || typeof file !== 'object' || file.app !== APP) throw bad('it is not a data file of this app');
  if (file.version !== VERSION) throw bad(`it was made by another version of the app (${file.version})`);
  if (!file.admin || !Number.isInteger(file.admin.id) || !file.tables || typeof file.tables !== 'object') throw bad('parts of it are missing');
  const tables = {};
  for (const [name, spec] of Object.entries(TABLES)) {
    const t = file.tables[name] ?? (ADDED_LATER.has(name) ? { columns: Object.keys(spec), rows: [] } : null);
    if (!t || !Array.isArray(t.columns) || !Array.isArray(t.rows)) throw bad(`the table ${name} is missing`);
    if (t.rows.length > MAX_ROWS) throw bad(`the table ${name} has too many rows`);
    for (const c of t.columns) if (!Object.hasOwn(spec, c)) throw bad(`the table ${name} has an unknown column ${c}`);
    tables[name] = t.rows.map((row, i) => {
      if (!Array.isArray(row) || row.length !== t.columns.length) throw bad(`row ${i + 1} of ${name} has the wrong number of values`);
      const o = {};
      for (const [c, kind] of Object.entries(spec)) {
        const at = t.columns.indexOf(c);
        o[c] = checkValue(kind, at === -1 ? null : row[at], `${c} in row ${i + 1} of ${name}`);
      }
      return o;
    });
  }
  // Each row must point to rows that are in the file
  const ids = (name) => new Set(tables[name].map((r) => r.id));
  const unique = (name, keyOf, what) => {
    const seen = new Set();
    for (const r of tables[name]) {
      const k = keyOf(r);
      if (k === null) continue;
      if (seen.has(k)) throw bad(`${what} ${k} appears twice`);
      seen.add(k);
    }
  };
  for (const name of ['users', 'properties', 'tenants', 'payments', 'expenses', 'activity_log']) unique(name, (r) => r.id, `the ${name} id`);
  unique('users', (r) => r.username.toLowerCase(), 'the username');
  unique('users', (r) => r.email.toLowerCase(), 'the email');
  unique('properties', (r) => r.code, 'the property ID');
  unique('expense_categories', (r) => r.name.toLowerCase(), 'the category');
  unique('petty_cash', (r) => r.period, 'the petty cash month');
  unique('rent_charges', (r) => `${r.property_id}|${r.period}`, 'the rent charge');
  unique('rent_rates', (r) => `${r.property_id}|${r.period}`, 'the rent rate');
  const properties = ids('properties'), tenants = ids('tenants');
  const mustHave = (name, key, set, what) => {
    for (const r of tables[name]) if (r[key] !== null && !set.has(r[key])) throw bad(`a row of ${name} belongs to ${what} ${r[key]}, which is not in the file`);
  };
  mustHave('tenants', 'property_id', properties, 'property');
  mustHave('payments', 'property_id', properties, 'property');
  mustHave('rent_charges', 'property_id', properties, 'property');
  mustHave('rent_charges', 'tenant_id', tenants, 'tenant');
  mustHave('rent_rates', 'property_id', properties, 'property');
  mustHave('expenses', 'property_id', properties, 'property');
  return { admin: file.admin, tables, exportedAt: timeText(file.exported_at) };
}

/** The log entry of an import */
export function importEntry(actor, exportedAt, tables) {
  return {
    user_id: actor.id,
    username: actor.username,
    role: actor.role,
    action: 'import',
    record_type: 'account',
    record_id: actor.id,
    property_id: null,
    label: 'Data imported',
    changes: { file_made: [null, exportedAt ?? null], rows: [null, Object.values(tables).reduce((s, r) => s + r.length, 0)] },
  };
}

/** The log entry of deleting all data, or of replacing it with the sample data */
export const resetEntry = (actor, sample = false) => ({
  user_id: actor.id,
  username: actor.username,
  role: actor.role,
  action: sample ? 'sample' : 'reset',
  record_type: 'account',
  record_id: actor.id,
  property_id: null,
  label: sample ? 'Sample data loaded' : 'All data deleted',
  changes: {},
});

/** What a file holds, for the page to show before importing */
export const countsOf = (tables) => Object.fromEntries(Object.entries(tables).map(([name, rows]) => [name, rows.length]));

/**
 * The users of the file get ids of this app: the file's admin becomes the current admin, staff get new ids (map).
 * Ids of accounts that were deleted before the export stay as they are.
 */
export function userMapper(fileAdminId, adminId, map) {
  return (id) => (id === null ? null : id === fileAdminId ? adminId : map.get(id) ?? id);
}

/** Every column that holds a user id, per table */
export const USER_COLUMNS = Object.fromEntries(
  Object.entries(TABLES).map(([name, spec]) => [name, Object.entries(spec).filter(([c, k]) => k.startsWith('user') && c !== 'id').map(([c]) => c)])
);

