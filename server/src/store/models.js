// Sequelize models. Only portable column types are used, so the same definitions work on MySQL and PostgreSQL.
import { DataTypes } from 'sequelize';

export function defineModels(sequelize) {
  // created_at is filled in automatically; there is no updated_at column
  const options = { timestamps: true, createdAt: 'created_at', updatedAt: false };

  const Property = sequelize.define('property', {
    name: { type: DataTypes.STRING(120), allowNull: false },
    type: { type: DataTypes.STRING(20), allowNull: false, validate: { isIn: [['apartment', 'shop']] } },
    address: { type: DataTypes.STRING(255), allowNull: false, defaultValue: '' },
    monthly_rent: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    due_day: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 5 },
    tenant_name: DataTypes.STRING(120),
    tenant_phone: DataTypes.STRING(40),
    notes: DataTypes.TEXT,
  }, { ...options, tableName: 'properties' });

  const Payment = sequelize.define('payment', {
    period: { type: DataTypes.STRING(7), allowNull: false }, // YYYY-MM
    amount: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    paid_on: { type: DataTypes.DATEONLY, allowNull: false },
    method: { type: DataTypes.STRING(40), allowNull: false, defaultValue: 'cash' },
    note: DataTypes.STRING(255),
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
  }, {
    ...options,
    tableName: 'expenses',
    indexes: [{ name: 'idx_expenses_date', fields: ['spent_on'] }],
  });

  // Deleting a property also deletes its payments and expenses.
  // An expense without a property is a cost for the whole building.
  Payment.belongsTo(Property, { as: 'property', foreignKey: { name: 'property_id', allowNull: false }, onDelete: 'CASCADE' });
  Expense.belongsTo(Property, { as: 'property', foreignKey: { name: 'property_id', allowNull: true }, onDelete: 'CASCADE' });

  return { Property, Payment, Expense };
}
