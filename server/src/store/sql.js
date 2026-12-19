// SQL store built on Sequelize. Works with any dialect listed in DIALECTS.
import { DataTypes, Sequelize, Op, fn, col } from 'sequelize';
import { defineModels } from './models.js';
import { HttpError } from '../validate.js';
import { logEntry } from './activity.js';
import { sampleProperties, samplePayments, sampleExpenses } from './sampleData.js';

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
async function addMissingColumns(sequelize, { Property, Payment, Expense, Activity }) {
  const db = sequelize.getQueryInterface();
  const add = async ({ tableName }, column) => {
    if (column in (await db.describeTable(tableName))) return false;
    await db.addColumn(tableName, column, { type: DataTypes.INTEGER, allowNull: true });
    console.log(`[db] Added column ${column} to ${tableName}`);
    return true;
  };
  for (const Model of [Property, Payment, Expense]) await add(Model, 'created_by');
  if (await add(Activity, 'property_id')) {
    // Link payments that were already logged to their property
    const logged = await Activity.findAll({ attributes: ['record_id'], where: { record_type: 'payment' }, group: ['record_id'], raw: true });
    const payments = await Payment.findAll({ attributes: ['id', 'property_id'], where: { id: logged.map((e) => e.record_id) }, raw: true });
    for (const { id, property_id } of payments) {
      await Activity.update({ property_id }, { where: { record_type: 'payment', record_id: id } });
    }
  }
}

async function seed(sequelize, { Property, Payment, Expense }) {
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
    await Payment.bulkCreate(payments.map(link), { transaction });
    await Expense.bulkCreate(expenses.map(link), { transaction });
  });
  console.log(`[db] Inserted sample data: ${sampleProperties.length} properties, ${payments.length} payments, ${expenses.length} expenses`);
}

// Drivers return DECIMAL values and sums as text; the API returns numbers
const plain = (row) => {
  if (!row) return null;
  const o = row.get ? row.get({ plain: true }) : { ...row };
  for (const key of ['monthly_rent', 'amount', 'total']) if (key in o) o[key] = Number(o[key]);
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
    await seed(sequelize, models);
    return buildStore(sequelize, models);
  } catch (err) {
    await sequelize.close().catch(() => {});
    throw err;
  }
}

function buildStore(sequelize, { Property, Payment, Expense, User, Session, Activity }) {
  const MODELS = { property: Property, payment: Payment, expense: Expense };
  const total = [fn('SUM', col('amount')), 'total'];

  // Which rows this user may see or edit: the admin all of them, staff only their own.
  // Every query made for a user on properties, payments and expenses goes through this.
  const own = (actor) => (actor.role === 'admin' ? {} : { created_by: actor.id });

  const remove = async (Model, id) => (await Model.destroy({ where: { id } })) > 0;
  const log = (entries, transaction) =>
    Activity.bulkCreate(entries.map((e) => ({ ...e, changes: JSON.stringify(e.changes) })), { transaction });

  // Payments and expenses also carry the name and type of their property
  const withProperty = { include: { model: Property, as: 'property', attributes: ['name', 'type'] } };
  const flat = (row) => {
    const { property, ...r } = plain(row);
    return { ...r, property_name: property?.name ?? null, property_type: property?.type ?? null };
  };
  const read = async (type, id, transaction) =>
    type === 'property'
      ? plain(await Property.findByPk(id, { transaction }))
      : flat(await MODELS[type].findByPk(id, { ...withProperty, transaction }));

  // Each change and its log entry are saved together or not at all
  const create = (type, values, actor) =>
    sequelize.transaction(async (transaction) => {
      const { id } = await MODELS[type].create({ ...values, created_by: actor.id }, { transaction });
      const row = await read(type, id, transaction);
      await log([logEntry(actor, 'create', type, row, {}, row)], transaction);
      return row;
    });
  const findForChange = (type, id, actor, transaction) =>
    MODELS[type].findOne({ where: { id, ...own(actor) }, transaction, lock: transaction.LOCK.UPDATE });
  const update = (type, id, values, actor) =>
    sequelize.transaction(async (transaction) => {
      const found = await findForChange(type, id, actor, transaction);
      if (!found) return null;
      const before = await read(type, id, transaction);
      await found.update(values, { transaction });
      const after = await read(type, id, transaction);
      const entry = logEntry(actor, 'update', type, after, before, after);
      if (Object.keys(entry.changes).length) await log([entry], transaction);
      return after;
    });
  const destroy = (type, id, actor) =>
    sequelize.transaction(async (transaction) => {
      const found = await findForChange(type, id, actor, transaction);
      if (!found) return false;
      const deleted = [[type, await read(type, id, transaction)]];
      if (type === 'property') {
        // Its payments and expenses are deleted with it, so they are logged too
        for (const child of ['payment', 'expense']) {
          const rows = await MODELS[child].findAll({ ...withProperty, where: { property_id: id }, order: ['id'], transaction });
          deleted.push(...rows.map((row) => [child, flat(row)]));
        }
      }
      await log(deleted.map(([t, row]) => logEntry(actor, 'delete', t, row, row, {})), transaction);
      await found.destroy({ transaction });
      return true;
    });

  return {
    // actor: the logged-in user { id, username, role }
    async listProperties(month, actor) {
      const [properties, paid] = await Promise.all([
        Property.findAll({ where: own(actor), order: ['type', 'name'] }),
        Payment.findAll({
          attributes: ['property_id', total, [fn('MAX', col('paid_on')), 'last_paid_on']],
          where: { period: month, ...own(actor) },
          group: ['property_id'],
          raw: true,
        }),
      ]);
      const paidBy = new Map(paid.map((r) => [r.property_id, plain(r)]));
      return properties.map((p) => ({
        ...plain(p),
        paid_amount: paidBy.get(p.id)?.total ?? 0,
        last_paid_on: paidBy.get(p.id)?.last_paid_on ?? null,
      }));
    },
    getProperty: async (id, actor) => plain(await Property.findOne({ where: { id, ...own(actor) } })),
    createProperty: (p, actor) => create('property', p, actor),
    updateProperty: (id, p, actor) => update('property', id, p, actor),
    deleteProperty: (id, actor) => destroy('property', id, actor),

    async listPayments(propertyId, actor) {
      const rows = await Payment.findAll({
        ...withProperty,
        where: { property_id: propertyId, ...own(actor) },
        order: [['period', 'DESC'], ['paid_on', 'DESC'], ['id', 'DESC']],
      });
      return rows.map(flat);
    },
    createPayment: (p, actor) => create('payment', p, actor),
    updatePayment: (id, p, actor) => update('payment', id, p, actor),
    deletePayment: (id, actor) => destroy('payment', id, actor),

    // Expenses in the date range [from, to), newest first
    async listExpenses({ from, to }, actor) {
      const rows = await Expense.findAll({
        ...withProperty,
        where: { spent_on: { [Op.gte]: from, [Op.lt]: to }, ...own(actor) },
        order: [['spent_on', 'DESC'], ['id', 'DESC']],
      });
      return rows.map(flat);
    },
    createExpense: (e, actor) => create('expense', e, actor),
    updateExpense: (id, e, actor) => update('expense', id, e, actor),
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
    // Dates are rolled up to months here because each database has its own date functions.
    async monthlyReport(actor) {
      const [properties, rent, spent] = await Promise.all([
        Property.findAll({ attributes: ['id', 'type'], raw: true }),
        Payment.findAll({ where: own(actor), attributes: ['period', 'property_id', total], group: ['period', 'property_id'], raw: true }),
        Expense.findAll({ where: own(actor), attributes: ['spent_on', 'category', total], group: ['spent_on', 'category'], raw: true }),
      ]);
      const typeOf = new Map(properties.map((p) => [p.id, p.type]));
      return {
        income: rent
          .filter((r) => typeOf.has(r.property_id))
          .map((r) => ({ period: r.period, type: typeOf.get(r.property_id), total: Number(r.total) })),
        expenses: spent.map((r) => ({ period: r.spent_on.slice(0, 7), category: r.category, total: Number(r.total) })),
      };
    },

    // ---- Activity log ----
    addActivity: (entries) => log(entries),
    // The log of one property also lists the rent paid for it
    async listActivity({ before, limit, record_type, record_id, ...filters }) {
      const where = Object.fromEntries(Object.entries({ record_type, record_id, ...filters }).filter(([, v]) => v));
      if (record_type === 'property' && record_id) {
        delete where.record_type;
        delete where.record_id;
        where[Op.or] = [
          { record_type, record_id },
          { record_type: 'payment', property_id: record_id, action: ['create', 'update', 'delete'] },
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
