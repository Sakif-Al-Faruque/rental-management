// SQL store built on Sequelize. Works with any dialect listed in DIALECTS.
import { DataTypes, Sequelize, Op, fn, col } from 'sequelize';
import { defineModels } from './models.js';
import { HttpError, parsePeriod, todayInBangladesh } from '../validate.js';
import { checkPettyCash } from './pettyCash.js';
import { bigSample } from './bigSample.js';
import { importEntry, makeFile, resetEntry, TABLES, USER_COLUMNS, userMapper } from './backup.js';
import { logEntry, tenantEntry, tenantInfo, dueChanged, NO_DEED, TENANT_CHANGED } from './activity.js';
import { currentPeriod, duesOf, planCharges, planRate, rentIn, tenantOfMonth } from './dues.js';
import { collectionChanged, MOVED, paymentInfo, SENT, STEPS, stepValues, sumOf, undoValues } from './transfers.js';
import { CATEGORY_EXISTS, checkDecision, checkModify, checkPending } from './requests.js';
import { FILE_KINDS, makeCode, memoFileName, tenantFileName } from './naming.js';
import { sampleProperties, sampleTenants, samplePayments, sampleExpenses } from './sampleData.js';

const isLocal = (host) => ['localhost', '127.0.0.1', '::1'].includes(host);

export const DIALECTS = {
  mysql: {
    label: 'MySQL',
    port: 3306,
    user: 'root',
    missingDatabase: 'ER_BAD_DB_ERROR',
    adminDatabase: undefined, // MySQL can connect without choosing a database
    createOptions: { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' },
    // MySQL 8 logins over an unencrypted connection need the server's public key. Fetching it automatically
    // is only safe on this computer; over a network it could be intercepted, so remote servers need TLS.
    dialectOptions: (host) => (isLocal(host) ? { allowPublicKeyRetrieval: true } : {}),
  },
  postgres: {
    label: 'PostgreSQL',
    port: 5432,
    user: 'postgres',
    missingDatabase: '3D000',
    adminDatabase: 'postgres',
    createOptions: {},
    dialectOptions: () => ({}),
  },
};

const connect = ({ dialect, host, port, user, password, options }, database) =>
  new Sequelize(database, user, password, {
    dialect,
    host,
    port,
    logging: false,
    pool: { max: 10 },
    dialectOptions: DIALECTS[dialect].dialectOptions(host),
    ...options,
  });

async function createDatabase(config) {
  const { adminDatabase, createOptions } = DIALECTS[config.dialect];
  const admin = connect(config, adminDatabase);
  try {
    await admin.getQueryInterface().createDatabase(config.database, createOptions);
    console.log(`[db] Created database "${config.database}"`);
  } finally {
    await admin.close();
  }
}

// Databases from earlier versions lack these columns; sync() only creates missing tables
async function addMissingColumns(sequelize, { Property, Tenant, Payment, Expense, Category, PettyCash, Activity, User }) {
  const db = sequelize.getQueryInterface();
  const add = async ({ tableName }, column, type = DataTypes.INTEGER, options = {}) => {
    if (column in (await db.describeTable(tableName))) return false;
    await db.addColumn(tableName, column, { type, allowNull: true, ...options });
    console.log(`[db] Added column ${column} to ${tableName}`);
    return true;
  };
  for (const Model of [Property, Payment, Expense]) await add(Model, 'created_by');
  await add(Property, 'location', DataTypes.STRING(20));
  await add(User, 'location', DataTypes.STRING(20));
  await add(Property, 'code', DataTypes.STRING(20), { unique: true });
  await add(Tenant, 'passport', DataTypes.STRING(20));
  await add(Expense, 'status', DataTypes.STRING(10));
  await add(Expense, 'petty_cash', DataTypes.BOOLEAN);
  await add(Category, 'petty_cash', DataTypes.BOOLEAN, { allowNull: false, defaultValue: true });
  await add(Category, 'replaces', DataTypes.STRING(20));
  await add(PettyCash, 'used_before', DataTypes.DECIMAL(12, 2), { allowNull: false, defaultValue: 0 });
  await add(Payment, 'status', DataTypes.STRING(10), { allowNull: false, defaultValue: 'collected' });
  for (const step of ['sent', 'received']) {
    await add(Payment, `${step}_on`, DataTypes.DATEONLY);
    await add(Payment, `${step}_at`, DataTypes.DATE);
    await add(Payment, `${step}_method`, DataTypes.STRING(40));
    await add(Payment, `${step}_note`, DataTypes.STRING(255));
    await add(Payment, `${step}_by`);
  }
  await add(Tenant, 'company_name', DataTypes.STRING(120));
  await add(Tenant, 'company_type', DataTypes.STRING(60));
  if (await add(Activity, 'property_id')) {
    // Link payments that were already logged to their property
    const logged = await Activity.findAll({ attributes: ['record_id'], where: { record_type: 'payment' }, group: ['record_id'], raw: true });
    const payments = await Payment.findAll({ attributes: ['id', 'property_id'], where: { id: logged.map((e) => e.record_id) }, raw: true });
    for (const { id, property_id } of payments) {
      await Activity.update({ property_id }, { where: { record_type: 'payment', record_id: id } });
    }
  }
}

// Earlier versions kept the tenant's name and phone in the properties table. Those columns stay in the database,
// unused. A property that has any tenant row was already handled, so this is safe to run on every start.
async function moveOldTenants(sequelize, { Property, Tenant }) {
  const columns = await sequelize.getQueryInterface().describeTable(Property.tableName);
  if (!('tenant_name' in columns)) return;
  await sequelize.transaction(async (transaction) => {
    // The lock makes a second server starting at the same moment wait, so nobody is added twice
    const old = await Property.findAll({
      attributes: ['id', 'tenant_name', 'tenant_phone'],
      where: { tenant_name: { [Op.ne]: null } },
      order: ['id'],
      raw: true,
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const done = new Set((await Tenant.findAll({ attributes: ['property_id'], raw: true, transaction })).map((t) => t.property_id));
    const rows = old.filter((p) => !done.has(p.id)).map((p) => ({ property_id: p.id, name: p.tenant_name, phone: p.tenant_phone }));
    if (!rows.length) return;
    await Tenant.bulkCreate(rows, { transaction });
    console.log(`[db] Moved ${rows.length} tenants to the tenants table`);
  });
}

// An ID that no other property has
async function newCode(Property, values, added, transaction) {
  for (;;) {
    const code = makeCode(values, added);
    if (!(await Property.count({ where: { code }, transaction }))) return code;
  }
}

// Properties from before IDs existed get one, made from the day they were added. Without a location they
// get it as soon as a location is chosen (see updateProperty).
async function addMissingCodes({ Property }) {
  const rows = await Property.findAll({ where: { code: null, location: { [Op.ne]: null } } });
  for (const row of rows) await row.update({ code: await newCode(Property, row, row.created_at) });
  if (rows.length) console.log(`[db] Gave ${rows.length} properties an ID`);
}

async function seed(sequelize, { Property, Tenant, Payment, Expense, User }) {
  // Sample data is on by default in development and off by default when live
  const wanted = process.env.SEED_SAMPLE_DATA || (process.env.NODE_ENV === 'production' ? 'false' : 'true');
  // Only into a new database: one with accounts was used already, maybe emptied on purpose with a reset
  if (wanted === 'false' || (await Property.count()) > 0 || (await User.count()) > 0) return;

  // All or nothing, so a failure can't leave half of the sample data behind
  const n = await sequelize.transaction((transaction) => insertSample({ Property, Tenant, Payment, Expense }, transaction));
  console.log(`[db] Inserted sample data: ${n.properties} properties, ${n.payments} payments, ${n.expenses} expenses`);
}

// The standard sample data: properties with their IDs, tenants, rent payments and expenses
async function insertSample({ Property, Tenant, Payment, Expense }, transaction) {
  const payments = samplePayments();
  const expenses = sampleExpenses();
  const ids = [];
  for (const p of sampleProperties) ids.push((await Property.create({ ...p, code: await newCode(Property, p, new Date(), transaction) }, { transaction })).id);
  const link = ({ index, ...row }) => ({ ...row, property_id: index === null ? null : ids[index] });
  await Tenant.bulkCreate(sampleTenants().map(link), { transaction });
  await Payment.bulkCreate(payments.map(link), { transaction });
  await Expense.bulkCreate(expenses.map(link), { transaction });
  return { properties: ids.length, payments: payments.length, expenses: expenses.length };
}

// Drivers return DECIMAL values and sums as text; the API returns numbers
const plain = (row) => {
  if (!row) return null;
  const o = row.get ? row.get({ plain: true }) : { ...row };
  for (const key of ['monthly_rent', 'advance_rent', 'amount', 'total']) if (o[key] != null) o[key] = Number(o[key]);
  return o;
};

/** config: { dialect, host, port, user, password, database, options? } (options are passed to Sequelize) */
export async function createSqlStore(config) {
  let sequelize = connect(config, config.database);
  try {
    try {
      await sequelize.authenticate();
    } catch (err) {
      if (err.original?.code !== DIALECTS[config.dialect].missingDatabase) throw err;
      await sequelize.close();
      await createDatabase(config);
      sequelize = connect(config, config.database);
    }
    const models = defineModels(sequelize);
    await sequelize.sync(); // creates missing tables; never alters or drops existing ones
    await addMissingColumns(sequelize, models);
    await moveOldTenants(sequelize, models);
    await seed(sequelize, models);
    await addMissingCodes(models);
    return buildStore(sequelize, models);
  } catch (err) {
    await sequelize.close().catch(() => {});
    throw err;
  }
}

function buildStore(sequelize, { Property, Tenant, TenantFile, Payment, RentCharge, RentRate, Expense, ExpenseFile, Category, PettyCash, User, Session, Activity }) {
  const MODELS = { property: Property, tenant: Tenant, payment: Payment, expense: Expense };
  const total = [fn('SUM', col('amount')), 'total'];

  // Which rows this user may see or edit: the admin all of them, staff only their own.
  // Every query made for a user on properties, payments and expenses goes through this.
  const own = (actor) => (actor.role === 'admin' ? {} : { created_by: actor.id });

  const remove = async (Model, id) => (await Model.destroy({ where: { id } })) > 0;
  const log = (entries, transaction) =>
    Activity.bulkCreate(entries.map((e) => ({ ...e, changes: JSON.stringify(e.changes) })), { transaction });

  // Tenants, payments and expenses also carry the name, type and ID of their property
  const theProperty = { model: Property, as: 'property', attributes: ['name', 'type', 'code'] };
  const withProperty = { include: theProperty };
  // Who the given user ids are. The names of removed staff are still in the log. null: from before there were accounts.
  const userNames = async (userIds) => {
    const ids = [...new Set(userIds)].filter((id) => id !== null);
    if (!ids.length) return () => null;
    const query = { attributes: ['id', 'username'], where: { id: ids }, raw: true };
    const names = new Map((await User.findAll(query)).map((u) => [u.id, u.username]));
    const removed = ids.filter((id) => !names.has(id));
    if (removed.length) {
      const logged = await Activity.findAll({ attributes: ['user_id', 'username'], where: { user_id: removed }, group: ['user_id', 'username'], raw: true });
      for (const x of logged) names.set(x.user_id, x.username);
    }
    return (id) => names.get(id) ?? null;
  };
  // Tenants also carry the names of their files; the pictures themselves are only read by getTenantFile
  const theFiles = { model: TenantFile, as: 'files', attributes: ['kind', 'file_name'] };
  const theMemo = { model: ExpenseFile, as: 'memo', attributes: ['file_name'] };
  const INCLUDES = { tenant: [theProperty, theFiles], expense: [theProperty, theMemo], payment: [theProperty] };
  const related = (type) => ({ include: INCLUDES[type] });
  const flat = (row) => {
    const { property, files, memo, ...r } = plain(row);
    const nameOf = (kind) => files.find((f) => f.kind === kind)?.file_name ?? null;
    return {
      ...r,
      property_name: property?.name ?? null,
      property_type: property?.type ?? null,
      property_code: property?.code ?? null,
      ...(files && { nid_file: nameOf('nid'), passport_file: nameOf('passport'), deed_file: nameOf('deed') }),
      ...(memo !== undefined && { memo_file: memo?.file_name ?? null }),
    };
  };
  const read = async (type, id, transaction) =>
    type === 'property'
      ? plain(await Property.findByPk(id, { transaction }))
      : flat(await MODELS[type].findByPk(id, { ...related(type), transaction }));

  // Each change and its log entry are saved together or not at all.
  // also(row, transaction): more changes that belong to this one
  // first(id, transaction): the same, but before the row is read for the log
  const create = (type, values, actor, also, first) =>
    sequelize.transaction(async (transaction) => {
      const { id } = await MODELS[type].create({ ...values, created_by: actor.id }, { transaction });
      await first?.(id, transaction);
      const row = await read(type, id, transaction);
      await log([logEntry(actor, 'create', type, row, {}, row)], transaction);
      await also?.(row, transaction);
      return row;
    });
  const findForChange = (type, id, actor, transaction) =>
    MODELS[type].findOne({ where: { id, ...own(actor) }, transaction, lock: transaction.LOCK.UPDATE });
  // values: the new values, or a function that makes them from the row as it is now
  // replaced: fields to log even when their value stays the same
  // first(transaction): runs before anything else, its result goes to values as the third argument
  // extra: more { field: [old, new] } for the log entry; values() may still fill it in
  const update = (type, id, values, actor, also, replaced = [], first, extra = {}) =>
    sequelize.transaction(async (transaction) => {
      const locked = await first?.(transaction);
      const found = await findForChange(type, id, actor, transaction);
      if (!found) return null;
      const before = await read(type, id, transaction);
      await found.update(typeof values === 'function' ? await values(found, transaction, locked) : values, { transaction });
      const after = await read(type, id, transaction);
      const entry = logEntry(actor, 'update', type, after, before, after);
      for (const f of replaced) entry.changes[f] = [before[f], after[f]];
      Object.assign(entry.changes, extra);
      if (Object.keys(entry.changes).length) await log([entry], transaction);
      await also?.(after, transaction);
      return after;
    });
  // check(row): throws when the row must stay
  const destroy = (type, id, actor, check) =>
    sequelize.transaction(async (transaction) => {
      const found = await findForChange(type, id, actor, transaction);
      if (!found) return false;
      check?.(found);
      const deleted = [[type, await read(type, id, transaction)]];
      if (type === 'property') {
        // Its tenants, payments and expenses are deleted with it, so they are logged too
        for (const child of ['tenant', 'payment', 'expense']) {
          const rows = await MODELS[child].findAll({ ...related(child), where: { property_id: id }, order: ['id'], transaction });
          deleted.push(...rows.map((row) => [child, flat(row)]));
        }
      }
      await log(deleted.map(([t, row]) => logEntry(actor, 'delete', t, row, row, {})), transaction);
      await found.destroy({ transaction });
      return true;
    });

  // Stores a new cash memo in place of the old one
  const saveMemo = async (expense_id, data, transaction) => {
    if (!data) return;
    await ExpenseFile.destroy({ where: { expense_id }, transaction });
    await ExpenseFile.create({ expense_id, file_name: memoFileName(expense_id), data }, { transaction });
  };

  // ---- Tenants ----
  // The property row is locked by every change, so two people can't put two tenants in one property
  const currentTenant = (property_id, transaction) => Tenant.findOne({ where: { property_id, left_on: null }, transaction });
  // Stores new pictures, and renames the files when the tenant's name or number was corrected
  async function saveFiles(tenant, files, transaction) {
    const { code } = await Property.findByPk(tenant.property_id, { attributes: ['code'], transaction });
    const saved = await TenantFile.findAll({ attributes: ['id', 'kind', 'file_name'], where: { tenant_id: tenant.id }, transaction });
    for (const kind of FILE_KINDS) {
      const old = saved.find((f) => f.kind === kind);
      if (!files[kind] && !old) continue;
      const file_name = tenantFileName(tenant, kind, code);
      if (!file_name) continue; // without a number, a file keeps the name it had
      const values = { file_name, ...(files[kind] && { data: files[kind] }) };
      if (old) await old.update(values, { transaction });
      else await TenantFile.create({ ...values, kind, tenant_id: tenant.id }, { transaction });
    }
  }
  async function changeTenant(found, { files = {}, ...values }, actor, transaction) {
    const before = await read('tenant', found.id, transaction);
    await found.update(values, { transaction });
    if (found.left_on) {
      // The rental agreement is only kept while the tenant lives there
      if (files.deed) throw new HttpError(400, NO_DEED);
      if (values.left_on) await TenantFile.destroy({ where: { tenant_id: found.id, kind: 'deed' }, transaction });
    }
    await saveFiles(found, files, transaction);
    const after = await read('tenant', found.id, transaction);
    const entry = tenantEntry(actor, before, after, files);
    if (Object.keys(entry.changes).length) await log([entry], transaction);
    return after;
  }
  const archive = (found, actor, transaction) => changeTenant(found, { left_on: todayInBangladesh() }, actor, transaction);

  // tenant: undefined = leave as it is, null = vacant, otherwise the tenant to edit (with id) or add (without)
  const setTenant = (tenant, actor) => async (property, transaction) => {
    if (tenant === undefined) return;
    const current = await currentTenant(property.id, transaction);
    if (tenant === null) {
      if (current) await archive(current, actor, transaction);
      return;
    }
    const { id, ...values } = tenant;
    if (id !== (current?.id ?? null)) throw new HttpError(409, TENANT_CHANGED);
    if (current) {
      await changeTenant(current, values, actor, transaction);
    } else {
      const { files = {}, ...details } = values;
      const added = await Tenant.create({ ...details, property_id: property.id }, { transaction });
      await saveFiles(added, files, transaction);
      const row = await read('tenant', added.id, transaction);
      await log([logEntry(actor, 'create', 'tenant', row, {}, row)], transaction);
    }
  };

  // ---- Rent owed ----
  // Charges the months that are missing. Returns a function that gives what dues.js needs about a property.
  // All payments count here, also those another user entered: the tenant owes what is really left.
  async function chargeRents(properties, tenants, transaction) {
    const where = { property_id: properties.map((p) => p.id) };
    const [charges, sums, rates] = await Promise.all([
      RentCharge.findAll({ where, transaction }),
      Payment.findAll({ attributes: ['property_id', 'period', total], where, group: ['property_id', 'period'], raw: true, transaction }),
      RentRate.findAll({ where, raw: true, transaction }),
    ]);
    const load = (rows) => Map.groupBy(rows.map(plain), (r) => r.property_id);
    const chargesOf = load(charges);
    const sumsOf = load(sums);
    const ratesOf = load(rates);
    const tenantOf = new Map(tenants.filter((t) => !t.left_on).map((t) => [t.property_id, t]));
    const about = (p) => ({
      rent: (period) => rentIn(p, ratesOf.get(p.id) ?? [], period),
      tenant: tenantOf.get(p.id) ?? null,
      charges: chargesOf.get(p.id) ?? [],
      paid: new Map((sumsOf.get(p.id) ?? []).map((r) => [r.period, r.total])),
    });
    const added = [];
    for (const p of properties) {
      const now = about(p);
      const { add, take, drop } = planCharges(now);
      const tenant_id = now.tenant?.id;
      added.push(...add.map((c) => ({ ...c, property_id: p.id, tenant_id })));
      if (take.length) await RentCharge.update({ tenant_id }, { where: { id: take.map((c) => c.id) }, transaction });
      if (drop.length) await RentCharge.destroy({ where: { id: drop.map((c) => c.id) }, transaction });
      for (const c of take) c.tenant_id = tenant_id;
      if (add.length || drop.length) {
        chargesOf.set(p.id, [...now.charges.filter((c) => !drop.includes(c)), ...added.filter((c) => c.property_id === p.id)]);
      }
    }
    // Someone else may be doing the same at this moment: each month is only charged once
    if (added.length) await RentCharge.bulkCreate(added, { ignoreDuplicates: true, transaction });
    // The rent seen from a month: that of the tenant who lived there then (tenants: all of them, also past ones)
    about.rentIn = (p, month) => rentIn(p, ratesOf.get(p.id) ?? [], month);
    about.inMonth = (p, month) => {
      const now = about(p);
      return { ...now, tenant: tenantOfMonth(tenants.filter((t) => t.property_id === p.id), now.charges, month) };
    };
    return about;
  }
  // Sets the rent `amount` from month `from` (see planRate in dues.js) and returns the property's rent of this month.
  // extra gets the change for the log.
  async function saveRate(property, from, amount, extra, transaction) {
    const where = { property_id: property.id };
    const [rates, charges] = await Promise.all([RentRate.findAll({ where, raw: true, transaction }), RentCharge.findAll({ where, raw: true, transaction })]);
    const plan = planRate(property, rates, charges, from, amount);
    if (!plan) return Number(property.monthly_rent);
    await RentRate.bulkCreate(plan.set.map((r) => ({ ...r, property_id: property.id })), { updateOnDuplicate: ['amount'], transaction });
    if (plan.reprice.length) await RentCharge.update({ amount }, { where: { id: plan.reprice.map((c) => c.id) }, transaction });
    extra.rent_from = plan.change;
    return plan.current;
  }

  // Two properties getting the same ID at the same moment: the database refuses the second, which then gets another
  const codeRetry = (save) =>
    save().catch((err) => {
      if (err.name === 'SequelizeUniqueConstraintError') return save();
      throw err;
    });

  // Locks the petty cash rows, so two expenses paid at the same moment can't both take the last of it.
  // It must come first in the transaction: MySQL reads what was saved before the first plain read, and taking
  // this lock after the expense's own row could deadlock with the other one.
  const lockPettyCash = async (transaction) =>
    (await PettyCash.findAll({ order: [['period', 'ASC']], transaction, lock: transaction.LOCK.UPDATE })).map(pettyRow);
  function pettyRow({ period, amount, used_before }) {
    return { period, amount: Number(amount), used_before: Number(used_before) };
  }
  // Throws unless the petty cash of the month has the amount left; expense id is not counted as used
  async function checkCash(rows, id, spentOn, amount, transaction) {
    const period = String(spentOn).slice(0, 7), { from, to } = parsePeriod(period);
    const used = await Expense.sum('amount', {
      where: { id: { [Op.ne]: id }, petty_cash: true, status: { [Op.or]: [null, 'confirmed'] }, spent_on: { [Op.gte]: from, [Op.lt]: to } },
      transaction,
    });
    checkPettyCash(rows, period, Number(used || 0), Number(amount));
  }

  return {
    // actor: the logged-in user { id, username, role }
    async listProperties(month, actor) {
      const [properties, paid] = await Promise.all([
        Property.findAll({ where: own(actor), order: ['type', 'name'] }),
        Payment.findAll({
          where: { period: month, ...own(actor) },
          order: ['id'],
          raw: true,
        }),
      ]);
      const nameOf = await userNames(paid.flatMap((r) => [r.created_by, r.sent_by, r.received_by]));
      const tenants = (await Tenant.findAll({ ...related('tenant'), where: { property_id: properties.map((p) => p.id) } })).map(flat);
      const about = await chargeRents(properties.map(plain), tenants);
      const paidBy = Map.groupBy(paid, (r) => r.property_id);
      return properties.map((p) => {
        const rent = about.inMonth(plain(p), month);
        return {
          ...plain(p),
          monthly_rent: about.rentIn(plain(p), month), // the rent of the month on screen
          current_rent: Number(p.monthly_rent),
          ...tenantInfo(tenants.filter((t) => t.property_id === p.id), rent.tenant),
          ...paymentInfo(paidBy.get(p.id) ?? [], nameOf),
          ...duesOf({ ...rent, month }),
        };
      });
    },
    getProperty: async (id, actor) => plain(await Property.findOne({ where: { id, ...own(actor) } })),
    createProperty: ({ tenant, rent_from: _, ...p }, actor) =>
      codeRetry(async () => create('property', { ...p, code: await newCode(Property, p, new Date()) }, actor, setTenant(tenant, actor))),
    // monthly_rent is the rent from the month rent_from on (this month if not given); see planRate in dues.js
    updateProperty: (id, { tenant, rent_from, monthly_rent, ...p }, actor) => {
      const extra = {};
      const values = async (row, transaction) => {
        const current = await currentTenant(id, transaction);
        await chargeRents([plain(row)], current ? [plain(current)] : [], transaction); // at the old rents
        const rent = await saveRate(plain(row), rent_from ?? currentPeriod(), monthly_rent, extra, transaction);
        const changed = { ...p, monthly_rent: rent };
        return row.code || !p.location ? changed : { ...changed, code: await newCode(Property, p, row.created_at, transaction) };
      };
      const also = (row, transaction) => setTenant(tenant, actor)(row, transaction);
      return codeRetry(() => update('property', id, values, actor, also, [], undefined, extra));
    },
    deleteProperty: (id, actor) => destroy('property', id, actor),

    // Current and past tenants of the properties this user may see, newest first
    async listTenants(actor) {
      const rows = await Tenant.findAll({
        include: [{ ...theProperty, attributes: [...theProperty.attributes, 'location'], where: own(actor), required: true }, theFiles],
        order: [['id', 'DESC']],
      });
      return rows.map((row) => ({ ...flat(row), property_location: row.property.location }));
    },
    // kind: nid | passport. Returns { tenant, file_name, data }, or null when there is none this user may see.
    async getTenantFile(id, kind, actor) {
      const file = await TenantFile.findOne({
        where: { tenant_id: id, kind },
        include: { model: Tenant, as: 'tenant', required: true, include: { ...theProperty, where: own(actor), required: true } },
      });
      return file && { tenant: await read('tenant', id), file_name: file.file_name, data: file.data };
    },
    // Corrects the details of a current or past tenant
    async updateTenant(id, values, actor) {
      const propertyId = (await Tenant.findByPk(id))?.property_id;
      if (!propertyId) return null;
      return sequelize.transaction(async (transaction) => {
        if (!(await findForChange('property', propertyId, actor, transaction))) return null;
        const found = await Tenant.findByPk(id, { transaction });
        return found && changeTenant(found, values, actor, transaction);
      });
    },
    // The current tenant left. Returns null when the property doesn't exist.
    archiveTenant: (propertyId, tenantId, actor) =>
      sequelize.transaction(async (transaction) => {
        if (!(await findForChange('property', propertyId, actor, transaction))) return null;
        const current = await currentTenant(propertyId, transaction);
        if (current?.id !== tenantId) throw new HttpError(409, TENANT_CHANGED);
        return archive(current, actor, transaction);
      }),

    async listPayments(propertyId, actor) {
      const rows = await Payment.findAll({
        ...withProperty,
        where: { property_id: propertyId, ...own(actor) },
        order: [['period', 'DESC'], ['paid_on', 'DESC'], ['id', 'DESC']],
      });
      const nameOf = await userNames(rows.flatMap((r) => [r.created_by, r.sent_by, r.received_by]));
      return rows.map((r) => ({ ...flat(r), collected_by: nameOf(r.created_by), sent_by: nameOf(r.sent_by), received_by: nameOf(r.received_by) }));
    },
    createPayment: (p, actor) => create('payment', p, actor),
    // Payments of the whole due rent. The properties are locked and the amounts compared with what is due now, so
    // two people collecting at the same moment can't record it twice.
    createPayments: (payments, actor) =>
      sequelize.transaction(async (transaction) => {
        const ids = payments.map((p) => p.property_id);
        const found = await Property.findAll({ where: { id: ids, ...own(actor) }, order: ['id'], lock: transaction.LOCK.UPDATE, transaction });
        if (found.length < ids.length) throw new HttpError(404, 'Property not found');
        const properties = new Map(found.map((p) => [p.id, plain(p)]));
        const tenants = await Tenant.findAll({ where: { property_id: ids }, transaction }); // past ones too: a past month is theirs
        const about = await chargeRents([...properties.values()], tenants.map(plain), transaction);
        const saved = [];
        for (const p of payments) {
          const property = properties.get(p.property_id);
          const { due_amount } = duesOf({ ...about.inMonth(property, p.period), month: p.period });
          if (due_amount !== p.amount) throw new HttpError(409, dueChanged(property.name));
          saved.push((await Payment.create({ ...p, created_by: actor.id }, { transaction })).id);
        }
        const rows = (await Payment.findAll({ ...withProperty, where: { id: saved }, order: ['id'], transaction })).map(flat);
        await log(rows.map((row) => logEntry(actor, 'create', 'payment', row, {}, row)), transaction);
        return { count: rows.length, payments: rows }; // the page makes an invoice of each
      }),
    // Sends or receives the payments of one month. Compared with the amounts on the user's screen, like above.
    movePayments: (step, { period, items, values }, actor) =>
      sequelize.transaction(async (transaction) => {
        const ids = items.map((x) => x.property_id);
        const properties = await Property.findAll({ where: { id: ids, ...own(actor) }, order: ['id'], lock: transaction.LOCK.UPDATE, transaction });
        if (properties.length < ids.length) throw new HttpError(404, 'Property not found');
        const where = { property_id: ids, period, status: STEPS[step].from, ...own(actor) };
        const found = await Payment.findAll({ where, order: ['id'], lock: transaction.LOCK.UPDATE, transaction });
        for (const { property_id, amount } of items) {
          if (sumOf(found.filter((p) => p.property_id === property_id)) === amount) continue;
          throw new HttpError(409, collectionChanged(properties.find((p) => p.id === property_id).name));
        }
        const rows = async () => (await Payment.findAll({ ...withProperty, where: { id: found.map((p) => p.id) }, order: ['id'], transaction })).map(flat);
        const before = await rows();
        await Payment.update(stepValues(STEPS[step], values, actor), { where: { id: found.map((p) => p.id) }, transaction });
        const after = await rows();
        await log(after.map((row, i) => logEntry(actor, 'update', 'payment', row, before[i], row)), transaction);
        return { count: after.length };
      }),
    updatePayment: (id, p, actor) =>
      update('payment', id, (found) => {
        if (found.status !== 'collected') throw new HttpError(409, SENT);
        return p;
      }, actor),
    receivePayment: (id, { amount, values }, actor) =>
      update('payment', id, (found) => {
        if (found.status !== STEPS.receive.from || Number(found.amount) !== amount) throw new HttpError(409, MOVED);
        return stepValues(STEPS.receive, values, actor);
      }, actor),
    cancelStep: (id, status, actor) =>
      update('payment', id, (found) => {
        if (found.status !== status) throw new HttpError(409, MOVED);
        return undoValues(status);
      }, actor),
    deletePayment: (id, actor) =>
      destroy('payment', id, actor, (found) => {
        if (found.status !== 'collected') throw new HttpError(409, SENT);
      }),

    // Expenses in the date range [from, to), newest first
    async listExpenses({ from, to }, actor) {
      const rows = await Expense.findAll({
        ...related('expense'),
        where: { spent_on: { [Op.gte]: from, [Op.lt]: to }, ...own(actor) },
        order: [['spent_on', 'DESC'], ['id', 'DESC']],
      });
      return rows.map(flat);
    },
    createExpense: ({ memo, ...e }, actor) => create('expense', e, actor, undefined, (id, transaction) => saveMemo(id, memo, transaction)),
    updateExpense: (id, { memo, ...e }, actor) =>
      update('expense', id, async (found, transaction, pettyCash) => {
        checkModify(found, actor);
        // Still paid from the petty cash: the new amount or month must fit in it too
        if (found.petty_cash && e.petty_cash !== null && found.status === 'confirmed') await checkCash(pettyCash, id, e.spent_on, e.amount, transaction);
        await saveMemo(id, memo, transaction);
        return e;
      }, actor, undefined, memo ? ['memo_file'] : [], actor.role === 'admin' ? lockPettyCash : undefined),
    decideExpense: (id, { amount, values, noPettyCash }, actor) =>
      update('expense', id, async (found, transaction, pettyCash) => {
        checkDecision(found, amount, noPettyCash);
        if (values.petty_cash) await checkCash(pettyCash, id, found.spent_on, found.amount, transaction);
        return values;
      }, actor, undefined, [], values.petty_cash ? lockPettyCash : undefined),
    confirmExpenses: (items, actor) =>
      sequelize.transaction(async (transaction) => {
        const where = { id: items.map((x) => x.id), ...own(actor) };
        const found = new Map((await Expense.findAll({ where, order: [['id', 'ASC']], transaction, lock: transaction.LOCK.UPDATE })).map((e) => [e.id, e]));
        for (const { id, amount } of items) {
          if (!found.has(id)) throw new HttpError(404, 'Expense not found');
          checkPending(found.get(id), amount);
        }
        const rows = (await Expense.findAll({ ...related('expense'), where, order: [['id', 'ASC']], transaction })).map(flat);
        await Expense.update({ status: 'confirmed' }, { where, transaction });
        await log(rows.map((row) => logEntry(actor, 'update', 'expense', row, row, { ...row, status: 'confirmed' })), transaction);
      }),
    listPettyCash: async () => (await PettyCash.findAll({ order: [['period', 'ASC']] })).map(pettyRow),
    setPettyCash: (period, amount, actor, used_before = 0) => PettyCash.upsert({ period, amount, used_before, created_by: actor.id }),
    listCategories: async () => (await Category.findAll({ order: [['name', 'ASC']] })).map(({ name, petty_cash, replaces }) => ({ name, petty_cash, replaces: replaces ?? null })),
    async createCategory({ name, petty_cash }, actor) {
      const same = (await Category.findAll()).some((c) => c.name.toLowerCase() === name.toLowerCase());
      if (same) throw new HttpError(409, CATEGORY_EXISTS);
      try {
        await Category.create({ name, petty_cash, created_by: actor.id });
      } catch (err) {
        if (err.name === 'SequelizeUniqueConstraintError') throw new HttpError(409, CATEGORY_EXISTS);
        throw err;
      }
    },
    // Returns false when there is no such added category. builtIn: the built-in category oldName is the key of;
    // it becomes an added category, which takes its place.
    updateCategory: (oldName, { name, petty_cash }, actor, builtIn) =>
      sequelize.transaction(async (transaction) => {
        const all = await Category.findAll({ transaction, lock: transaction.LOCK.UPDATE });
        if (builtIn) {
          if (all.some((c) => c.replaces === oldName)) return false;
          if (all.some((c) => c.name.toLowerCase() === name.toLowerCase())) throw new HttpError(409, CATEGORY_EXISTS);
          await Category.create({ name, petty_cash, replaces: oldName, created_by: actor.id }, { transaction });
          await Expense.update({ category: name }, { where: { category: oldName }, transaction });
          return true;
        }
        const found = all.find((c) => c.name === oldName);
        if (!found) return false;
        if (all.some((c) => c !== found && c.name.toLowerCase() === name.toLowerCase())) throw new HttpError(409, CATEGORY_EXISTS);
        await found.update({ name, petty_cash, created_by: actor.id }, { transaction });
        if (name !== oldName) await Expense.update({ category: name }, { where: { category: oldName }, transaction });
        return true;
      }),
    async getMemo(id, actor) {
      const file = await ExpenseFile.findOne({ where: { expense_id: id }, include: { model: Expense, as: 'expense', where: own(actor), required: true } });
      return file && { expense: await read('expense', id), file_name: file.file_name, data: file.data };
    },
    deleteExpense: (id, actor) => destroy('expense', id, actor),

    // Rent collected per property for rent periods in [periodFrom, periodTo]
    async rentCollected({ periodFrom, periodTo }, actor) {
      const rows = await Payment.findAll({
        attributes: ['property_id', total],
        where: { period: { [Op.between]: [periodFrom, periodTo] }, ...own(actor) },
        group: ['property_id'],
        raw: true,
      });
      return rows.map(plain);
    },

    // All-time totals per month: rent income by property type, expenses by category.
    // What was paid from the petty cash has the category petty_cash instead of its own.
    // Dates are rolled up to months here because each database has its own date functions.
    async monthlyReport(actor) {
      const [properties, rent, spent] = await Promise.all([
        Property.findAll({ attributes: ['id', 'type'], raw: true }),
        // Only rent that the admin has received
        Payment.findAll({ where: { ...own(actor), status: 'received' }, attributes: ['period', 'property_id', total], group: ['period', 'property_id'], raw: true }),
        // Only what is spent: see isSpent in requests.js
        Expense.findAll({ where: { ...own(actor), status: { [Op.or]: [null, 'confirmed'] } }, attributes: ['spent_on', 'category', 'petty_cash', total], group: ['spent_on', 'category', 'petty_cash'], raw: true }),
      ]);
      const typeOf = new Map(properties.map((p) => [p.id, p.type]));
      return {
        income: rent
          .filter((r) => typeOf.has(r.property_id))
          .map((r) => ({ period: r.period, type: typeOf.get(r.property_id), total: Number(r.total) })),
        expenses: spent.map((r) => ({ period: r.spent_on.slice(0, 7), category: r.petty_cash ? 'petty_cash' : r.category, total: Number(r.total) })),
      };
    },

    // ---- Activity log ----
    addActivity: (entries) => log(entries),
    // The log of one property also lists its tenants and the rent paid for it
    async listActivity({ before, limit, record_type, record_id, ...filters }) {
      const where = Object.fromEntries(Object.entries({ record_type, record_id, ...filters }).filter(([, v]) => v));
      if (record_type === 'property' && record_id) {
        delete where.record_type;
        delete where.record_id;
        where[Op.or] = [
          { record_type, record_id },
          { record_type: ['payment', 'tenant'], property_id: record_id, action: ['create', 'update', 'delete'] },
        ];
      }
      if (before) where.id = { [Op.lt]: before };
      const rows = await Activity.findAll({ where, order: [['id', 'DESC']], limit });
      return rows.map(plain).map((row) => ({ ...row, changes: JSON.parse(row.changes) }));
    },
    listActivityUsers: () =>
      Activity.findAll({ attributes: ['user_id', 'username'], group: ['user_id', 'username'], order: ['username', 'user_id'], raw: true }),

    // ---- Users ----
    // ---- Data file (see backup.js) ----
    async exportData(actor) {
      const all = (Model, order = [['id', 'ASC']]) => Model.findAll({ order, raw: true });
      const [users, properties, tenants, payments, rent_charges, rent_rates, expenses, expense_categories, petty_cash, activity_log] = await Promise.all([
        User.findAll({ where: { role: 'staff' }, order: [['id', 'ASC']], raw: true }),
        all(Property), all(Tenant), all(Payment), all(RentCharge), all(RentRate), all(Expense),
        all(Category, [['name', 'ASC']]), all(PettyCash, [['period', 'ASC']]), all(Activity),
      ]);
      return makeFile(actor, { users, properties, tenants, payments, rent_charges, rent_rates, expenses, expense_categories, petty_cash, activity_log });
    },
    // Replaces everything with the file, except the admin's own account. One transaction: all or nothing.
    importData: ({ admin: fileAdmin, tables: T, exportedAt }, actor) =>
      sequelize.transaction(async (transaction) => {
        const t = { transaction };
        const me = await User.findByPk(actor.id, t);
        if (T.users.some((u) => u.username.toLowerCase() === me.username.toLowerCase() || u.email.toLowerCase() === me.email.toLowerCase())) {
          throw new HttpError(409, 'A staff account in the file has the same username or email as you, the admin, so nothing was imported.');
        }
        // Pictures and PDFs are not in the file: those of tenants and expenses that are the same in it are kept
        const [oldTenants, oldExpenses] = await Promise.all([
          Tenant.findAll({ attributes: ['id', 'property_id', 'name'], raw: true, ...t }),
          Expense.findAll({ attributes: ['id', 'description', 'amount'], raw: true, ...t }),
        ]);
        const fileTenants = new Map(T.tenants.map((r) => [r.id, r])), fileExpenses = new Map(T.expenses.map((r) => [r.id, r]));
        const keepTenants = oldTenants.filter((o) => fileTenants.get(o.id)?.name === o.name && fileTenants.get(o.id).property_id === o.property_id).map((o) => o.id);
        const keepExpenses = oldExpenses.filter((o) => fileExpenses.get(o.id)?.description === o.description && fileExpenses.get(o.id).amount === Number(o.amount)).map((o) => o.id);
        const notIn = (ids) => ({ [Op.notIn]: ids.length ? ids : [0] });
        await TenantFile.destroy({ where: { tenant_id: notIn(keepTenants) }, ...t });
        await ExpenseFile.destroy({ where: { expense_id: notIn(keepExpenses) }, ...t });
        for (const Model of [Activity, PettyCash, Category, RentCharge, RentRate, Payment]) await Model.destroy({ where: {}, ...t });
        await Expense.destroy({ where: { id: notIn([...fileExpenses.keys()]) }, ...t });
        await Tenant.destroy({ where: { id: notIn([...fileTenants.keys()]) }, ...t });
        await Property.destroy({ where: { id: notIn(T.properties.map((r) => r.id)) }, ...t });
        await Property.update({ code: null }, { where: {}, ...t }); // the codes may move between the rows that stay

        // Staff get new ids; the file's admin is the current admin
        await User.destroy({ where: { role: 'staff' }, ...t }); // their sessions go with them
        const ids = new Map();
        for (const { id, ...u } of T.users) ids.set(id, (await User.create({ ...u, role: 'staff', admin_slot: null }, t)).id);
        const userOf = userMapper(fileAdmin.id, actor.id, ids);
        const rows = (name) => T[name].map((r) => {
          const o = { ...r };
          for (const c of USER_COLUMNS[name]) o[c] = userOf(o[c]);
          if (name === 'properties') o.address ??= ''; // the file keeps an empty address as null; the table needs text
          return o;
        });
        const insert = async (Model, name, upsert) => {
          const list = rows(name);
          for (let i = 0; i < list.length; i += 500) {
            await Model.bulkCreate(list.slice(i, i + 500), { ...t, ...(upsert && { updateOnDuplicate: Object.keys(TABLES[name]).filter((c) => c !== 'id') }) });
          }
        };
        await insert(Property, 'properties', true);
        await insert(Tenant, 'tenants', true);
        await insert(Expense, 'expenses', true);
        await insert(Payment, 'payments');
        await insert(RentCharge, 'rent_charges');
        await insert(RentRate, 'rent_rates');
        await insert(Category, 'expense_categories');
        await insert(PettyCash, 'petty_cash');
        await insert(Activity, 'activity_log');
        // PostgreSQL counts ids itself: the next new row must come after the imported ones
        if (sequelize.getDialect() === 'postgres') {
          for (const table of ['properties', 'tenants', 'payments', 'rent_charges', 'expenses', 'activity_log', 'users']) {
            await sequelize.query(`SELECT setval(pg_get_serial_sequence('"${table}"', 'id'), GREATEST(COALESCE(MAX(id), 0), 1), MAX(id) IS NOT NULL) FROM "${table}"`, t);
          }
        }
        await log([importEntry(actor, exportedAt, T)], transaction);
      }),

    // Deletes all data except the admin's own account. The log keeps only the reset.
    // sample: then fills the app with the standard sample data instead.
    resetData: (actor, sample = false) =>
      sequelize.transaction(async (transaction) => {
        const all = { where: {}, transaction };
        for (const Model of [TenantFile, ExpenseFile, Activity, PettyCash, Category, RentCharge, RentRate, Payment, Expense, Tenant, Property]) await Model.destroy(all);
        await User.destroy({ where: { role: 'staff' }, transaction }); // their sessions go with them
        if (sample) {
          // 100 properties with 3 months of rent and expenses (see bigSample.js)
          const data = bigSample(actor.id);
          const ids = [];
          for (const p of data.properties) ids.push((await Property.create({ ...p, code: await newCode(Property, p, new Date(), transaction), created_by: actor.id }, { transaction })).id);
          const link = ({ index, ...row }) => ({ ...row, property_id: index === null ? null : ids[index], created_by: actor.id });
          await Tenant.bulkCreate(data.tenants.map(({ index, ...t }) => ({ ...t, property_id: ids[index] })), { transaction });
          const tenantOf = new Map((await Tenant.findAll({ where: { left_on: null }, transaction })).map((t) => [t.property_id, t.id]));
          await RentCharge.bulkCreate(data.charges.map(({ index, ...c }) => ({ ...c, property_id: ids[index], tenant_id: tenantOf.get(ids[index]) })), { transaction });
          await Payment.bulkCreate(data.payments.map(link), { transaction });
          await Expense.bulkCreate(data.expenses.map(link), { transaction });
        }
        await log([resetEntry(actor, sample)], transaction);
      }),

    hasAdmin: async () => (await User.count({ where: { role: 'admin' } })) > 0,
    findUserByLogin: async (login) => plain(await User.findOne({ where: { [login.includes('@') ? 'email' : 'username']: login } })),
    async createUser(values) {
      const { username, email, role } = values;
      const taken = await User.findOne({ where: { [Op.or]: [{ username }, { email }] } });
      if (taken) throw new HttpError(409, `This ${taken.username === username ? 'username' : 'email'} is already in use`);
      try {
        return plain(await User.create({ ...values, admin_slot: role === 'admin' ? 1 : null }));
      } catch (err) {
        // Two requests at the same moment: the database accepted only the first
        if (err.name === 'SequelizeUniqueConstraintError') throw new HttpError(409, 'This account already exists');
        throw err;
      }
    },
    // Changes the user's own details. A new password logs them out everywhere.
    updateAccount: (id, values) =>
      sequelize.transaction(async (transaction) => {
        const { username, email } = values;
        const taken = await User.findOne({ where: { id: { [Op.ne]: id }, [Op.or]: [{ username }, { email }] }, transaction });
        if (taken) throw new HttpError(409, `This ${taken.username === username ? 'username' : 'email'} is already in use`);
        const user = await User.findByPk(id, { transaction });
        await user.update(values, { transaction });
        if (values.password_hash) await Session.destroy({ where: { user_id: id }, transaction });
        return plain(user);
      }),
    listStaff: async () => (await User.findAll({ where: { role: 'staff' }, order: ['username'] })).map(plain),
    deleteStaff: async (id) => (await User.destroy({ where: { id, role: 'staff' } })) > 0,

    // Also logs the staff member out everywhere
    setStaffPassword: (id, password_hash) =>
      sequelize.transaction(async (transaction) => {
        const user = await User.findOne({ where: { id, role: 'staff' }, transaction });
        if (!user) return false;
        await user.update({ password_hash }, { transaction });
        await Session.destroy({ where: { user_id: id }, transaction });
        return true;
      }),

    createSession: (s) => Session.create(s),
    async getSessionUser(id, now) {
      const session = await Session.findOne({ where: { id, expires_at: { [Op.gt]: now } }, include: { model: User, as: 'user' } });
      return plain(session?.user);
    },
    deleteSession: (id) => remove(Session, id),
    deleteExpiredSessions: (now) => Session.destroy({ where: { expires_at: { [Op.lte]: now } } }),
  };
}
