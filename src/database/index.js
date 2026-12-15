const path = require('path');
const fs = require('fs');
const { Sequelize, DataTypes } = require('sequelize');
const {
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  USER_ROLES,
  ORDER_TRANSITIONS,
  CANCELABLE_STATUSES,
  canTransition,
} = require('./constants');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', '..', 'data', 'order.sqlite');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const sequelize = new Sequelize({
  dialect: 'sqlite',
  storage: DB_PATH,
  logging: false,
});

const User = require('./models/user')(sequelize, DataTypes);
const Restaurant = require('./models/restaurant')(sequelize, DataTypes);
const Order = require('./models/order')(sequelize, DataTypes);
const OrderItem = require('./models/orderItem')(sequelize, DataTypes);
const Payment = require('./models/payment')(sequelize, DataTypes);
const ProcessedEvent = require('./models/processedEvent')(sequelize, DataTypes);

User.hasMany(Order, { as: 'orders', foreignKey: 'customerId' });
Order.belongsTo(User, { as: 'customer', foreignKey: 'customerId' });
Restaurant.hasMany(Order, { as: 'orders', foreignKey: 'restaurantId' });
Order.belongsTo(Restaurant, { as: 'restaurant', foreignKey: 'restaurantId' });
User.hasOne(Restaurant, { as: 'restaurant', foreignKey: 'ownerUserId' });
Restaurant.belongsTo(User, { as: 'owner', foreignKey: 'ownerUserId' });

Order.hasMany(OrderItem, { as: 'items', foreignKey: 'orderId', onDelete: 'CASCADE' });
OrderItem.belongsTo(Order, { foreignKey: 'orderId' });
Order.hasMany(Payment, { as: 'payments', foreignKey: 'orderId', onDelete: 'CASCADE' });
Payment.belongsTo(Order, { foreignKey: 'orderId' });

module.exports = {
  sequelize,
  User,
  Restaurant,
  Order,
  OrderItem,
  Payment,
  ProcessedEvent,
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  USER_ROLES,
  ORDER_TRANSITIONS,
  CANCELABLE_STATUSES,
  canTransition,
};
