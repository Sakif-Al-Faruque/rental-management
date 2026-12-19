// SQL store built on Sequelize. Works with any dialect listed in DIALECTS.
import { Sequelize, Op, fn, col } from 'sequelize';
import { defineModels } from './models.js';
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

const plainExpense = (row) => {
  if (!row) return null;
  const { property, ...e } = plain(row);
  return { ...e, property_name: property?.name ?? null, property_type: property?.type ?? null };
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
    await seed(sequelize, models);
    return buildStore(models);
  } catch (err) {
    await sequelize.close().catch(() => {});
    throw err;
  }
}

function buildStore({ Property, Payment, Expense }) {
  const withProperty = { include: { model: Property, as: 'property', attributes: ['name', 'type'] } };
  const total = [fn('SUM', col('amount')), 'total'];

  const update = async (Model, id, values) => {
    const row = await Model.findByPk(id);
    return row ? row.update(values) : null;
  };
  const remove = async (Model, id) => (await Model.destroy({ where: { id } })) > 0;
  const getExpense = async (id) => plainExpense(await Expense.findByPk(id, withProperty));

  return {
    async listProperties(month) {
      const [properties, paid] = await Promise.all([
        Property.findAll({ order: ['type', 'name'] }),
        Payment.findAll({
          attributes: ['property_id', total, [fn('MAX', col('paid_on')), 'last_paid_on']],
          where: { period: month },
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
    getProperty: async (id) => plain(await Property.findByPk(id)),
    createProperty: async (p) => plain(await Property.create(p)),
    updateProperty: async (id, p) => plain(await update(Property, id, p)),
    deleteProperty: (id) => remove(Property, id),

    async listPayments(propertyId) {
      const rows = await Payment.findAll({
        where: { property_id: propertyId },
        order: [['period', 'DESC'], ['paid_on', 'DESC'], ['id', 'DESC']],
      });
      return rows.map(plain);
    },
    createPayment: async (p) => plain(await Payment.create(p)),
    deletePayment: (id) => remove(Payment, id),

    // Expenses in the date range [from, to), newest first, with the property name
    async listExpenses({ from, to }) {
      const rows = await Expense.findAll({
        ...withProperty,
        where: { spent_on: { [Op.gte]: from, [Op.lt]: to } },
        order: [['spent_on', 'DESC'], ['id', 'DESC']],
      });
      return rows.map(plainExpense);
    },
    getExpense,
    createExpense: async (e) => getExpense((await Expense.create(e)).id),
    updateExpense: async (id, e) => ((await update(Expense, id, e)) ? getExpense(id) : null),
    deleteExpense: (id) => remove(Expense, id),

    // Rent collected per property for rent periods in [periodFrom, periodTo]
    async rentCollected({ periodFrom, periodTo }) {
      const rows = await Payment.findAll({
        attributes: ['property_id', total],
        where: { period: { [Op.between]: [periodFrom, periodTo] } },
        group: ['property_id'],
        raw: true,
      });
      return rows.map(plain);
    },

    // All-time totals per month: rent income by property type, expenses by category.
    // Dates are rolled up to months here because each database has its own date functions.
    async monthlyReport() {
      const [properties, rent, spent] = await Promise.all([
        Property.findAll({ attributes: ['id', 'type'], raw: true }),
        Payment.findAll({ attributes: ['period', 'property_id', total], group: ['period', 'property_id'], raw: true }),
        Expense.findAll({ attributes: ['spent_on', 'category', total], group: ['spent_on', 'category'], raw: true }),
      ]);
      const typeOf = new Map(properties.map((p) => [p.id, p.type]));
      return {
        income: rent
          .filter((r) => typeOf.has(r.property_id))
          .map((r) => ({ period: r.period, type: typeOf.get(r.property_id), total: Number(r.total) })),
        expenses: spent.map((r) => ({ period: r.spent_on.slice(0, 7), category: r.category, total: Number(r.total) })),
      };
    },
  };
}
