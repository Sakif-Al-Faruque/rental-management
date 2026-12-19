// In-memory store with the same interface as the SQL store.
// Used as a demo when the SQL database is not available. Changes are lost when the server restarts.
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

  for (const p of sampleProperties) properties.push({ id: nextPropertyId++, ...p, created_at: stamp() });
  for (const { index, ...pay } of samplePayments()) {
    payments.push({ id: nextPaymentId++, property_id: properties[index].id, ...pay, created_at: stamp() });
  }
  for (const { index, ...exp } of sampleExpenses()) {
    expenses.push({ id: nextExpenseId++, property_id: index === null ? null : properties[index].id, ...exp, created_at: stamp() });
  }

  // Adds property_name/property_type like the SQL join does
  const withProperty = (e) => {
    const p = properties.find((x) => x.id === e.property_id);
    return { ...e, property_name: p?.name ?? null, property_type: p?.type ?? null };
  };

  return {
    async listProperties(month) {
      return properties
        .map((p) => {
          const paid = payments.filter((x) => x.property_id === p.id && x.period === month);
          return {
            ...p,
            paid_amount: paid.reduce((s, x) => s + x.amount, 0),
            last_paid_on: paid.map((x) => x.paid_on).sort().pop() ?? null,
          };
        })
        .sort((a, b) => TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    },
    async getProperty(id) {
      return copy(properties.find((p) => p.id === id));
    },
    async createProperty(p) {
      const row = { id: nextPropertyId++, ...p, created_at: stamp() };
      properties.push(row);
      return copy(row);
    },
    async updateProperty(id, p) {
      const row = properties.find((x) => x.id === id);
      if (!row) return null;
      Object.assign(row, p);
      return copy(row);
    },
    async deleteProperty(id) {
      const before = properties.length;
      properties = properties.filter((p) => p.id !== id);
      payments = payments.filter((x) => x.property_id !== id);
      expenses = expenses.filter((x) => x.property_id !== id);
      return properties.length < before;
    },
    async listPayments(propertyId) {
      return payments
        .filter((x) => x.property_id === propertyId)
        .sort((a, b) => b.period.localeCompare(a.period) || b.paid_on.localeCompare(a.paid_on) || b.id - a.id)
        .map(copy);
    },
    async createPayment(p) {
      const row = { id: nextPaymentId++, ...p, created_at: stamp() };
      payments.push(row);
      return copy(row);
    },
    async deletePayment(id) {
      const before = payments.length;
      payments = payments.filter((x) => x.id !== id);
      return payments.length < before;
    },

    async listExpenses({ from, to }) {
      return expenses
        .filter((e) => e.spent_on >= from && e.spent_on < to)
        .sort((a, b) => b.spent_on.localeCompare(a.spent_on) || b.id - a.id)
        .map(withProperty);
    },
    async getExpense(id) {
      const e = expenses.find((x) => x.id === id);
      return e ? withProperty(e) : null;
    },
    async createExpense(e) {
      const row = { id: nextExpenseId++, ...e, created_at: stamp() };
      expenses.push(row);
      return withProperty(row);
    },
    async updateExpense(id, e) {
      const row = expenses.find((x) => x.id === id);
      if (!row) return null;
      Object.assign(row, e);
      return withProperty(row);
    },
    async deleteExpense(id) {
      const before = expenses.length;
      expenses = expenses.filter((x) => x.id !== id);
      return expenses.length < before;
    },
    async rentCollected({ periodFrom, periodTo }) {
      const totals = new Map();
      for (const x of payments) {
        if (x.period < periodFrom || x.period > periodTo) continue;
        totals.set(x.property_id, (totals.get(x.property_id) || 0) + x.amount);
      }
      return [...totals].map(([property_id, total]) => ({ property_id, total }));
    },
    async monthlyReport() {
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
        income: sum(payments, (x) => typeOf.has(x.property_id) && `${x.period}|${typeOf.get(x.property_id)}`)
          .map(([period, type, total]) => ({ period, type, total })),
        expenses: sum(expenses, (x) => `${x.spent_on.slice(0, 7)}|${x.category}`)
          .map(([period, category, total]) => ({ period, category, total })),
      };
    },
  };
}
