export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Today in Bangladesh (UTC+6 all year), wherever the server is
export const todayInBangladesh = () => new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString().slice(0, 10);

export function parseId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'Invalid id');
  return id;
}

const trimOrNull = (v) => {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s === '' ? null : s;
};

const LOCATIONS = ['dhaka', 'ishwardi'];

export function parseProperty(body = {}) {
  const name = trimOrNull(body.name);
  if (!name) throw new HttpError(400, 'Name is required');
  if (!['apartment', 'shop'].includes(body.type)) throw new HttpError(400, 'Type must be apartment or shop');
  const location = trimOrNull(body.location);
  if (!LOCATIONS.includes(location)) throw new HttpError(400, 'Location must be dhaka or ishwardi'); // the property ID needs it
  const rent = Number(body.monthly_rent);
  if (!Number.isFinite(rent) || rent < 0) throw new HttpError(400, 'Monthly rent must be a positive number');
  const dueDay = Number(body.due_day ?? 5);
  if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 28) throw new HttpError(400, 'Due day must be between 1 and 28');
  // The month from which monthly_rent is the rent (when editing); without it, this month
  const rentFrom = body.rent_from ?? undefined;
  if (rentFrom !== undefined && !MONTH_RE.test(rentFrom)) throw new HttpError(400, 'The month the rent applies from must be YYYY-MM');
  return {
    name: name.slice(0, 120),
    type: body.type,
    location,
    address: (trimOrNull(body.address) || '').slice(0, 255),
    monthly_rent: rent,
    rent_from: rentFrom,
    due_day: dueDay,
    notes: trimOrNull(body.notes),
    tenant: body.tenant === undefined ? undefined : parseTenant(body.tenant),
  };
}

// null = the property is vacant. id is the current tenant being edited; without it, this is a new tenant.
export function parseTenant(value) {
  if (value === null) return null;
  if (typeof value !== 'object') throw new HttpError(400, 'Tenant details are missing');
  const name = trimOrNull(value.name);
  if (!name) throw new HttpError(400, "Tenant's name is required");
  const nid = String(value.nid ?? '').replace(/[\s-]/g, '') || null;
  const passport = String(value.passport ?? '').replace(/[\s-]/g, '').toUpperCase() || null;
  if (!nid && !passport) throw new HttpError(400, "Enter the tenant's NID number or passport number");
  if (passport && !/^(?=.*\d)[A-Z0-9]{6,15}$/.test(passport)) throw new HttpError(400, 'Passport number must be 6 to 15 letters and digits');
  if (nid && !/^(\d{10}|\d{13}|\d{17})$/.test(nid)) throw new HttpError(400, "Tenant's NID number must have 10, 13 or 17 digits");
  const family = trimOrNull(value.family_members);
  if (family !== null && !/^\d{1,2}$/.test(family)) throw new HttpError(400, 'Family members must be a number from 0 to 99');
  const company = trimOrNull(value.company_name);
  if (company?.length > 120) throw new HttpError(400, 'Company name must be at most 120 characters');
  const companyType = trimOrNull(value.company_type);
  if (companyType?.length > 60) throw new HttpError(400, 'Company type must be at most 60 characters');
  const advance = trimOrNull(value.advance_rent);
  if (advance !== null && !(Number(advance) >= 0 && Number(advance) < 1e10)) throw new HttpError(400, 'Advance rent must be a positive number');
  const date = trimOrNull(value.onboarded_on) ?? todayInBangladesh();
  const real = DATE_RE.test(date) && !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().startsWith(date);
  if (!real) throw new HttpError(400, 'Onboarding day must be a date (YYYY-MM-DD)');
  return {
    id: value.id ? parseId(value.id) : null,
    name: name.slice(0, 120),
    nid,
    passport,
    phone: parsePhone(value.phone, "Enter a valid phone number for the tenant"),
    family_members: family === null ? null : Number(family),
    company_name: company,
    company_type: companyType,
    onboarded_on: date,
    advance_rent: advance === null ? null : Number(advance),
    files: parseTenantFiles(value.files, { nid, passport }),
  };
}

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_PDF_BYTES = 1024 * 1024; // the browser makes the PDF fit (client/src/deed.js has the same limit)

// The tenant's documents: { nid?, passport?, deed? } as data URLs. The first two are JPEGs, the deed is a PDF.
// Returns { kind: Buffer } for the ones that were sent.
function parseTenantFiles(value, numbers) {
  const files = {};
  for (const kind of ['nid', 'passport']) {
    const url = value?.[kind];
    if (!url) continue;
    const [, base64] = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(url) || [];
    const bytes = Buffer.from(base64 || '', 'base64');
    if (bytes.toString('latin1', 0, 3) !== '\xff\xd8\xff') throw new HttpError(400, 'The uploaded document must be a picture');
    if (bytes.length > MAX_FILE_BYTES) throw new HttpError(400, 'The uploaded document is too large');
    if (!numbers[kind]) throw new HttpError(400, kind === 'nid' ? 'Enter the NID number of the uploaded card' : 'Enter the number of the uploaded passport');
    files[kind] = bytes;
  }
  if (value?.deed) files.deed = parsePdf(value.deed, 'rental deed');
  return files;
}

const MAX_BULK_PAYMENTS = 1000;
const MAX_BULK_EXPENSES = 1000;

/** The due rent of several properties, paid at once. Body: { items: [{ property_id, amount }], period, paid_on, method, note } */
export function parsePayments({ items, ...shared } = {}) {
  if (!Array.isArray(items) || !items.length) throw new HttpError(400, 'Select at least one property');
  if (items.length > MAX_BULK_PAYMENTS) throw new HttpError(400, `At most ${MAX_BULK_PAYMENTS} properties can be selected at once`);
  const payments = items.map((x) => parsePayment({ ...shared, property_id: x?.property_id, amount: x?.amount }));
  if (new Set(payments.map((p) => p.property_id)).size < payments.length) throw new HttpError(400, 'A property is selected twice');
  return payments;
}

/** Sending or receiving what was collected. Body: { items: [{ property_id, amount }], period, on, method, note } */
export function parseTransfer({ on, ...body } = {}) {
  if (!DATE_RE.test(on || '')) throw new HttpError(400, 'The date must be YYYY-MM-DD');
  const items = parsePayments({ ...body, paid_on: on });
  const { period, method, note } = items[0];
  return { period, items, values: { on, method, note } };
}

/** Confirming that one sent payment arrived. Body: { amount, on, method, note } */
export function parseReceipt({ amount, on, method, note } = {}) {
  if (!DATE_RE.test(on || '')) throw new HttpError(400, 'The date must be YYYY-MM-DD');
  return {
    amount: Number(amount),
    values: { on, method: (trimOrNull(method) || 'cash').slice(0, 40), note: trimOrNull(note)?.slice(0, 255) ?? null },
  };
}

export function parsePayment(body = {}) {
  const propertyId = parseId(body.property_id);
  if (!MONTH_RE.test(body.period || '')) throw new HttpError(400, 'Period must be YYYY-MM');
  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new HttpError(400, 'Amount must be greater than 0');
  if (!DATE_RE.test(body.paid_on || '')) throw new HttpError(400, 'Paid on must be a date (YYYY-MM-DD)');
  return {
    property_id: propertyId,
    period: body.period,
    amount,
    paid_on: body.paid_on,
    method: (trimOrNull(body.method) || 'cash').slice(0, 40),
    note: trimOrNull(body.note)?.slice(0, 255) ?? null,
  };
}

export const EXPENSE_CATEGORIES = ['maintenance', 'repair', 'utilities', 'tax', 'insurance', 'cleaning', 'withdrawal', 'other'];

const CATEGORY_RE = /^[\p{L}\p{N}][\p{L}\p{M}\p{N}\u200c\u200d &/().,'+-]*$/u;

/** A new expense category. petty_cash: whether its expenses can be paid from the petty cash. The name is also the value stored with its expenses. */
// builtIn: the built-in category being edited, whose own name may be kept
export function parseCategory(body, builtIn) {
  const name = String(trimOrNull(body?.name) ?? '').normalize('NFC').replace(/\s+/g, ' ');
  if (!name) throw new HttpError(400, 'Enter a name for the category');
  if (name.length > 40) throw new HttpError(400, 'The name can have at most 40 characters');
  if (!CATEGORY_RE.test(name)) throw new HttpError(400, "Use only letters, numbers, spaces and & / ( ) . , ' + - in the name, and start with a letter or number");
  // "total" is a key of the P&L report, and names such as "constructor" exist in every JavaScript object
  if (name.toLowerCase() === 'total' || name in {}) throw new HttpError(400, 'Choose another name for the category');
  if (EXPENSE_CATEGORIES.includes(name.toLowerCase()) && name.toLowerCase() !== builtIn) throw new HttpError(409, 'This category already exists');
  if (typeof body.petty_cash !== 'boolean') throw new HttpError(400, 'Choose whether petty cash can be used');
  return { name, petty_cash: body.petty_cash };
}

export function parsePettyCash({ period, amount } = {}) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period || '')) throw new HttpError(400, 'Month must be YYYY-MM');
  const value = Math.round(Number(amount) * 100) / 100;
  if (amount === '' || amount === null || typeof amount === 'object' || !Number.isFinite(value) || value < 0 || value >= 1e10) {
    throw new HttpError(400, 'Amount must be 0 or more');
  }
  return { period, amount: value };
}

/** Requests to confirm together. Body: { items: [{ id, amount }] }, with the amounts as they were shown */
export function parseConfirmations({ items } = {}) {
  if (!Array.isArray(items) || !items.length) throw new HttpError(400, 'Select at least one expense');
  if (items.length > MAX_BULK_EXPENSES) throw new HttpError(400, `At most ${MAX_BULK_EXPENSES} expenses can be selected at once`);
  const list = items.map((x) => ({ id: parseId(x?.id), amount: Number(x?.amount) }));
  if (new Set(list.map((x) => x.id)).size < list.length) throw new HttpError(400, 'An expense is selected twice');
  return list;
}

// Putting a request off also moves its expense date to a future day
export function parseDecision({ status, amount, spent_on, petty_cash } = {}) {
  if (!['confirmed', 'later'].includes(status)) throw new HttpError(400, 'Status must be confirmed or later');
  const decision = { amount: Number(amount), values: { status } };
  if (status === 'later') {
    if (!DATE_RE.test(spent_on || '') || Number.isNaN(Date.parse(spent_on))) throw new HttpError(400, 'Date must be YYYY-MM-DD');
    if (spent_on <= todayInBangladesh()) throw new HttpError(400, 'Choose a date after today');
    decision.values.spent_on = spent_on;
  } else if (petty_cash === true) decision.values.petty_cash = true;
  return decision;
}

// A PDF as a data URL. name: what the messages call it
function parsePdf(url, name) {
  const [, base64] = /^data:application\/pdf;base64,([A-Za-z0-9+/]+={0,2})$/.exec(url) || [];
  const bytes = Buffer.from(base64 || '', 'base64');
  if (bytes.toString('latin1', 0, 5) !== '%PDF-') throw new HttpError(400, `The ${name} must be a PDF`);
  if (bytes.length > MAX_PDF_BYTES) throw new HttpError(400, `The ${name} must be at most 1 MB`);
  return bytes;
}

// memo: a newly uploaded cash memo (a PDF), only present when one was sent
export function parseExpense(body = {}) {
  const propertyId = body.property_id === null || body.property_id === '' || body.property_id === undefined
    ? null
    : parseId(body.property_id);
  if (!body.category || typeof body.category !== 'string') throw new HttpError(400, 'Invalid category'); // routes/expenses.js checks that it exists
  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new HttpError(400, 'Amount must be greater than 0');
  if (!DATE_RE.test(body.spent_on || '')) throw new HttpError(400, 'Date must be YYYY-MM-DD');
  const description = trimOrNull(body.description);
  if (!description) throw new HttpError(400, 'Description is required');
  return {
    property_id: propertyId,
    category: body.category,
    amount,
    spent_on: body.spent_on,
    description: description.slice(0, 255),
    vendor: trimOrNull(body.vendor)?.slice(0, 120) ?? null,
    ...(body.memo && { memo: parsePdf(body.memo, 'cash memo') }),
  };
}

// "YYYY-MM" (a month) or "YYYY" (a whole year) -> date range [from, to) and rent period range [periodFrom, periodTo]
export function parsePeriod(value) {
  const pad = (n) => String(n).padStart(2, '0');
  if (/^\d{4}$/.test(value || '')) {
    const y = Number(value);
    return { from: `${y}-01-01`, to: `${y + 1}-01-01`, periodFrom: `${y}-01`, periodTo: `${y}-12` };
  }
  if (MONTH_RE.test(value || '')) {
    const [y, m] = value.split('-').map(Number);
    const next = m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`;
    return { from: `${value}-01`, to: `${next}-01`, periodFrom: value, periodTo: value };
  }
  throw new HttpError(400, 'period must be YYYY-MM or YYYY');
}

// ---- Users ----
const text = (v) => (typeof v === 'string' ? v.trim() : '');

function parsePhone(value, message = 'Enter a valid phone number') {
  const phone = text(value);
  if (!/^\+?[0-9 ()-]{6,25}$/.test(phone) || phone.replace(/\D/g, '').length < 6) throw new HttpError(400, message);
  return phone;
}

export function parsePassword(value) {
  const password = typeof value === 'string' ? value : '';
  if (password.length < 8 || password.length > 128) throw new HttpError(400, 'Password must be 8-128 characters');
  return password;
}

/** The location of a staff member: required */
export function parseStaffLocation(value) {
  if (!LOCATIONS.includes(value)) throw new HttpError(400, 'Select the location: Dhaka or Ishwardi');
  return value;
}

export function parseUser(body = {}) {
  const username = text(body.username).toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
    throw new HttpError(400, 'Username must be 3-30 characters: letters, numbers, dots, dashes or underscores');
  }
  const email = text(body.email).toLowerCase();
  if (email.length > 190 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Enter a valid email address');
  return { username, email, phone: parsePhone(body.phone), password: parsePassword(body.password) };
}

/** The admin's own details. The new password is optional; the current one is always needed. */
export function parseAccount(body = {}) {
  const { username, email, phone } = parseUser({ ...body, password: 'x'.repeat(8) });
  const current = typeof body.current_password === 'string' ? body.current_password : '';
  if (!current) throw new HttpError(400, 'Enter your current password');
  const password = body.new_password ? parsePassword(body.new_password) : null;
  return { username, email, phone, password, current };
}

export function parseLogin(body = {}) {
  const login = text(body.login).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  if (!login || !password) throw new HttpError(400, 'Enter your username and password');
  if (login.length > 190 || password.length > 128) throw new HttpError(401, 'Wrong username or password');
  return { login, password };
}

export const MAX_PHOTO_BYTES = 10 * 1024;

// Takes a data URL. The file's first bytes are checked, so other files can't be passed off as photos.
export function parsePhoto(value) {
  if (!value) throw new HttpError(400, 'Photo is required');
  const [, type, base64] = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value) || [];
  const bytes = Buffer.from(base64 || '', 'base64');
  const start = bytes.toString('latin1', 0, 12);
  const matches = {
    jpeg: start.startsWith('\xff\xd8\xff'),
    png: start.startsWith('\x89PNG\r\n\x1a\n'),
    webp: start.startsWith('RIFF') && start.endsWith('WEBP'),
  }[type];
  if (!matches) throw new HttpError(400, 'Photo must be a JPG, PNG or WebP image');
  if (bytes.length >= MAX_PHOTO_BYTES) throw new HttpError(400, 'Photo must be under 10 KB');
  return value;
}
