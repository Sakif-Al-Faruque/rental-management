export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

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

export function parseProperty(body = {}) {
  const name = trimOrNull(body.name);
  if (!name) throw new HttpError(400, 'Name is required');
  if (!['apartment', 'shop'].includes(body.type)) throw new HttpError(400, 'Type must be apartment or shop');
  const rent = Number(body.monthly_rent);
  if (!Number.isFinite(rent) || rent < 0) throw new HttpError(400, 'Monthly rent must be a positive number');
  const dueDay = Number(body.due_day ?? 5);
  if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 28) throw new HttpError(400, 'Due day must be between 1 and 28');
  return {
    name: name.slice(0, 120),
    type: body.type,
    address: (trimOrNull(body.address) || '').slice(0, 255),
    monthly_rent: rent,
    due_day: dueDay,
    tenant_name: trimOrNull(body.tenant_name)?.slice(0, 120) ?? null,
    tenant_phone: trimOrNull(body.tenant_phone)?.slice(0, 40) ?? null,
    notes: trimOrNull(body.notes),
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

export const EXPENSE_CATEGORIES = ['maintenance', 'repair', 'utilities', 'tax', 'insurance', 'cleaning', 'other'];

export function parseExpense(body = {}) {
  const propertyId = body.property_id === null || body.property_id === '' || body.property_id === undefined
    ? null
    : parseId(body.property_id);
  if (!EXPENSE_CATEGORIES.includes(body.category)) throw new HttpError(400, 'Invalid category');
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
