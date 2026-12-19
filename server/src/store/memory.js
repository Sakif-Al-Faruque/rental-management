// In-memory store with the same interface as the SQL store.
// Used as a demo when the SQL database is not available. Changes are lost when the server restarts.
import { HttpError } from '../validate.js';
import { canSee, logEntry } from './activity.js';
import { sampleProperties, samplePayments, sampleExpenses } from './sampleData.js';

const TYPE_ORDER = { apartment: 0, shop: 1 };
const stamp = () => new Date().toISOString().slice(0, 19).replace('T', ' ');
const copy = (o) => (o ? { ...o } : null);

export function createMemoryStore() {
  let properties = [];
  let payments = [];
  let nextPropertyId = 1;
  let nextPaymentId = 1;
  let expenses = [];
  let nextExpenseId = 1;
  let users = [];
  let sessions = [];
  let nextUserId = 1;
  const activity = [];
  let nextActivityId = 1;

  for (const p of sampleProperties) properties.push({ id: nextPropertyId++, ...p, created_by: null, created_at: stamp() });
  for (const { index, ...pay } of samplePayments()) {
    payments.push({ id: nextPaymentId++, property_id: properties[index].id, ...pay, created_by: null, created_at: stamp() });
  }
  for (const { index, ...exp } of sampleExpenses()) {
    expenses.push({ id: nextExpenseId++, property_id: index === null ? null : properties[index].id, ...exp, created_by: null, created_at: stamp() });
  }

  // Adds property_name/property_type like the SQL join does
  const withProperty = (e) => {
    const p = properties.find((x) => x.id === e.property_id);
    return { ...e, property_name: p?.name ?? null, property_type: p?.type ?? null };
  };

  const addActivity = (entries) => {
    for (const e of entries) activity.push({ id: nextActivityId++, ...e, created_at: new Date().toISOString() });
  };
  // Adds the property name where it applies
  const full = (type, row) => (type === 'property' ? { ...row } : withProperty(row));

  const create = (type, rows, id, values, actor) => {
    const row = { id, ...values, created_by: actor.id, created_at: stamp() };
    rows.push(row);
    const result = full(type, row);
    addActivity([logEntry(actor, 'create', type, result, {}, result)]);
    return result;
  };
  const update = (type, rows, id, values, actor) => {
    const row = rows.find((x) => x.id === id && canSee(actor, x));
    if (!row) return null;
    const before = full(type, row);
    Object.assign(row, values);
    const after = full(type, row);
    const entry = logEntry(actor, 'update', type, after, before, after);
    if (Object.keys(entry.changes).length) addActivity([entry]);
    return after;
  };
  const logDelete = (type, rows, actor) =>
    addActivity(rows.map((x) => full(type, x)).map((x) => logEntry(actor, 'delete', type, x, x, {})));

  return {
    async listProperties(month, actor) {
      return properties
        .filter((p) => canSee(actor, p))
        .map((p) => {
          const paid = payments.filter((x) => x.property_id === p.id && x.period === month && canSee(actor, x));
          return {
            ...p,
            paid_amount: paid.reduce((s, x) => s + x.amount, 0),
            last_paid_on: paid.map((x) => x.paid_on).sort().pop() ?? null,
          };
        })
        .sort((a, b) => TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    },
    getProperty: async (id, actor) => copy(properties.find((p) => p.id === id && canSee(actor, p))),
    createProperty: async (p, actor) => create('property', properties, nextPropertyId++, p, actor),
    updateProperty: async (id, p, actor) => update('property', properties, id, p, actor),
    async deleteProperty(id, actor) {
      const row = properties.find((p) => p.id === id && canSee(actor, p));
      if (!row) return false;
      logDelete('property', [row], actor);
      logDelete('payment', payments.filter((x) => x.property_id === id), actor);
      logDelete('expense', expenses.filter((x) => x.property_id === id), actor);
      properties = properties.filter((p) => p.id !== id);
      payments = payments.filter((x) => x.property_id !== id);
      expenses = expenses.filter((x) => x.property_id !== id);
      return true;
    },
    async listPayments(propertyId, actor) {
      return payments
        .filter((x) => x.property_id === propertyId && canSee(actor, x))
        .sort((a, b) => b.period.localeCompare(a.period) || b.paid_on.localeCompare(a.paid_on) || b.id - a.id)
        .map(withProperty);
    },
    createPayment: async (p, actor) => create('payment', payments, nextPaymentId++, p, actor),
    updatePayment: async (id, p, actor) => update('payment', payments, id, p, actor),
    async deletePayment(id, actor) {
      const row = payments.find((x) => x.id === id && canSee(actor, x));
      if (!row) return false;
      logDelete('payment', [row], actor);
      payments = payments.filter((x) => x !== row);
      return true;
    },

    async listExpenses({ from, to }, actor) {
      return expenses
        .filter((e) => e.spent_on >= from && e.spent_on < to && canSee(actor, e))
        .sort((a, b) => b.spent_on.localeCompare(a.spent_on) || b.id - a.id)
        .map(withProperty);
    },
    createExpense: async (e, actor) => create('expense', expenses, nextExpenseId++, e, actor),
    updateExpense: async (id, e, actor) => update('expense', expenses, id, e, actor),
    async deleteExpense(id, actor) {
      const row = expenses.find((x) => x.id === id && canSee(actor, x));
      if (!row) return false;
      logDelete('expense', [row], actor);
      expenses = expenses.filter((x) => x !== row);
      return true;
    },
    async rentCollected({ periodFrom, periodTo }, actor) {
      const totals = new Map();
      for (const x of payments) {
        if (x.period < periodFrom || x.period > periodTo || !canSee(actor, x)) continue;
        totals.set(x.property_id, (totals.get(x.property_id) || 0) + x.amount);
      }
      return [...totals].map(([property_id, total]) => ({ property_id, total }));
    },
    async monthlyReport(actor) {
      const mine = (rows) => rows.filter((x) => canSee(actor, x));
      const sum = (rows, keyOf) => {
        const m = new Map();
        for (const r of rows) {
          const k = keyOf(r);
          if (k) m.set(k, (m.get(k) || 0) + r.amount);
        }
        return [...m].map(([k, total]) => [...k.split('|'), total]);
      };
      const typeOf = new Map(properties.map((p) => [p.id, p.type]));
      return {
        income: sum(mine(payments), (x) => typeOf.has(x.property_id) && `${x.period}|${typeOf.get(x.property_id)}`)
          .map(([period, type, total]) => ({ period, type, total })),
        expenses: sum(mine(expenses), (x) => `${x.spent_on.slice(0, 7)}|${x.category}`)
          .map(([period, category, total]) => ({ period, category, total })),
      };
    },

    addActivity: async (entries) => addActivity(entries),
    // The log of one property also lists the rent paid for it
    async listActivity({ before, limit, record_type, record_id, ...filters }) {
      const wanted = Object.entries(filters).filter(([, v]) => v);
      const isRecord = (a) => (!record_type || a.record_type === record_type) && (!record_id || a.record_id === record_id);
      const isRent = (a) =>
        record_type === 'property' && record_id && a.record_type === 'payment' && a.property_id === record_id && a.action !== 'read';
      return activity
        .filter((a) => (!before || a.id < before) && (isRecord(a) || isRent(a)) && wanted.every(([k, v]) => a[k] === v))
        .reverse()
        .slice(0, limit);
    },
    async listActivityUsers() {
      const names = new Map(activity.map((a) => [a.user_id, a.username]));
      return [...names].map(([user_id, username]) => ({ user_id, username })).sort((a, b) => a.username.localeCompare(b.username));
    },

    hasAdmin: async () => users.some((u) => u.role === 'admin'),
    findUserByLogin: async (login) => copy(users.find((u) => u.username === login || u.email === login)),
    async createUser(values) {
      const taken = users.find((u) => u.username === values.username || u.email === values.email);
      if (taken) throw new HttpError(409, `This ${taken.username === values.username ? 'username' : 'email'} is already in use`);
      if (values.role === 'admin' && users.some((u) => u.role === 'admin')) throw new HttpError(409, 'This account already exists');
      const row = { id: nextUserId++, photo: null, ...values, created_at: stamp() };
      users.push(row);
      return copy(row);
    },
    listStaff: async () => users.filter((u) => u.role === 'staff').sort((a, b) => a.username.localeCompare(b.username)).map(copy),
    async deleteStaff(id) {
      const before = users.length;
      users = users.filter((u) => u.id !== id || u.role !== 'staff');
      sessions = sessions.filter((s) => users.some((u) => u.id === s.user_id));
      return users.length < before;
    },
    async setStaffPassword(id, password_hash) {
      const user = users.find((u) => u.id === id && u.role === 'staff');
      if (!user) return false;
      user.password_hash = password_hash;
      sessions = sessions.filter((s) => s.user_id !== id);
      return true;
    },
    async createSession(s) {
      sessions.push(s);
    },
    async getSessionUser(id, now) {
      const s = sessions.find((x) => x.id === id && x.expires_at > now);
      return s ? copy(users.find((u) => u.id === s.user_id)) : null;
    },
    async deleteSession(id) {
      sessions = sessions.filter((s) => s.id !== id);
    },
    async deleteExpiredSessions(now) {
      sessions = sessions.filter((s) => s.expires_at > now);
    },
  };
}
