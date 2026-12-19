// Sequelize models. Only portable column types are used, so the same definitions work on MySQL and PostgreSQL.
import { DataTypes } from 'sequelize';

export function defineModels(sequelize) {
  // created_at is filled in automatically; there is no updated_at column
  const options = { timestamps: true, createdAt: 'created_at', updatedAt: false };

  // Id of the user who added the row; staff only see their own rows. Empty for rows from before accounts
  // existed, which only the admin sees. Not a foreign key, so rows outlive a deleted staff account.
  const created_by = DataTypes.INTEGER;

  const Property = sequelize.define('property', {
    name: { type: DataTypes.STRING(120), allowNull: false },
    type: { type: DataTypes.STRING(20), allowNull: false, validate: { isIn: [['apartment', 'shop']] } },
    address: { type: DataTypes.STRING(255), allowNull: false, defaultValue: '' },
    monthly_rent: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    due_day: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 5 },
    tenant_name: DataTypes.STRING(120),
    tenant_phone: DataTypes.STRING(40),
    notes: DataTypes.TEXT,
    created_by,
  }, { ...options, tableName: 'properties' });

  const Payment = sequelize.define('payment', {
    period: { type: DataTypes.STRING(7), allowNull: false }, // YYYY-MM
    amount: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    paid_on: { type: DataTypes.DATEONLY, allowNull: false },
    method: { type: DataTypes.STRING(40), allowNull: false, defaultValue: 'cash' },
    note: DataTypes.STRING(255),
    created_by,
  }, {
    ...options,
    tableName: 'payments',
    indexes: [{ name: 'idx_payments_period', fields: ['property_id', 'period'] }],
  });

  const Expense = sequelize.define('expense', {
    category: { type: DataTypes.STRING(40), allowNull: false },
    amount: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    spent_on: { type: DataTypes.DATEONLY, allowNull: false },
    description: { type: DataTypes.STRING(255), allowNull: false },
    vendor: DataTypes.STRING(120),
    created_by,
  }, {
    ...options,
    tableName: 'expenses',
    indexes: [{ name: 'idx_expenses_date', fields: ['spent_on'] }],
  });

  const User = sequelize.define('user', {
    role: { type: DataTypes.STRING(10), allowNull: false, validate: { isIn: [['admin', 'staff']] } },
    // 1 for the admin, empty for staff. Being unique, it makes a second admin impossible.
    admin_slot: { type: DataTypes.INTEGER, unique: true },
    username: { type: DataTypes.STRING(30), allowNull: false, unique: true },
    email: { type: DataTypes.STRING(190), allowNull: false, unique: true },
    phone: { type: DataTypes.STRING(25), allowNull: false },
    password_hash: { type: DataTypes.STRING(200), allowNull: false },
    photo: DataTypes.TEXT, // staff photo under 10 KB, as a data URL
  }, { ...options, tableName: 'users' });

  const Session = sequelize.define('session', {
    id: { type: DataTypes.STRING(64), primaryKey: true }, // hash of the token in the cookie
    expires_at: { type: DataTypes.DATE, allowNull: false },
  }, { ...options, tableName: 'sessions' });

  // Who added, viewed, edited or deleted which row (see activity.js). Entries are never changed.
  const Activity = sequelize.define('activity', {
    user_id: { type: DataTypes.INTEGER, allowNull: false },
    username: { type: DataTypes.STRING(30), allowNull: false },
    role: { type: DataTypes.STRING(10), allowNull: false },
    action: { type: DataTypes.STRING(10), allowNull: false },
    record_type: { type: DataTypes.STRING(20), allowNull: false },
    record_id: { type: DataTypes.INTEGER, allowNull: false },
    property_id: DataTypes.INTEGER, // payments only: the property the rent was paid for
    label: { type: DataTypes.STRING(255), allowNull: false },
    changes: { type: DataTypes.TEXT, allowNull: false }, // JSON: { field: [old, new] }
  }, {
    ...options,
    tableName: 'activity_log',
    indexes: [{ name: 'idx_activity_record', fields: ['record_type', 'record_id'] }],
  });

  // Deleting a user also ends their sessions
  Session.belongsTo(User, { as: 'user', foreignKey: { name: 'user_id', allowNull: false }, onDelete: 'CASCADE' });

  // Deleting a property also deletes its payments and expenses.
  // An expense without a property is a cost for the whole building.
  Payment.belongsTo(Property, { as: 'property', foreignKey: { name: 'property_id', allowNull: false }, onDelete: 'CASCADE' });
  Expense.belongsTo(Property, { as: 'property', foreignKey: { name: 'property_id', allowNull: true }, onDelete: 'CASCADE' });

  return { Property, Payment, Expense, User, Session, Activity };
}
