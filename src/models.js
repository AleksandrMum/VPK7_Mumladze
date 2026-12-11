const path = require('path');
const fs = require('fs');
const { Sequelize, DataTypes } = require('sequelize');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'order.sqlite');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const sequelize = new Sequelize({
  dialect: 'sqlite',
  storage: DB_PATH,
  logging: false,
});

const ORDER_STATUSES = [
  'CREATED',
  'PAYMENT_PENDING',
  'PAID',
  'COOKING',
  'READY',
  'DELIVERY_REQUESTED',
  'DELIVERING',
  'DELIVERED',
  'CANCELLED',
  'PAYMENT_FAILED',
];

const PAYMENT_STATUSES = ['PENDING', 'SUCCEEDED', 'CANCELED', 'REFUNDED'];

const USER_ROLES = ['CUSTOMER', 'STAFF'];

const ORDER_TRANSITIONS = {
  CREATED: ['PAYMENT_PENDING', 'CANCELLED'],
  PAYMENT_PENDING: ['PAID', 'PAYMENT_FAILED', 'CANCELLED'],
  PAYMENT_FAILED: ['PAYMENT_PENDING', 'CANCELLED'],
  PAID: ['COOKING', 'CANCELLED'],
  COOKING: ['READY', 'CANCELLED'],
  READY: ['DELIVERY_REQUESTED', 'CANCELLED'],
  DELIVERY_REQUESTED: ['DELIVERING', 'CANCELLED'],
  DELIVERING: ['DELIVERED', 'CANCELLED'],
  DELIVERED: [],
  CANCELLED: [],
};

const CANCELABLE_STATUSES = [
  'CREATED',
  'PAYMENT_PENDING',
  'PAYMENT_FAILED',
  'PAID',
  'COOKING',
  'READY',
  'DELIVERY_REQUESTED',
];

function canTransition(from, to) {
  return Boolean(ORDER_TRANSITIONS[from]) && ORDER_TRANSITIONS[from].includes(to);
}

const User = sequelize.define('User', {
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  login: {
    type: DataTypes.STRING(32),
    allowNull: false,
    unique: true,
    validate: { is: /^[A-Za-z0-9._-]{3,32}$/ },
  },
  passwordHash: { type: DataTypes.STRING(100), allowNull: false },
  role: {
    type: DataTypes.STRING(16),
    allowNull: false,
    validate: { isIn: [USER_ROLES] },
  },
}, { tableName: 'users' });

const Restaurant = sequelize.define('Restaurant', {
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  name: { type: DataTypes.STRING(200), allowNull: false, unique: true },
  address: { type: DataTypes.STRING(300), allowNull: false },
  latitude: { type: DataTypes.DECIMAL(9, 6), allowNull: true },
  longitude: { type: DataTypes.DECIMAL(9, 6), allowNull: true },
  ownerUserId: { type: DataTypes.UUID, allowNull: false, unique: true },
}, { tableName: 'restaurants' });

const Order = sequelize.define('Order', {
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

const OrderItem = sequelize.define('OrderItem', {
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  orderId: { type: DataTypes.UUID, allowNull: false },
  name: { type: DataTypes.STRING(200), allowNull: false },
  quantity: { type: DataTypes.INTEGER, allowNull: false },
  price: { type: DataTypes.INTEGER, allowNull: false },
}, { tableName: 'order_items', timestamps: false });

const Payment = sequelize.define('Payment', {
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

const ProcessedEvent = sequelize.define('ProcessedEvent', {
  eventId: { type: DataTypes.STRING(64), primaryKey: true },
  eventType: { type: DataTypes.STRING(64), allowNull: false },
  receivedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
}, { tableName: 'processed_events', timestamps: false });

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

function toKopecks(value) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) return null;
    const kopecks = Math.round(value * 100);
    if (Math.abs(value * 100 - kopecks) > 1e-6) return null;
    return kopecks;
  }
  if (typeof value === 'string' && /^\d+(\.\d{1,2})?$/.test(value.trim())) {
    const [rubles, cents = ''] = value.trim().split('.');
    return Number(rubles) * 100 + Number(cents.padEnd(2, '0'));
  }
  return null;
}

function formatMoney(kopecks) {
  return (Number(kopecks) / 100).toFixed(2);
}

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
  toKopecks,
  formatMoney,
};
