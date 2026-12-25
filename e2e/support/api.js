// Sets up test data through the app's own API, so each UI test starts from a known state quickly.
// Every call goes to the local test copy of the app (see env.js).
import { request } from '@playwright/test';
import { ADMIN, BASE_URL, STAFF, TINY_PNG } from './env.js';
import { firstOf, shiftMonth, thisMonth, today } from './dates.js';

export class Api {
  /** @param {import('@playwright/test').APIRequestContext} ctx */
  constructor(ctx) {
    this.ctx = ctx;
  }

  static async create() {
    return new Api(await request.newContext({ baseURL: BASE_URL }));
  }

  /** Another API session, logged in as this user (such as the staff), for setting up their records */
  async as(user) {
    const other = await Api.create();
    await other.login(user);
    this.others = [...(this.others ?? []), other];
    return other;
  }

  async call(method, path, data) {
    const res = await this.ctx.fetch(`/api${path}`, { method, data, failOnStatusCode: false });
    const text = await res.text();
    let body;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }
    return { status: res.status(), body };
  }
  async ok(method, path, data) {
    const r = await this.call(method, path, data);
    if (r.status >= 400) throw new Error(`${method} ${path} → ${r.status}: ${JSON.stringify(r.body)}`);
    return r.body;
  }

  // ---- Accounts ----
  async adminExists() {
    return (await this.ok('GET', '/auth/status')).adminExists;
  }
  async ensureAdmin() {
    if (!(await this.adminExists())) await this.ok('POST', '/auth/register', ADMIN);
  }
  async login(user = ADMIN) {
    return this.ok('POST', '/auth/login', { login: user.username, password: user.password });
  }
  async logout() {
    await this.call('POST', '/auth/logout');
  }
  async storageState() {
    return this.ctx.storageState();
  }

  /**
   * Puts the admin account back to ADMIN after a test that changed it (Settings → Admin information),
   * also when that test failed halfway. logins: the other usernames and passwords it may have now.
   */
  async restoreAdmin(logins = []) {
    for (const [login, password] of [[ADMIN.username, ADMIN.password], ...logins]) {
      const r = await this.call('POST', '/auth/login', { login, password });
      if (r.status !== 200) continue;
      const same = r.body.username === ADMIN.username && r.body.email === ADMIN.email && r.body.phone === ADMIN.phone && password === ADMIN.password;
      if (!same) {
        await this.ok('PUT', '/auth/account', { username: ADMIN.username, email: ADMIN.email, phone: ADMIN.phone, new_password: password === ADMIN.password ? '' : ADMIN.password, current_password: password });
      }
      return;
    }
    throw new Error('The admin account could not be put back: none of the known passwords work.');
  }

  /** Deletes all data except the admin account. Staff accounts go too. */
  async reset() {
    await this.ensureAdmin();
    await this.login();
    await this.ok('POST', '/data/reset', { password: ADMIN.password });
  }

  async createStaff(staff = STAFF) {
    return this.ok('POST', '/staff', { ...staff, photo: TINY_PNG });
  }

  // ---- Properties ----
  /** A property. tenant: true for a default tenant onboarded on the 1st of this month, or tenant fields. */
  async property({ name, type = 'apartment', location = 'dhaka', address = 'Mirpur 10', rent = 20000, dueDay = 28, tenant } = {}) {
    const body = { name, type, location, address, monthly_rent: rent, due_day: dueDay, notes: '' };
    if (tenant) {
      body.tenant = {
        name: `Tenant of ${name}`,
        nid: String(1000000000 + Math.floor(Math.random() * 8999999999)).slice(0, 10),
        phone: '01811111111',
        onboarded_on: firstOf(thisMonth()),
        ...(tenant === true ? {} : tenant),
      };
    }
    return this.ok('POST', '/properties', body);
  }
  async properties(month = thisMonth()) {
    return this.ok('GET', `/properties?month=${month}`);
  }
  async findProperty(name, month = thisMonth()) {
    return (await this.properties(month)).find((p) => p.name === name);
  }

  // ---- Rent ----
  async collect(propertyId, amount, { period = thisMonth(), method = 'cash', paidOn = today() } = {}) {
    return this.ok('POST', '/payments', { property_id: propertyId, period, amount, paid_on: paidOn, method, note: '' });
  }
  async send(items, period = thisMonth()) {
    return this.ok('POST', '/payments/send', { period, on: today(), method: 'cash', note: '', items });
  }
  async receive(items, period = thisMonth()) {
    return this.ok('POST', '/payments/receive', { period, on: today(), method: 'cash', note: '', items });
  }
  /** Collects, sends and receives: the rent reaches the admin */
  async collectAndReceive(propertyId, amount) {
    await this.collect(propertyId, amount);
    await this.send([{ property_id: propertyId, amount }]);
    await this.receive([{ property_id: propertyId, amount }]);
  }

  // ---- Expenses ----
  async expense({ propertyId = null, category = 'repair', amount, description, vendor = 'Test Vendor', spentOn = today() }) {
    return this.ok('POST', '/expenses', { property_id: propertyId, category, amount, spent_on: spentOn, description, vendor });
  }
  async confirmExpense(id, amount, pettyCash = false) {
    return this.ok('POST', `/expenses/${id}/decide`, { status: 'confirmed', amount, ...(pettyCash && { petty_cash: true }) });
  }
  async confirmedExpense(fields) {
    const e = await this.expense(fields);
    await this.confirmExpense(e.id, e.amount);
    return e;
  }
  async addPettyCash(amount, period = thisMonth()) {
    return this.ok('POST', '/expenses/petty-cash/add', { period, amount });
  }
  async category(name, pettyCash = true) {
    return this.ok('POST', '/expenses/categories', { name, petty_cash: pettyCash });
  }
  async pnl(year = Number(thisMonth().slice(0, 4))) {
    return this.ok('GET', `/reports/pnl?year=${year}`);
  }

  // ---- Data file ----
  async exportFile() {
    return this.ok('GET', '/data/export');
  }
  async importFile(file, password = ADMIN.password) {
    return this.ok('POST', '/data/import', { password, file });
  }

  /**
   * Makes the tenants of these properties older: as if they were added `months` months ago, onboarded on the 1st.
   * The app then charges them for every month since, which gives rent due from earlier months.
   * Done through export and import, the only way to change when a record was added.
   */
  async backdate(propertyIds, months = 1) {
    const file = await this.exportFile();
    const T = file.tables;
    const col = (table, name) => T[table].columns.indexOf(name);
    const start = shiftMonth(thisMonth(), -months);
    const time = `${firstOf(start)}T00:00:00.000Z`;
    const ids = new Set(propertyIds);
    for (const row of T.properties.rows) if (ids.has(row[col('properties', 'id')])) row[col('properties', 'created_at')] = time;
    for (const row of T.tenants.rows) {
      if (!ids.has(row[col('tenants', 'property_id')])) continue;
      row[col('tenants', 'created_at')] = time;
      row[col('tenants', 'onboarded_on')] = firstOf(start);
    }
    T.rent_charges.rows = T.rent_charges.rows.filter((row) => !ids.has(row[col('rent_charges', 'property_id')]));
    await this.importFile(file);
  }

  /**
   * Gives a vacant property the tenants it had: stays = [{ name, from: 'YYYY-MM-DD', left: 'YYYY-MM-DD' or none }].
   * A tenant who has left is charged the rent of every month they were there on the 1st, as the app did at the
   * time; the current one (no left) is charged by the app itself. Done through export and import, the only way to
   * make a past tenant. Returns the tenants' ids.
   */
  async tenantHistory(property, stays) {
    const file = await this.exportFile();
    const T = file.tables;
    const col = (table, name) => T[table].columns.indexOf(name);
    const put = (table, values) => T[table].rows.push(T[table].columns.map((c) => values[c] ?? null));
    const time = (day) => `${day}T00:00:00.000Z`;
    const first = stays.map((s) => s.from).sort()[0];
    for (const row of T.properties.rows) if (row[col('properties', 'id')] === property.id) row[col('properties', 'created_at')] = time(first);
    let id = Math.max(0, ...T.tenants.rows.map((r) => r[col('tenants', 'id')]));
    const ids = [];
    for (const s of stays) {
      ids.push(++id);
      put('tenants', { id, property_id: property.id, name: s.name, nid: String(2000000000 + id), phone: '01822222222', onboarded_on: s.from, left_on: s.left ?? null, created_at: time(s.from) });
      if (!s.left) continue;
      const start = s.from.endsWith('-01') ? s.from.slice(0, 7) : shiftMonth(s.from.slice(0, 7), 1);
      for (let m = start; m <= s.left.slice(0, 7); m = shiftMonth(m, 1)) {
        put('rent_charges', { property_id: property.id, tenant_id: id, period: m, amount: property.monthly_rent, created_at: time(firstOf(m)) });
      }
    }
    await this.importFile(file);
    return ids;
  }

  async dispose() {
    for (const other of this.others ?? []) await other.dispose();
    await this.ctx.dispose();
  }
}
