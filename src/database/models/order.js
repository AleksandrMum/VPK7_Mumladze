const { ORDER_STATUSES } = require('../constants');

module.exports = (sequelize, DataTypes) => sequelize.define('Order', {
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  customerId: { type: DataTypes.UUID, allowNull: false },
  restaurantId: { type: DataTypes.UUID, allowNull: false },
  restaurantName: { type: DataTypes.STRING(200), allowNull: false },
  pickupAddress: { type: DataTypes.STRING(300), allowNull: false },
  pickupLatitude: { type: DataTypes.DECIMAL(9, 6), allowNull: true },
  pickupLongitude: { type: DataTypes.DECIMAL(9, 6), allowNull: true },
  deliveryAddress: { type: DataTypes.STRING(300), allowNull: false },
  deliveryLatitude: { type: DataTypes.DECIMAL(9, 6), allowNull: false },
  deliveryLongitude: { type: DataTypes.DECIMAL(9, 6), allowNull: false },
  totalPrice: { type: DataTypes.INTEGER, allowNull: false },
  status: {
    type: DataTypes.STRING(32),
    allowNull: false,
    defaultValue: 'CREATED',
    validate: { isIn: [ORDER_STATUSES] },
  },
  courierId: { type: DataTypes.STRING(64), allowNull: true },
  deliveryId: { type: DataTypes.STRING(64), allowNull: true },
}, { tableName: 'orders' });
