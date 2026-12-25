// Sequelize models. Only portable column types are used, so the same definitions work on MySQL and PostgreSQL.
import { DataTypes } from 'sequelize';
import { FILE_KINDS } from './naming.js';

export function defineModels(sequelize) {
  // created_at is filled in automatically; there is no updated_at column
  const options = { timestamps: true, createdAt: 'created_at', updatedAt: false };

  // Id of the user who added the row; staff only see their own rows. Empty for rows from before accounts
  // existed, which only the admin sees. Not a foreign key, so rows outlive a deleted staff account.
  const created_by = DataTypes.INTEGER;

  const Property = sequelize.define('property', {
    // The property ID people see (see naming.js). Empty only while an old property has no location.
    code: { type: DataTypes.STRING(20), unique: true },
    name: { type: DataTypes.STRING(120), allowNull: false },
    type: { type: DataTypes.STRING(20), allowNull: false, validate: { isIn: [['apartment', 'shop']] } },
    location: DataTypes.STRING(20), // dhaka | ishwardi; empty for properties from before locations existed
    address: { type: DataTypes.STRING(255), allowNull: false, defaultValue: '' },
    monthly_rent: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    due_day: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 5 },
    notes: DataTypes.TEXT,
    created_by,
  }, { ...options, tableName: 'properties' });

  // Everyone who has rented a property. left_on is empty for the current tenant; a property has at most one.
  // A tenant has an NID number, a passport number or both; only tenants from before this table existed have neither.
  const Tenant = sequelize.define('tenant', {
    name: { type: DataTypes.STRING(120), allowNull: false },
    nid: DataTypes.STRING(20), // national ID number
    passport: DataTypes.STRING(20),
    phone: DataTypes.STRING(40),
    family_members: DataTypes.INTEGER, // asked for apartments
    company_name: DataTypes.STRING(120), // these two are asked for shops
    company_type: DataTypes.STRING(60),
    onboarded_on: DataTypes.DATEONLY,
    advance_rent: DataTypes.DECIMAL(12, 2),
    left_on: DataTypes.DATEONLY,
  }, { ...options, tableName: 'tenants' });

  // Pictures of tenants' NID cards and passports, and their rental deeds; at most one of each per tenant
  const TenantFile = sequelize.define('tenant_file', {
    kind: { type: DataTypes.STRING(10), allowNull: false, validate: { isIn: [FILE_KINDS] } },
    file_name: { type: DataTypes.STRING(255), allowNull: false },
    data: { type: DataTypes.BLOB('medium'), allowNull: false }, // a JPEG; a PDF for the deed
  }, {
    ...options,
    tableName: 'tenant_files',
    indexes: [{ name: 'idx_tenant_files_kind', unique: true, fields: ['tenant_id', 'kind'] }],
  });

  // See transfers.js
  const transfer = { status: { type: DataTypes.STRING(10), allowNull: false, defaultValue: 'collected' } }; // collected | pending | received
  for (const step of ['sent', 'received']) {
    transfer[`${step}_on`] = DataTypes.DATEONLY; // the date the user chose
    transfer[`${step}_at`] = DataTypes.DATE; // when it was really done
    transfer[`${step}_method`] = DataTypes.STRING(40);
    transfer[`${step}_note`] = DataTypes.STRING(255);
    transfer[`${step}_by`] = DataTypes.INTEGER; // user id
  }
  const Payment = sequelize.define('payment', {
    period: { type: DataTypes.STRING(7), allowNull: false }, // YYYY-MM
    amount: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    paid_on: { type: DataTypes.DATEONLY, allowNull: false },
    method: { type: DataTypes.STRING(40), allowNull: false, defaultValue: 'cash' },
    note: DataTypes.STRING(255),
    ...transfer,
    created_by,
  }, {
    ...options,
    tableName: 'payments',
    indexes: [{ name: 'idx_payments_period', fields: ['property_id', 'period'] }],
  });

  // The rent added to what a tenant owes on the 1st of each month (see dues.js)
  const RentCharge = sequelize.define('rent_charge', {
    period: { type: DataTypes.STRING(7), allowNull: false }, // YYYY-MM
    amount: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
  }, {
    ...options,
    tableName: 'rent_charges',
    indexes: [{ name: 'idx_rent_charges_period', unique: true, fields: ['property_id', 'period'] }],
  });

  // The rent of a property from this month on, until its next row (see rentIn in dues.js). A property without rows
  // has the same rent, its monthly_rent, in every month.
  const RentRate = sequelize.define('rent_rate', {
    period: { type: DataTypes.STRING(7), allowNull: false }, // YYYY-MM; 1900-01 for the rent from before the first change
    amount: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
  }, {
    ...options,
    tableName: 'rent_rates',
    indexes: [{ name: 'idx_rent_rates_period', unique: true, fields: ['property_id', 'period'] }],
  });

  const Expense = sequelize.define('expense', {
    category: { type: DataTypes.STRING(40), allowNull: false },
    amount: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    spent_on: { type: DataTypes.DATEONLY, allowNull: false },
    description: { type: DataTypes.STRING(255), allowNull: false },
    vendor: DataTypes.STRING(120),
    petty_cash: DataTypes.BOOLEAN, // true: confirmed as paid from the petty cash; otherwise empty
    status: DataTypes.STRING(10), // pending, confirmed or later (see requests.js); empty for withdrawals and for expenses from before requests existed
    created_by,
  }, {
    ...options,
    tableName: 'expenses',
    indexes: [{ name: 'idx_expenses_date', fields: ['spent_on'] }],
  });

  // Expense categories the admin added. Expenses store the name itself, as they do for the built-in ones.
  const Category = sequelize.define('expense_category', {
    name: { type: DataTypes.STRING(40), allowNull: false },
    petty_cash: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true }, // may be paid from the petty cash
    replaces: DataTypes.STRING(20), // the built-in category it took the place of when that was edited; otherwise empty
    created_by,
  }, {
    ...options,
    tableName: 'expense_categories',
    indexes: [{ name: 'idx_expense_categories_name', unique: true, fields: ['name'] }],
  });
  // The petty cash of every month from this one on, until the next row (see pettyCash.js)
  const PettyCash = sequelize.define('petty_cash', {
    period: { type: DataTypes.CHAR(7), primaryKey: true }, // YYYY-MM
    amount: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    // What the Cash button had paid in this month when the amount was last added: from then on it counts as used again from zero
    used_before: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    created_by, // who set it last
  }, { ...options, tableName: 'petty_cash' });
  // The cash memo of an expense: a PDF
  const ExpenseFile = sequelize.define('expense_file', {
    file_name: { type: DataTypes.STRING(255), allowNull: false },
    data: { type: DataTypes.BLOB('medium'), allowNull: false },
  }, {
    ...options,
    tableName: 'expense_files',
    indexes: [{ name: 'idx_expense_files_expense', unique: true, fields: ['expense_id'] }],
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
    location: DataTypes.STRING(20), // dhaka | ishwardi: where a staff member works; empty for the admin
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
    property_id: DataTypes.INTEGER, // payments and tenants only: the property they belong to
    label: { type: DataTypes.STRING(255), allowNull: false },
    changes: { type: DataTypes.TEXT, allowNull: false }, // JSON: { field: [old, new] }
  }, {
    ...options,
    tableName: 'activity_log',
    indexes: [{ name: 'idx_activity_record', fields: ['record_type', 'record_id'] }],
  });

  // Deleting a user also ends their sessions
  Session.belongsTo(User, { as: 'user', foreignKey: { name: 'user_id', allowNull: false }, onDelete: 'CASCADE' });

  // Deleting a property also deletes its tenants (with their files), payments and expenses.
  // An expense without a property is a cost for the whole building.
  Tenant.belongsTo(Property, { as: 'property', foreignKey: { name: 'property_id', allowNull: false }, onDelete: 'CASCADE' });
  TenantFile.belongsTo(Tenant, { as: 'tenant', foreignKey: { name: 'tenant_id', allowNull: false }, onDelete: 'CASCADE' });
  Tenant.hasMany(TenantFile, { as: 'files', foreignKey: { name: 'tenant_id', allowNull: false }, onDelete: 'CASCADE' });
  Payment.belongsTo(Property, { as: 'property', foreignKey: { name: 'property_id', allowNull: false }, onDelete: 'CASCADE' });
  RentCharge.belongsTo(Property, { as: 'property', foreignKey: { name: 'property_id', allowNull: false }, onDelete: 'CASCADE' });
  RentRate.belongsTo(Property, { as: 'property', foreignKey: { name: 'property_id', allowNull: false }, onDelete: 'CASCADE' });
  RentCharge.belongsTo(Tenant, { as: 'tenant', foreignKey: { name: 'tenant_id', allowNull: false }, onDelete: 'CASCADE' });
  Expense.belongsTo(Property, { as: 'property', foreignKey: { name: 'property_id', allowNull: true }, onDelete: 'CASCADE' });

  ExpenseFile.belongsTo(Expense, { as: 'expense', foreignKey: { name: 'expense_id', allowNull: false }, onDelete: 'CASCADE' });
  Expense.hasOne(ExpenseFile, { as: 'memo', foreignKey: { name: 'expense_id', allowNull: false }, onDelete: 'CASCADE' });

  return { Property, Tenant, TenantFile, Payment, RentCharge, RentRate, Expense, ExpenseFile, Category, PettyCash, User, Session, Activity };
}
