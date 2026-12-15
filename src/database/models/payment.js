const { PAYMENT_STATUSES } = require('../constants');

module.exports = (sequelize, DataTypes) => sequelize.define('Payment', {
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  orderId: { type: DataTypes.UUID, allowNull: false },
  externalPaymentId: { type: DataTypes.STRING(128), allowNull: true },
  amount: { type: DataTypes.INTEGER, allowNull: false },
  status: {
    type: DataTypes.STRING(16),
    allowNull: false,
    defaultValue: 'PENDING',
    validate: { isIn: [PAYMENT_STATUSES] },
  },
  confirmationUrl: { type: DataTypes.TEXT, allowNull: true },
  refundId: { type: DataTypes.STRING(128), allowNull: true },
  refundStatus: { type: DataTypes.STRING(16), allowNull: true },
}, { tableName: 'payments' });
