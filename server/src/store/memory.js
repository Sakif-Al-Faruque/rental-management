// In-memory store with the same interface as the SQL store.
// Used as a demo when the SQL database is not available. Changes are lost when the server restarts.
import { HttpError, todayInBangladesh } from '../validate.js';
import { collectionChanged, MOVED, paymentInfo, SENT, STEPS, stepValues, sumOf, undoValues, UNSENT } from './transfers.js';
import { canSee, logEntry, tenantEntry, tenantInfo, dueChanged, NO_DEED, TENANT_CHANGED } from './activity.js';
import { currentPeriod, duesOf, planCharges, planRate, rentIn, tenantOfMonth } from './dues.js';
import { checkPettyCash, paidFromPettyCash } from './pettyCash.js';
import { bigSample } from './bigSample.js';
import { importEntry, makeFile, resetEntry, USER_COLUMNS, userMapper } from './backup.js';
import { CATEGORY_EXISTS, checkDecision, checkModify, checkPending, isSpent } from './requests.js';
import { FILE_KINDS, makeCode, memoFileName, tenantFileName } from './naming.js';
import { sampleProperties, sampleTenants, samplePayments, sampleExpenses } from './sampleData.js';

const TYPE_ORDER = { apartment: 0, shop: 1 };
const stamp = () => new Date().toISOString().slice(0, 19).replace('T', ' ');
const copy = (o) => (o ? { ...o } : null);

export function createMemoryStore() {
  let properties = [];
  let tenants = [];
  let nextTenantId = 1;
  let files = []; // { tenant_id, kind, file_name, data }
  let payments = [];
  let charges = []; // { property_id, tenant_id, period, amount }, see dues.js
  let rates = []; // { property_id, period, amount }: the rent from a month on (see rentIn in dues.js)
  let nextPropertyId = 1;
  let nextPaymentId = 1;
  let expenses = [];
  let nextExpenseId = 1;
  const categories = []; // { name, petty_cash }
  const pettyCash = new Map(); // YYYY-MM -> { amount, used_before }
  let memos = []; // { expense_id, file_name, data }
  let users = [];
  let sessions = [];
  let nextUserId = 1;
  const activity = [];
  let nextActivityId = 1;

  const newCode = (values, added = new Date()) => {
    const code = makeCode(values, added);
    return properties.some((p) => p.code === code) ? newCode(values, added) : code;
  };

  // The standard sample data, added to what is there
  const addSample = () => {
  const first = properties.length;
  for (const p of sampleProperties) properties.push({ id: nextPropertyId++, code: newCode(p), ...p, created_by: null, created_at: stamp() });
  const at = (index) => properties[first + index];
  for (const { index, ...t } of sampleTenants()) {
    tenants.push({ id: nextTenantId++, property_id: at(index).id, passport: null, ...t, created_at: stamp() });
  }
  for (const { index, ...pay } of samplePayments()) {
    payments.push({ id: nextPaymentId++, property_id: at(index).id, ...pay, ...UNSENT, created_by: null, created_at: stamp() });
  }
  for (const { index, ...exp } of sampleExpenses()) {
    expenses.push({ id: nextExpenseId++, property_id: index === null ? null : at(index).id, ...exp, status: null, petty_cash: null, created_by: null, created_at: stamp() });
  }
  };
  addSample();

  // Adds the property's name, type and ID like the SQL join does
  // See sql.js
  const userName = (id) => (id === null ? null : (users.find((u) => u.id === id) ?? activity.findLast((x) => x.user_id === id))?.username ?? null);
  const withProperty = (e) => {
    const p = properties.find((x) => x.id === e.property_id);
    return { ...e, property_name: p?.name ?? null, property_type: p?.type ?? null, property_code: p?.code ?? null };
  };
  const fullTenant = (t) => {
    const nameOf = (kind) => files.find((f) => f.tenant_id === t.id && f.kind === kind)?.file_name ?? null;
    return { ...withProperty(t), nid_file: nameOf('nid'), passport_file: nameOf('passport'), deed_file: nameOf('deed') };
  };

  const fullExpense = (e) => ({ ...withProperty(e), memo_file: memos.find((m) => m.expense_id === e.id)?.file_name ?? null });
  const saveMemo = (expense_id, data) => {
    if (data) memos = [...memos.filter((m) => m.expense_id !== expense_id), { expense_id, file_name: memoFileName(expense_id), data }];
  };

  const addActivity = (entries) => {
    for (const e of entries) activity.push({ id: nextActivityId++, ...e, created_at: new Date().toISOString() });
  };
  // Adds the property name where it applies
  const full = (type, row) => (type === 'property' ? { ...row } : type === 'tenant' ? fullTenant(row) : type === 'expense' ? fullExpense(row) : withProperty(row));

  const create = (type, rows, id, values, actor) => {
    const row = { id, ...values, created_by: actor.id, created_at: stamp() };
    rows.push(row);
    const result = full(type, row);
    addActivity([logEntry(actor, 'create', type, result, {}, result)]);
    return result;
  };
  // change(), if given, makes more changes that belong to this one; replaced: see sql.js
  // extra: more { field: [old, new] } for the log entry
  const update = (type, rows, id, values, actor, change, replaced = [], extra = {}) => {
    const row = rows.find((x) => x.id === id && canSee(actor, x));
    if (!row) return null;
    const before = full(type, row);
    Object.assign(row, values);
    change?.();
    const after = full(type, row);
    const entry = logEntry(actor, 'update', type, after, before, after);
    for (const f of replaced) entry.changes[f] = [before[f], after[f]];
    Object.assign(entry.changes, extra);
    if (Object.keys(entry.changes).length) addActivity([entry]);
    return after;
  };
  const logDelete = (type, rows, actor) =>
    addActivity(rows.map((x) => full(type, x)).map((x) => logEntry(actor, 'delete', type, x, x, {})));

  // See setTenant in sql.js
  const pettyRows = () => [...pettyCash].map(([period, v]) => ({ period, ...v })).sort((a, b) => a.period.localeCompare(b.period));
  // See checkCash in sql.js
  const checkCash = (id, spentOn, amount) => {
    const period = spentOn.slice(0, 7), rows = pettyRows();
    checkPettyCash(rows, period, paidFromPettyCash(expenses.filter((x) => x.id !== id && x.spent_on.startsWith(period))), amount);
  };
  const currentTenant = (property_id) => tenants.find((t) => t.property_id === property_id && !t.left_on);
  const saveFiles = (tenant, added) => {
    const { code } = properties.find((p) => p.id === tenant.property_id);
    for (const kind of FILE_KINDS) {
      const old = files.find((f) => f.tenant_id === tenant.id && f.kind === kind);
      if (!added[kind] && !old) continue;
      const file_name = tenantFileName(tenant, kind, code);
      if (!file_name) continue;
      const values = { file_name, ...(added[kind] && { data: added[kind] }) };
      if (old) Object.assign(old, values);
      else files.push({ tenant_id: tenant.id, kind, ...values });
    }
  };
  const changeTenant = (row, { files: added = {}, ...values }, actor) => {
    if (row.left_on && added.deed) throw new HttpError(400, NO_DEED);
    const before = fullTenant(row);
    Object.assign(row, values);
    if (values.left_on) files = files.filter((f) => f.tenant_id !== row.id || f.kind !== 'deed');
    saveFiles(row, added);
    const after = fullTenant(row);
    const entry = tenantEntry(actor, before, after, added);
    if (Object.keys(entry.changes).length) addActivity([entry]);
    return after;
  };
  const archive = (row, actor) => changeTenant(row, { left_on: todayInBangladesh() }, actor);
  const checkTenant = (tenant, current) => {
    if (tenant && tenant.id !== (current?.id ?? null)) throw new HttpError(409, TENANT_CHANGED);
  };
  const setTenant = (property_id, tenant, actor) => {
    const current = currentTenant(property_id);
    if (tenant === undefined || (tenant === null && !current)) return;
    if (tenant === null) return archive(current, actor);
    const { id, ...values } = tenant;
    if (current) return changeTenant(current, values, actor);
    const { files: added = {}, ...details } = values;
    const row = { id: nextTenantId++, property_id, ...details, left_on: null, created_at: stamp() };
    tenants.push(row);
    saveFiles(row, added);
    addActivity([logEntry(actor, 'create', 'tenant', fullTenant(row), {}, fullTenant(row))]);
  };

  const ratesOf = (property_id) => rates.filter((r) => r.property_id === property_id);
  // See chargeRents in sql.js
  const aboutRent = (p) => {
    const paid = new Map();
    for (const x of payments) if (x.property_id === p.id) paid.set(x.period, (paid.get(x.period) ?? 0) + x.amount);
    const own = ratesOf(p.id);
    return { rent: (period) => rentIn(p, own, period), tenant: currentTenant(p.id) ?? null, charges: charges.filter((c) => c.property_id === p.id), paid };
  };
  // The rent seen from a month: that of the tenant who lived there then
  const rentInMonth = (p, month) => {
    const now = aboutRent(p);
    return { ...now, tenant: tenantOfMonth(tenants.filter((t) => t.property_id === p.id), now.charges, month) };
  };
  const chargeRent = (p) => {
    const now = aboutRent(p);
    const { add, take, drop } = planCharges(now);
    for (const c of take) c.tenant_id = now.tenant.id;
    charges = charges.filter((c) => !drop.includes(c));
    for (const c of add) charges.push({ ...c, property_id: p.id, tenant_id: now.tenant.id });
  };

  return {
    async listProperties(month, actor) {
      properties.forEach(chargeRent);
      return properties
        .filter((p) => canSee(actor, p))
        .map((p) => {
          const paid = payments.filter((x) => x.property_id === p.id && x.period === month && canSee(actor, x));
          const about = rentInMonth(p, month);
          return {
            ...p,
            monthly_rent: rentIn(p, ratesOf(p.id), month), // the rent of the month on screen
            current_rent: p.monthly_rent,
            ...tenantInfo(tenants.filter((t) => t.property_id === p.id).map(fullTenant), about.tenant),
            ...paymentInfo(paid, userName),
            ...duesOf({ ...about, month }),
          };
        })
        .sort((a, b) => TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    },
    getProperty: async (id, actor) => copy(properties.find((p) => p.id === id && canSee(actor, p))),
    async createProperty({ tenant, rent_from: _, ...p }, actor) {
      checkTenant(tenant, null);
      const row = create('property', properties, nextPropertyId++, { code: newCode(p), ...p }, actor);
      setTenant(row.id, tenant, actor);
      return row;
    },
    // monthly_rent is the rent from the month rent_from on (this month if not given); see planRate in dues.js
    async updateProperty(id, { tenant, rent_from, monthly_rent, ...p }, actor) {
      const property = properties.find((x) => x.id === id && canSee(actor, x));
      if (!property) return null;
      checkTenant(tenant, currentTenant(id));
      chargeRent(property); // at the old rents
      const from = rent_from ?? currentPeriod();
      const plan = planRate(property, ratesOf(id), charges.filter((c) => c.property_id === id), from, monthly_rent);
      const row = update('property', properties, id, { ...p, monthly_rent: plan ? plan.current : property.monthly_rent }, actor, () => {
        if (!plan) return;
        rates = rates.filter((r) => r.property_id !== id || !plan.set.some((s) => s.period === r.period));
        rates.push(...plan.set.map((s) => ({ ...s, property_id: id })));
        for (const c of plan.reprice) c.amount = monthly_rent;
      }, [], plan ? { rent_from: plan.change } : {});
      setTenant(id, tenant, actor);
      return row;
    },
    async deleteProperty(id, actor) {
      const row = properties.find((p) => p.id === id && canSee(actor, p));
      if (!row) return false;
      logDelete('property', [row], actor);
      logDelete('tenant', tenants.filter((x) => x.property_id === id), actor);
      logDelete('payment', payments.filter((x) => x.property_id === id), actor);
      logDelete('expense', expenses.filter((x) => x.property_id === id), actor);
      properties = properties.filter((p) => p.id !== id);
      tenants = tenants.filter((x) => x.property_id !== id);
      files = files.filter((f) => tenants.some((t) => t.id === f.tenant_id));
      payments = payments.filter((x) => x.property_id !== id);
      charges = charges.filter((x) => x.property_id !== id);
      rates = rates.filter((x) => x.property_id !== id);
      expenses = expenses.filter((x) => x.property_id !== id);
      memos = memos.filter((m) => expenses.some((x) => x.id === m.expense_id));
      return true;
    },
    async listTenants(actor) {
      const mine = new Map(properties.filter((p) => canSee(actor, p)).map((p) => [p.id, p]));
      return tenants
        .filter((t) => mine.has(t.property_id))
        .sort((a, b) => b.id - a.id)
        .map((t) => ({ ...fullTenant(t), property_location: mine.get(t.property_id).location }));
    },
    async getTenantFile(id, kind, actor) {
      const row = tenants.find((t) => t.id === id);
      const file = files.find((f) => f.tenant_id === id && f.kind === kind);
      if (!row || !file || !properties.some((p) => p.id === row.property_id && canSee(actor, p))) return null;
      return { tenant: fullTenant(row), file_name: file.file_name, data: file.data };
    },
    async updateTenant(id, values, actor) {
      const row = tenants.find((t) => t.id === id);
      if (!row || !properties.some((p) => p.id === row.property_id && canSee(actor, p))) return null;
      return changeTenant(row, values, actor);
    },
    async archiveTenant(propertyId, tenantId, actor) {
      if (!properties.some((p) => p.id === propertyId && canSee(actor, p))) return null;
      const current = currentTenant(propertyId);
      if (current?.id !== tenantId) throw new HttpError(409, TENANT_CHANGED);
      return archive(current, actor);
    },

    async listPayments(propertyId, actor) {
      return payments
        .filter((x) => x.property_id === propertyId && canSee(actor, x))
        .sort((a, b) => b.period.localeCompare(a.period) || b.paid_on.localeCompare(a.paid_on) || b.id - a.id)
        .map((x) => ({ ...withProperty(x), collected_by: userName(x.created_by), sent_by: userName(x.sent_by), received_by: userName(x.received_by) }));
    },
    // See sql.js
    async createPayments(list, actor) {
      for (const p of list) {
        const property = properties.find((x) => x.id === p.property_id && canSee(actor, x));
        if (!property) throw new HttpError(404, 'Property not found');
        chargeRent(property);
        if (duesOf({ ...rentInMonth(property, p.period), month: p.period }).due_amount !== p.amount) throw new HttpError(409, dueChanged(property.name));
      }
      const rows = list.map((p) => create('payment', payments, nextPaymentId++, { ...p, ...UNSENT }, actor));
      return { count: rows.length, payments: rows };
    },
    createPayment: async (p, actor) => create('payment', payments, nextPaymentId++, { ...p, ...UNSENT }, actor),
    // See sql.js
    async movePayments(step, { period, items, values }, actor) {
      const names = items.map((x) => properties.find((p) => p.id === x.property_id && canSee(actor, p))?.name);
      if (names.includes(undefined)) throw new HttpError(404, 'Property not found');
      const found = items.map((x) => payments.filter((p) => p.property_id === x.property_id && p.period === period && p.status === STEPS[step].from && canSee(actor, p)));
      items.forEach((x, i) => {
        if (sumOf(found[i]) !== x.amount) throw new HttpError(409, collectionChanged(names[i]));
      });
      const rows = found.flat().sort((a, b) => a.id - b.id);
      const changes = stepValues(STEPS[step], values, actor);
      for (const p of rows) update('payment', payments, p.id, changes, actor);
      return { count: rows.length };
    },
    async updatePayment(id, p, actor) {
      const row = payments.find((x) => x.id === id && canSee(actor, x));
      if (row && row.status !== 'collected') throw new HttpError(409, SENT);
      return update('payment', payments, id, p, actor);
    },
    async receivePayment(id, { amount, values }, actor) {
      const row = payments.find((x) => x.id === id && canSee(actor, x));
      if (row && (row.status !== STEPS.receive.from || row.amount !== amount)) throw new HttpError(409, MOVED);
      return update('payment', payments, id, stepValues(STEPS.receive, values, actor), actor);
    },
    async cancelStep(id, status, actor) {
      const row = payments.find((x) => x.id === id && canSee(actor, x));
      if (row && row.status !== status) throw new HttpError(409, MOVED);
      return update('payment', payments, id, undoValues(status), actor);
    },
    async deletePayment(id, actor) {
      const row = payments.find((x) => x.id === id && canSee(actor, x));
      if (!row) return false;
      if (row.status !== 'collected') throw new HttpError(409, SENT);
      logDelete('payment', [row], actor);
      payments = payments.filter((x) => x !== row);
      return true;
    },

    async listExpenses({ from, to }, actor) {
      return expenses
        .filter((e) => e.spent_on >= from && e.spent_on < to && canSee(actor, e))
        .sort((a, b) => b.spent_on.localeCompare(a.spent_on) || b.id - a.id)
        .map(fullExpense);
    },
    async createExpense({ memo, ...e }, actor) {
      const id = nextExpenseId++;
      saveMemo(id, memo);
      return create('expense', expenses, id, { status: null, petty_cash: null, ...e }, actor);
    },
    async updateExpense(id, { memo, ...e }, actor) {
      const row = expenses.find((x) => x.id === id && canSee(actor, x));
      if (row) checkModify(row, actor);
      if (row?.petty_cash && e.petty_cash !== null && row.status === 'confirmed') checkCash(id, e.spent_on, e.amount);
      return update('expense', expenses, id, e, actor, () => saveMemo(id, memo), memo ? ['memo_file'] : []);
    },
    async decideExpense(id, { amount, values, noPettyCash }, actor) {
      const row = expenses.find((x) => x.id === id && canSee(actor, x));
      if (row) checkDecision(row, amount, noPettyCash);
      if (row && values.petty_cash) checkCash(id, row.spent_on, row.amount);
      return update('expense', expenses, id, values, actor);
    },
    async confirmExpenses(items, actor) {
      for (const { id, amount } of items) {
        const row = expenses.find((x) => x.id === id && canSee(actor, x));
        if (!row) throw new HttpError(404, 'Expense not found');
        checkPending(row, amount);
      }
      for (const { id } of [...items].sort((a, b) => a.id - b.id)) update('expense', expenses, id, { status: 'confirmed' }, actor);
    },
    listPettyCash: async () => pettyRows(),
    setPettyCash: async (period, amount, actor, used_before = 0) => void pettyCash.set(period, { amount, used_before }),
    listCategories: async () => categories.map(copy).sort((a, b) => a.name.localeCompare(b.name)),
    async createCategory({ name, petty_cash }) {
      if (categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) throw new HttpError(409, CATEGORY_EXISTS);
      categories.push({ name, petty_cash, replaces: null });
    },
    async updateCategory(oldName, { name, petty_cash }, actor, builtIn) {
      if (builtIn) {
        if (categories.some((c) => c.replaces === oldName)) return false;
        if (categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) throw new HttpError(409, CATEGORY_EXISTS);
        categories.push({ name, petty_cash, replaces: oldName });
        for (const e of expenses) if (e.category === oldName) e.category = name;
        return true;
      }
      const found = categories.find((c) => c.name === oldName);
      if (!found) return false;
      if (categories.some((c) => c !== found && c.name.toLowerCase() === name.toLowerCase())) throw new HttpError(409, CATEGORY_EXISTS);
      Object.assign(found, { name, petty_cash });
      for (const e of expenses) if (e.category === oldName) e.category = name;
      return true;
    },
    async getMemo(id, actor) {
      const row = expenses.find((x) => x.id === id && canSee(actor, x));
      const file = memos.find((m) => m.expense_id === id);
      return row && file ? { expense: fullExpense(row), file_name: file.file_name, data: file.data } : null;
    },
    async deleteExpense(id, actor) {
      const row = expenses.find((x) => x.id === id && canSee(actor, x));
      if (!row) return false;
      logDelete('expense', [row], actor);
      expenses = expenses.filter((x) => x !== row);
      memos = memos.filter((m) => m.expense_id !== id);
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
        income: sum(mine(payments).filter((x) => x.status === 'received'), (x) => typeOf.has(x.property_id) && `${x.period}|${typeOf.get(x.property_id)}`)
          .map(([period, type, total]) => ({ period, type, total })),
        expenses: sum(mine(expenses).filter(isSpent), (x) => `${x.spent_on.slice(0, 7)}|${x.petty_cash ? 'petty_cash' : x.category}`)
          .map(([period, category, total]) => ({ period, category, total })),
      };
    },

    addActivity: async (entries) => addActivity(entries),
    // The log of one property also lists its tenants and the rent paid for it
    async listActivity({ before, limit, record_type, record_id, ...filters }) {
      const wanted = Object.entries(filters).filter(([, v]) => v);
      const isRecord = (a) => (!record_type || a.record_type === record_type) && (!record_id || a.record_id === record_id);
      const isPart = (a) =>
        record_type === 'property' && record_id && ['payment', 'tenant'].includes(a.record_type) && a.property_id === record_id && a.action !== 'read';
      return activity
        .filter((a) => (!before || a.id < before) && (isRecord(a) || isPart(a)) && wanted.every(([k, v]) => a[k] === v))
        .reverse()
        .slice(0, limit);
    },
    async listActivityUsers() {
      const names = new Map(activity.map((a) => [a.user_id, a.username]));
      return [...names].map(([user_id, username]) => ({ user_id, username })).sort((a, b) => a.username.localeCompare(b.username));
    },

    // ---- Data file: see exportData and importData in sql.js ----
    async exportData(actor) {
      return makeFile(actor, {
        users: users.filter((u) => u.role === 'staff'),
        properties, tenants, payments, rent_charges: charges, rent_rates: rates, expenses,
        expense_categories: categories,
        petty_cash: [...pettyCash].map(([period, v]) => ({ period, ...v })),
        activity_log: activity,
      });
    },
    async importData({ admin: fileAdmin, tables: T, exportedAt }, actor) {
      const me = users.find((u) => u.id === actor.id);
      if (T.users.some((u) => u.username.toLowerCase() === me.username.toLowerCase() || u.email.toLowerCase() === me.email.toLowerCase())) {
        throw new HttpError(409, 'A staff account in the file has the same username or email as you, the admin, so nothing was imported.');
      }
      const fileTenants = new Map(T.tenants.map((r) => [r.id, r])), fileExpenses = new Map(T.expenses.map((r) => [r.id, r]));
      files = files.filter((f) => { const o = tenants.find((x) => x.id === f.tenant_id), n = fileTenants.get(f.tenant_id); return o && n && o.name === n.name && o.property_id === n.property_id; });
      memos = memos.filter((m) => { const o = expenses.find((x) => x.id === m.expense_id), n = fileExpenses.get(m.expense_id); return o && n && o.description === n.description && o.amount === n.amount; });
      users = users.filter((u) => u.role !== 'staff');
      sessions = sessions.filter((s) => users.some((u) => u.id === s.user_id));
      const ids = new Map();
      for (const { id, ...u } of T.users) {
        ids.set(id, nextUserId);
        users.push({ ...u, id: nextUserId++, role: 'staff', created_at: u.created_at ?? stamp() });
      }
      const userOf = userMapper(fileAdmin.id, actor.id, ids);
      const rows = (name) => T[name].map((r) => {
        const o = { ...r };
        for (const c of USER_COLUMNS[name]) o[c] = userOf(o[c]);
        // This store keeps times as YYYY-MM-DD HH:MM:SS (UTC), except in the log
        if (name !== 'activity_log') for (const c of Object.keys(o)) if (c.endsWith('_at') && o[c]) o[c] = o[c].slice(0, 19).replace('T', ' ');
        return o;
      });
      properties = rows('properties').map((p) => ({ ...p, address: p.address ?? '' })); // empty in the file is null
      tenants = rows('tenants');
      payments = rows('payments');
      charges = rows('rent_charges').map(({ created_at, ...c }) => c);
      rates = rows('rent_rates').map(({ created_at, ...r }) => r);
      expenses = rows('expenses');
      categories.splice(0, categories.length, ...rows('expense_categories').map(({ name, petty_cash, replaces }) => ({ name, petty_cash, replaces })));
      pettyCash.clear();
      for (const { period, amount, used_before } of rows('petty_cash')) pettyCash.set(period, { amount, used_before: used_before ?? 0 });
      activity.splice(0, activity.length, ...rows('activity_log').map((a) => ({ ...a, changes: JSON.parse(a.changes) })));
      const next = (list) => list.reduce((m, r) => Math.max(m, r.id), 0) + 1;
      nextPropertyId = next(properties);
      nextTenantId = next(tenants);
      nextPaymentId = next(payments);
      nextExpenseId = next(expenses);
      nextActivityId = next(activity);
      addActivity([importEntry(actor, exportedAt, T)]);
    },

    async resetData(actor, sample = false) {
      properties = [];
      tenants = [];
      files = [];
      payments = [];
      charges = [];
      rates = [];
      expenses = [];
      memos = [];
      categories.splice(0);
      pettyCash.clear();
      activity.splice(0);
      users = users.filter((u) => u.role !== 'staff');
      sessions = sessions.filter((s) => users.some((u) => u.id === s.user_id));
      if (sample) {
        // 100 properties with 3 months of rent and expenses (see bigSample.js)
        const data = bigSample(actor.id);
        const at = data.properties.map((p) => {
          const row = { id: nextPropertyId++, code: newCode(p), ...p, created_by: actor.id, created_at: stamp() };
          properties.push(row);
          return row;
        });
        for (const { index, ...t } of data.tenants) {
          const row = { id: nextTenantId++, property_id: at[index].id, ...t, created_at: stamp() };
          tenants.push(row);
          charges.push(...data.charges.filter((c) => c.index === index).map(({ index: _, ...c }) => ({ ...c, property_id: row.property_id, tenant_id: row.id })));
        }
        const text = (date) => (date ? date.toISOString().slice(0, 19).replace('T', ' ') : null);
        for (const { index, ...pay } of data.payments) {
          payments.push({ id: nextPaymentId++, property_id: at[index].id, ...UNSENT, ...pay, sent_at: text(pay.sent_at), received_at: text(pay.received_at), created_by: actor.id, created_at: stamp() });
        }
        for (const { index, ...exp } of data.expenses) {
          expenses.push({ id: nextExpenseId++, property_id: index === null ? null : at[index].id, ...exp, created_by: actor.id, created_at: stamp() });
        }
      }
      addActivity([resetEntry(actor, sample)]);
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
    async updateAccount(id, values) {
      const taken = users.find((u) => u.id !== id && (u.username === values.username || u.email === values.email));
      if (taken) throw new HttpError(409, `This ${taken.username === values.username ? 'username' : 'email'} is already in use`);
      const user = users.find((u) => u.id === id);
      Object.assign(user, values);
      if (values.password_hash) sessions = sessions.filter((s) => s.user_id !== id);
      return copy(user);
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
