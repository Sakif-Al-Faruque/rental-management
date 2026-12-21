// SQL store built on Sequelize. Works with any dialect listed in DIALECTS.
import { DataTypes, Sequelize, Op, fn, col } from 'sequelize';
import { defineModels } from './models.js';
import { HttpError, todayInBangladesh } from '../validate.js';
import { logEntry, tenantEntry, tenantInfo, dueChanged, NO_DEED, TENANT_CHANGED } from './activity.js';
import { currentPeriod, duesOf, planCharges } from './dues.js';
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
async function addMissingColumns(sequelize, { Property, Tenant, Payment, Expense, Category, Activity }) {
  const db = sequelize.getQueryInterface();
  const add = async ({ tableName }, column, type = DataTypes.INTEGER, options = {}) => {
    if (column in (await db.describeTable(tableName))) return false;
    await db.addColumn(tableName, column, { type, allowNull: true, ...options });
    console.log(`[db] Added column ${column} to ${tableName}`);
    return true;
  };
  for (const Model of [Property, Payment, Expense]) await add(Model, 'created_by');
  await add(Property, 'location', DataTypes.STRING(20));
  await add(Property, 'code', DataTypes.STRING(20), { unique: true });
  await add(Tenant, 'passport', DataTypes.STRING(20));
  await add(Expense, 'status', DataTypes.STRING(10));
  await add(Expense, 'petty_cash', DataTypes.BOOLEAN);
  await add(Category, 'petty_cash', DataTypes.BOOLEAN, { allowNull: false, defaultValue: true });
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

async function seed(sequelize, { Property, Tenant, Payment, Expense }) {
  // Sample data is on by default in development and off by default when live
  const wanted = process.env.SEED_SAMPLE_DATA || (process.env.NODE_ENV === 'production' ? 'false' : 'true');
  if (wanted === 'false' || (await Property.count()) > 0) return;

  const payments = samplePayments();
  const expenses = sampleExpenses();
  // All or nothing, so a failure can't leave half of the sample data behind
  await sequelize.transaction(async (transaction) => {
    const ids = [];
    for (const p of sampleProperties) ids.push((await Property.create(p, { transaction })).id);
    const link = ({ index, ...row }) => ({ ...row, property_id: index === null ? null : ids[index] });
    await Tenant.bulkCreate(sampleTenants().map(link), { transaction });
    await Payment.bulkCreate(payments.map(link), { transaction });
    await Expense.bulkCreate(expenses.map(link), { transaction });
  });
  console.log(`[db] Inserted sample data: ${sampleProperties.length} properties, ${payments.length} payments, ${expenses.length} expenses`);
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

function buildStore(sequelize, { Property, Tenant, TenantFile, Payment, RentCharge, Expense, ExpenseFile, Category, PettyCash, User, Session, Activity }) {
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
  const update = (type, id, values, actor, also, replaced = []) =>
    sequelize.transaction(async (transaction) => {
      const found = await findForChange(type, id, actor, transaction);
      if (!found) return null;
      const before = await read(type, id, transaction);
      await found.update(typeof values === 'function' ? await values(found, transaction) : values, { transaction });
      const after = await read(type, id, transaction);
      const entry = logEntry(actor, 'update', type, after, before, after);
      for (const f of replaced) entry.changes[f] = [before[f], after[f]];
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
    const [charges, sums] = await Promise.all([
      RentCharge.findAll({ where, transaction }),
      Payment.findAll({ attributes: ['property_id', 'period', total], where, group: ['property_id', 'period'], raw: true, transaction }),
    ]);
    const load = (rows) => Map.groupBy(rows.map(plain), (r) => r.property_id);
    const chargesOf = load(charges);
    const sumsOf = load(sums);
    const tenantOf = new Map(tenants.filter((t) => !t.left_on).map((t) => [t.property_id, t]));
    const about = (p) => ({
      rent: p.monthly_rent,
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
    return about;
  }
  // A new rent counts from the next 1st, and for this month too as long as nothing is paid for it
  async function rechargeThisMonth({ id, monthly_rent }, transaction) {
    const where = { property_id: id, period: currentPeriod() };
    if (!(await Payment.count({ where, transaction }))) await RentCharge.update({ amount: monthly_rent }, { where, transaction });
  }

  // Two properties getting the same ID at the same moment: the database refuses the second, which then gets another
  const codeRetry = (save) =>
    save().catch((err) => {
      if (err.name === 'SequelizeUniqueConstraintError') return save();
      throw err;
    });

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
      return properties.map((p) => ({
        ...plain(p),
        ...tenantInfo(tenants.filter((t) => t.property_id === p.id)),
        ...paymentInfo(paidBy.get(p.id) ?? [], nameOf),
        ...duesOf({ ...about(p), month }),
      }));
    },
    getProperty: async (id, actor) => plain(await Property.findOne({ where: { id, ...own(actor) } })),
    createProperty: ({ tenant, ...p }, actor) =>
      codeRetry(async () => create('property', { ...p, code: await newCode(Property, p, new Date()) }, actor, setTenant(tenant, actor))),
    updateProperty: (id, { tenant, ...p }, actor) => {
      const values = async (row, transaction) => {
        const current = await currentTenant(id, transaction);
        await chargeRents([plain(row)], current ? [plain(current)] : [], transaction); // at the old rent
        return row.code || !p.location ? p : { ...p, code: await newCode(Property, p, row.created_at, transaction) };
      };
      const also = async (row, transaction) => {
        await rechargeThisMonth(row, transaction);
        await setTenant(tenant, actor)(row, transaction);
      };
      return codeRetry(() => update('property', id, values, actor, also));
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
        const tenants = await Tenant.findAll({ where: { property_id: ids, left_on: null }, transaction });
        const about = await chargeRents([...properties.values()], tenants.map(plain), transaction);
        const saved = [];
        for (const p of payments) {
          const property = properties.get(p.property_id);
          const { due_amount } = duesOf({ ...about(property), month: p.period });
          if (due_amount !== p.amount) throw new HttpError(409, dueChanged(property.name));
          saved.push((await Payment.create({ ...p, created_by: actor.id }, { transaction })).id);
        }
        const rows = (await Payment.findAll({ ...withProperty, where: { id: saved }, order: ['id'], transaction })).map(flat);
        await log(rows.map((row) => logEntry(actor, 'create', 'payment', row, {}, row)), transaction);
        return { count: rows.length };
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
      update('expense', id, async (found, transaction) => {
        checkModify(found, actor);
        await saveMemo(id, memo, transaction);
        return e;
      }, actor, undefined, memo ? ['memo_file'] : []),
    decideExpense: (id, { amount, values, noPettyCash }, actor) =>
      update('expense', id, (found) => {
        checkDecision(found, amount, noPettyCash);
        return values;
      }, actor),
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
    listPettyCash: async () => (await PettyCash.findAll({ order: [['period', 'ASC']] })).map(({ period, amount }) => ({ period, amount: Number(amount) })),
    setPettyCash: (period, amount, actor) => PettyCash.upsert({ period, amount, created_by: actor.id }),
    listCategories: async () => (await Category.findAll({ order: [['name', 'ASC']] })).map(({ name, petty_cash }) => ({ name, petty_cash })),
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
