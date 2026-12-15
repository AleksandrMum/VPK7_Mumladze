const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const {
  User,
  Restaurant,
  Order,
  OrderItem,
  Payment,
  sequelize,
  CANCELABLE_STATUSES,
  ORDER_STATUSES,
  USER_ROLES,
  canTransition,
  formatMoney,
  toKopecks,
} = require('./database');
const courierClient = require('./courierClient');
const paymentClient = require('./paymentClient');

const router = express.Router();

const LOGIN_PATTERN = /^[A-Za-z0-9._-]{3,32}$/;
const PASSWORD_MIN_LENGTH = 6;
const PASSWORD_MAX_LENGTH = 72;

const ORDER_LIST_FIELDS = [
  'id',
  'status',
  'restaurantId',
  'restaurantName',
  'deliveryAddress',
  'totalPrice',
  'courierId',
  'deliveryId',
  'createdAt',
];

function asyncHandler(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function fail(res, status, code, message, details) {
  const error = { code, message };
  if (details) error.details = details;
  return res.status(status).json({ error });
}

function isNonEmptyString(value, maxLength = 300) {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= maxLength;
}

function parseCoordinate(value, min, max) {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof number !== 'number' || !Number.isFinite(number) || number < min || number > max) {
    return null;
  }
  return number;
}

function serializeUser(user) {
  return {
    id: user.id,
    login: user.login,
    role: user.role,
    createdAt: user.createdAt,
  };
}

function serializeRestaurant(restaurant) {
  return {
    id: restaurant.id,
    name: restaurant.name,
    address: restaurant.address,
    latitude: restaurant.latitude === null || restaurant.latitude === undefined
      ? null
      : Number(restaurant.latitude),
    longitude: restaurant.longitude === null || restaurant.longitude === undefined
      ? null
      : Number(restaurant.longitude),
  };
}

function serializeOrder(order, { detailed = false } = {}) {
  const plain = order.get({ plain: true });
  const result = {
    id: plain.id,
    status: plain.status,
    restaurantId: plain.restaurantId,
    restaurantName: plain.restaurantName,
    deliveryAddress: plain.deliveryAddress,
    totalPrice: formatMoney(plain.totalPrice),
    courierId: plain.courierId,
    deliveryId: plain.deliveryId,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  };
  if (detailed) {
    result.deliveryLatitude = Number(plain.deliveryLatitude);
    result.deliveryLongitude = Number(plain.deliveryLongitude);
    result.pickupAddress = plain.pickupAddress;
    result.pickupLatitude = plain.pickupLatitude === null || plain.pickupLatitude === undefined
      ? null
      : Number(plain.pickupLatitude);
    result.pickupLongitude = plain.pickupLongitude === null || plain.pickupLongitude === undefined
      ? null
      : Number(plain.pickupLongitude);
    result.items = (plain.items || []).map((item) => ({
      id: item.id,
      name: item.name,
      quantity: item.quantity,
      price: formatMoney(item.price),
    }));
  }
  return result;
}

async function transition(order, nextStatus) {
  if (!canTransition(order.status, nextStatus)) {
    const error = new Error(`Недопустимый переход: ${order.status} → ${nextStatus}`);
    error.status = 409;
    error.code = 'STATUS_TRANSITION_NOT_ALLOWED';
    throw error;
  }
  order.status = nextStatus;
  await order.save();
  return order;
}

async function refundPaidOrder(orderId) {
  const payment = await Payment.findOne({
    where: { orderId, status: 'SUCCEEDED' },
    order: [['createdAt', 'DESC']],
  });
  if (!payment || !payment.externalPaymentId) return null;
  try {
    const result = await paymentClient.refund(payment.externalPaymentId, payment.amount);
    const succeeded = result.status === 'succeeded';
    await payment.update({
      status: succeeded ? 'REFUNDED' : 'SUCCEEDED',
      refundId: result.refundId || null,
      refundStatus: succeeded ? 'SUCCEEDED' : 'FAILED',
    });
    return { status: payment.refundStatus, refundId: payment.refundId };
  } catch (error) {
    await payment.update({ refundStatus: 'FAILED' });
    console.error(`Возврат по заказу ${orderId} не выполнен: ${error.message}`);
    return { status: 'FAILED', refundId: null };
  }
}

async function markPaymentSucceeded(payment, order) {
  await sequelize.transaction(async (t) => {
    if (order.status === 'PAYMENT_PENDING') {
      order.status = 'PAID';
      await order.save({ transaction: t });
    }
    payment.status = 'SUCCEEDED';
    await payment.save({ transaction: t });
  });
}

async function markPaymentFailed(payment, order) {
  await sequelize.transaction(async (t) => {
    if (order.status === 'PAYMENT_PENDING') {
      order.status = 'PAYMENT_FAILED';
      await order.save({ transaction: t });
    }
    payment.status = 'CANCELED';
    await payment.save({ transaction: t });
  });
}

async function syncOrderPayment(order) {
  if (order.status !== 'PAYMENT_PENDING') return order;
  const payment = await Payment.findOne({
    where: { orderId: order.id, status: 'PENDING' },
    order: [['createdAt', 'DESC']],
  });
  if (!payment || !payment.externalPaymentId) return order;

  try {
    const verified = await paymentClient.getPayment(payment.externalPaymentId);
    if (verified.amount !== null && verified.amount !== undefined) {
      const verifiedKopecks = Math.round(Number(verified.amount) * 100);
      if (verifiedKopecks !== payment.amount) {
        console.error(`Сумма платежа по заказу ${order.id} не совпадает с заказом`);
        return order;
      }
    }
    if (verified.status === 'succeeded') {
      await markPaymentSucceeded(payment, order);
      console.log(`Платёж по заказу ${order.id} подтверждён`);
    } else if (verified.status === 'canceled') {
      await markPaymentFailed(payment, order);
    } else {
      console.log(`Проверка платежа по заказу ${order.id}: ${verified.status}`);
    }
  } catch (error) {
    console.error(`Не удалось проверить платёж по заказу ${order.id}: ${error.message}`);
  }
  return order;
}

function signToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, login: user.login },
    process.env.JWT_SECRET,
    { expiresIn: '12h' },
  );
}

function auth(req, res, next) {
  const header = req.get('Authorization') || '';
  const [, token] = header.split(' ');
  if (!token) {
    return fail(res, 401, 'UNAUTHORIZED', 'Требуется Authorization: Bearer <token>');
  }
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    if (!payload.sub || !USER_ROLES.includes(payload.role)) {
      return fail(res, 401, 'UNAUTHORIZED', 'Токен недействителен или истёк');
    }
    req.user = { id: payload.sub, role: payload.role, login: payload.login };
    return next();
  } catch (error) {
    return fail(res, 401, 'UNAUTHORIZED', 'Токен недействителен или истёк');
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return fail(res, 401, 'UNAUTHORIZED', 'Требуется авторизация');
    }
    if (!roles.includes(req.user.role)) {
      return fail(res, 403, 'FORBIDDEN', 'Недостаточно прав');
    }
    return next();
  };
}

async function getStaffRestaurant(userId) {
  return Restaurant.findOne({ where: { ownerUserId: userId } });
}

router.post('/auth/register', asyncHandler(async (req, res) => {
  const body = req.body || {};
  const details = [];

  if (!isNonEmptyString(body.login, 32) || !LOGIN_PATTERN.test(body.login.trim())) {
    details.push({
      field: 'login',
      message: '3-32 символа: латиница, цифры, точка, подчёркивание, дефис',
    });
  }
  if (
    typeof body.password !== 'string'
    || body.password.length < PASSWORD_MIN_LENGTH
    || body.password.length > PASSWORD_MAX_LENGTH
  ) {
    details.push({ field: 'password', message: 'Пароль от 6 до 72 символов' });
  }
  if (!USER_ROLES.includes(body.role)) {
    details.push({ field: 'role', message: 'Роль должна быть CUSTOMER или STAFF' });
  }
  if (!process.env.JWT_SECRET) {
    return fail(res, 500, 'INTERNAL_ERROR', 'JWT_SECRET не настроен');
  }
  if (details.length) {
    return fail(res, 422, 'VALIDATION_ERROR', 'Некорректные входные данные', details);
  }

  const login = body.login.trim();
  const existing = await User.findOne({ where: { login } });
  if (existing) {
    return fail(res, 409, 'LOGIN_ALREADY_EXISTS', 'Пользователь с таким логином уже существует');
  }

  let user;
  try {
    user = await User.create({
      login,
      passwordHash: await bcrypt.hash(body.password, 10),
      role: body.role,
    });
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') {
      return fail(res, 409, 'LOGIN_ALREADY_EXISTS', 'Пользователь с таким логином уже существует');
    }
    throw error;
  }

  return res.status(201).json({ token: signToken(user), user: serializeUser(user) });
}));

router.post('/auth/login', asyncHandler(async (req, res) => {
  const body = req.body || {};
  if (!isNonEmptyString(body.login, 32) || typeof body.password !== 'string') {
    return fail(res, 401, 'INVALID_CREDENTIALS', 'Неверный логин или пароль');
  }
  if (!process.env.JWT_SECRET) {
    return fail(res, 500, 'INTERNAL_ERROR', 'JWT_SECRET не настроен');
  }

  const user = await User.findOne({ where: { login: body.login.trim() } });
  const passwordMatches = user ? await bcrypt.compare(body.password, user.passwordHash) : false;
  if (!user || !passwordMatches) {
    return fail(res, 401, 'INVALID_CREDENTIALS', 'Неверный логин или пароль');
  }

  return res.json({ token: signToken(user), user: serializeUser(user) });
}));

router.post('/restaurants', auth, requireRole('STAFF'), asyncHandler(async (req, res) => {
  const body = req.body || {};
  const details = [];

  if (!isNonEmptyString(body.name, 200)) {
    details.push({ field: 'name', message: 'Обязательное поле, до 200 символов' });
  }
  if (!isNonEmptyString(body.address, 300)) {
    details.push({ field: 'address', message: 'Обязательное поле, до 300 символов' });
  }

  let latitude = null;
  if (body.latitude !== undefined && body.latitude !== null && body.latitude !== '') {
    latitude = parseCoordinate(body.latitude, -90, 90);
    if (latitude === null) details.push({ field: 'latitude', message: 'Число от -90 до 90' });
  }
  let longitude = null;
  if (body.longitude !== undefined && body.longitude !== null && body.longitude !== '') {
    longitude = parseCoordinate(body.longitude, -180, 180);
    if (longitude === null) details.push({ field: 'longitude', message: 'Число от -180 до 180' });
  }
  if (details.length) {
    return fail(res, 422, 'VALIDATION_ERROR', 'Некорректные входные данные', details);
  }

  const existing = await getStaffRestaurant(req.user.id);
  if (existing) {
    return fail(res, 409, 'RESTAURANT_ALREADY_EXISTS', 'У сотрудника уже есть ресторан');
  }

  let restaurant;
  try {
    restaurant = await Restaurant.create({
      name: body.name.trim(),
      address: body.address.trim(),
      latitude,
      longitude,
      ownerUserId: req.user.id,
    });
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') {
      return fail(res, 409, 'RESTAURANT_ALREADY_EXISTS', 'Ресторан с таким названием уже существует');
    }
    throw error;
  }

  return res.status(201).json(serializeRestaurant(restaurant));
}));

router.get('/restaurants', auth, asyncHandler(async (req, res) => {
  const restaurants = await Restaurant.findAll({ order: [['name', 'ASC']] });
  return res.json({ items: restaurants.map(serializeRestaurant) });
}));

router.get('/restaurants/me', auth, requireRole('STAFF'), asyncHandler(async (req, res) => {
  const restaurant = await getStaffRestaurant(req.user.id);
  if (!restaurant) {
    return fail(res, 404, 'RESTAURANT_NOT_FOUND', 'Ресторан не найден');
  }
  return res.json(serializeRestaurant(restaurant));
}));

router.post('/orders', auth, requireRole('CUSTOMER'), asyncHandler(async (req, res) => {
  const body = req.body || {};
  const details = [];

  if (!isNonEmptyString(body.restaurantId, 64)) {
    details.push({ field: 'restaurantId', message: 'Обязательное поле' });
  }
  if (!isNonEmptyString(body.deliveryAddress, 300)) {
    details.push({ field: 'deliveryAddress', message: 'Обязательное поле, до 300 символов' });
  }
  const deliveryLatitude = parseCoordinate(body.deliveryLatitude, -90, 90);
  const deliveryLongitude = parseCoordinate(body.deliveryLongitude, -180, 180);
  if (deliveryLatitude === null) {
    details.push({ field: 'deliveryLatitude', message: 'Число от -90 до 90' });
  }
  if (deliveryLongitude === null) {
    details.push({ field: 'deliveryLongitude', message: 'Число от -180 до 180' });
  }
  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 50) {
    details.push({ field: 'items', message: 'Передайте от 1 до 50 позиций' });
  }

  const items = [];
  if (Array.isArray(body.items)) {
    body.items.forEach((item, index) => {
      const name = item && item.name;
      const quantity = item && item.quantity;
      const price = item && toKopecks(item.price);
      if (!isNonEmptyString(name, 200)) {
        details.push({ field: `items[${index}].name`, message: 'Обязательное поле, до 200 символов' });
      }
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000) {
        details.push({ field: `items[${index}].quantity`, message: 'Целое число от 1 до 1000' });
      }
      if (price === null) {
        details.push({ field: `items[${index}].price`, message: 'Сумма в рублях, до 2 знаков после точки' });
      }
      if (isNonEmptyString(name, 200) && Number.isInteger(quantity) && quantity > 0 && price !== null) {
        items.push({ name: name.trim(), quantity, price });
      }
    });
  }

  if (details.length) {
    return fail(res, 422, 'VALIDATION_ERROR', 'Некорректные входные данные', details);
  }

  const restaurant = await Restaurant.findByPk(body.restaurantId);
  if (!restaurant) {
    return fail(res, 404, 'RESTAURANT_NOT_FOUND', 'Ресторан не найден');
  }

  const totalPrice = items.reduce((sum, item) => sum + item.price * item.quantity, 0);

  const order = await sequelize.transaction(async (t) => {
    const created = await Order.create({
      customerId: req.user.id,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      pickupAddress: restaurant.address,
      pickupLatitude: restaurant.latitude,
      pickupLongitude: restaurant.longitude,
      deliveryAddress: body.deliveryAddress.trim(),
      deliveryLatitude,
      deliveryLongitude,
      totalPrice,
      status: 'CREATED',
    }, { transaction: t });
    await OrderItem.bulkCreate(
      items.map((item) => ({ ...item, orderId: created.id })),
      { transaction: t },
    );
    return created;
  });

  return res.status(201).json({
    id: order.id,
    status: order.status,
    totalPrice: formatMoney(order.totalPrice),
  });
}));

router.get('/orders', auth, requireRole('CUSTOMER'), asyncHandler(async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
  const where = { customerId: req.user.id };
  if (req.query.status !== undefined) {
    if (!ORDER_STATUSES.includes(req.query.status)) {
      return fail(res, 422, 'VALIDATION_ERROR', 'Некорректный status');
    }
    where.status = req.query.status;
  }

  const { rows, count } = await Order.findAndCountAll({
    where,
    attributes: ORDER_LIST_FIELDS,
    order: [['createdAt', 'DESC']],
    limit,
    offset: (page - 1) * limit,
  });

  return res.json({
    items: rows.map((order) => serializeOrder(order)),
    total: count,
    page,
    limit,
  });
}));

router.get('/orders/:orderId', auth, requireRole('CUSTOMER'), asyncHandler(async (req, res) => {
  const order = await Order.findOne({
    where: { id: req.params.orderId, customerId: req.user.id },
    include: [{ model: OrderItem, as: 'items' }],
  });
  if (!order) {
    return fail(res, 404, 'NOT_FOUND', 'Заказ не найден');
  }
  await syncOrderPayment(order);
  return res.json(serializeOrder(order, { detailed: true }));
}));

router.get('/staff/orders', auth, requireRole('STAFF'), asyncHandler(async (req, res) => {
  const restaurant = await getStaffRestaurant(req.user.id);
  if (!restaurant) {
    return fail(res, 404, 'RESTAURANT_NOT_FOUND', 'Ресторан не найден');
  }

  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
  const where = { restaurantId: restaurant.id };
  if (req.query.status !== undefined) {
    if (!ORDER_STATUSES.includes(req.query.status)) {
      return fail(res, 422, 'VALIDATION_ERROR', 'Некорректный status');
    }
    where.status = req.query.status;
  }

  const { rows, count } = await Order.findAndCountAll({
    where,
    include: [{ model: OrderItem, as: 'items' }],
    order: [['createdAt', 'DESC']],
    limit,
    offset: (page - 1) * limit,
  });

  return res.json({
    items: rows.map((order) => serializeOrder(order, { detailed: true })),
    total: count,
    page,
    limit,
  });
}));

router.post('/orders/:orderId/payment', auth, requireRole('CUSTOMER'), asyncHandler(async (req, res) => {
  const order = await Order.findOne({
    where: { id: req.params.orderId, customerId: req.user.id },
  });
  if (!order) {
    return fail(res, 404, 'NOT_FOUND', 'Заказ не найден');
  }

  if (order.status === 'PAYMENT_PENDING') {
    await syncOrderPayment(order);
    if (order.status !== 'PAYMENT_PENDING') {
      return fail(res, 409, 'PAYMENT_NOT_ALLOWED', `Заказ уже в статусе ${order.status}`);
    }
    const pending = await Payment.findOne({
      where: { orderId: order.id, status: 'PENDING' },
      order: [['createdAt', 'DESC']],
    });
    if (pending && pending.confirmationUrl) {
      return res.json({
        orderId: order.id,
        status: order.status,
        paymentId: pending.externalPaymentId,
        confirmationUrl: pending.confirmationUrl,
      });
    }
    return fail(res, 409, 'PAYMENT_ALREADY_PENDING', 'Платёж уже создаётся');
  }

  if (!['CREATED', 'PAYMENT_FAILED'].includes(order.status)) {
    return fail(res, 409, 'PAYMENT_NOT_ALLOWED', `Заказ в статусе ${order.status} нельзя оплатить`);
  }

  const payment = await Payment.create({
    orderId: order.id,
    amount: order.totalPrice,
    status: 'PENDING',
  });
  order.status = 'PAYMENT_PENDING';
  await order.save();

  try {
    const result = await paymentClient.createPayment(order);
    payment.externalPaymentId = result.externalPaymentId;
    payment.confirmationUrl = result.confirmationUrl || null;
    await payment.save();

    if (result.status === 'succeeded') {
      await markPaymentSucceeded(payment, order);
    } else if (result.status === 'canceled') {
      await markPaymentFailed(payment, order);
    }

    return res.json({
      orderId: order.id,
      status: order.status,
      paymentId: payment.externalPaymentId,
      confirmationUrl: payment.confirmationUrl,
    });
  } catch (error) {
    order.status = 'CREATED';
    await order.save();
    payment.status = 'CANCELED';
    await payment.save();
    console.error(`Платёж по заказу ${order.id} не создан: ${error.message}`);
    return fail(res, 502, error.code || 'PAYMENT_UNAVAILABLE', 'Платёжный сервис недоступен');
  }
}));

router.post('/orders/:orderId/cooking', auth, requireRole('STAFF'), asyncHandler(async (req, res) => {
  const restaurant = await getStaffRestaurant(req.user.id);
  if (!restaurant) {
    return fail(res, 403, 'FORBIDDEN', 'Сначала создайте ресторан');
  }
  const order = await Order.findByPk(req.params.orderId);
  if (!order) {
    return fail(res, 404, 'NOT_FOUND', 'Заказ не найден');
  }
  if (order.restaurantId !== restaurant.id) {
    return fail(res, 403, 'FORBIDDEN', 'Заказ другого ресторана');
  }
  await transition(order, 'COOKING');
  return res.json({ id: order.id, status: order.status });
}));

router.post('/orders/:orderId/ready', auth, requireRole('STAFF'), asyncHandler(async (req, res) => {
  const restaurant = await getStaffRestaurant(req.user.id);
  if (!restaurant) {
    return fail(res, 403, 'FORBIDDEN', 'Сначала создайте ресторан');
  }
  const order = await Order.findByPk(req.params.orderId);
  if (!order) {
    return fail(res, 404, 'NOT_FOUND', 'Заказ не найден');
  }
  if (order.restaurantId !== restaurant.id) {
    return fail(res, 403, 'FORBIDDEN', 'Заказ другого ресторана');
  }

  if (order.status === 'COOKING') {
    await transition(order, 'READY');
  } else if (!(order.status === 'READY' && !order.deliveryId)) {
    return fail(res, 409, 'STATUS_TRANSITION_NOT_ALLOWED', `Заказ в статусе ${order.status} нельзя передать в доставку`);
  }

  try {
    const delivery = await courierClient.createDelivery(order);
    order.deliveryId = delivery.deliveryId || order.deliveryId;
    order.status = 'DELIVERY_REQUESTED';
    await order.save();
    return res.json({
      id: order.id,
      status: order.status,
      deliveryId: order.deliveryId,
      deliveryStatus: delivery.status || null,
    });
  } catch (error) {
    console.error(`Доставка для заказа ${order.id} не создана: ${error.message}`);
    return fail(res, 502, error.code || 'COURIER_UNAVAILABLE', 'Courier Service недоступен, повторите запрос');
  }
}));

router.post('/orders/:orderId/cancel', auth, requireRole('CUSTOMER'), asyncHandler(async (req, res) => {
  const order = await Order.findOne({
    where: { id: req.params.orderId, customerId: req.user.id },
  });
  if (!order) {
    return fail(res, 404, 'NOT_FOUND', 'Заказ не найден');
  }
  await syncOrderPayment(order);
  if (!CANCELABLE_STATUSES.includes(order.status)) {
    return fail(res, 409, 'STATUS_TRANSITION_NOT_ALLOWED', `Заказ в статусе ${order.status} нельзя отменить`);
  }

  await transition(order, 'CANCELLED');
  await Payment.update(
    { status: 'CANCELED' },
    { where: { orderId: order.id, status: 'PENDING' } },
  );

  const refund = await refundPaidOrder(order.id);

  let deliveryCancelled = null;
  if (order.deliveryId) {
    try {
      const result = await courierClient.cancelDelivery(order, 'Клиент отменил заказ');
      deliveryCancelled = result.cancelled !== false;
    } catch (error) {
      deliveryCancelled = false;
      console.error(`Доставка ${order.deliveryId} не отменена: ${error.message}`);
    }
  }

  return res.json({
    id: order.id,
    status: order.status,
    refund: refund ? refund.status : 'NOT_REQUIRED',
    deliveryCancelled,
  });
}));

async function paymentMockHandler(req, res, next) {
  try {
    if (paymentClient.mode() !== 'mock') {
      return res.status(404).json({
        error: { code: 'NOT_FOUND', message: 'Маршрут не найден' },
      });
    }
    const order = await Order.findByPk(req.query.orderId);
    if (!order) {
      return res.status(404).json({
        error: { code: 'NOT_FOUND', message: 'Заказ не найден' },
      });
    }
    const payment = await Payment.findOne({
      where: { orderId: order.id, status: 'PENDING' },
      order: [['createdAt', 'DESC']],
    });
    if (payment) {
      await markPaymentSucceeded(payment, order);
    }
    return res.redirect(302, `/payment/return?orderId=${order.id}`);
  } catch (error) {
    return next(error);
  }
}

module.exports = router;
module.exports.paymentMockHandler = paymentMockHandler;
module.exports.refundPaidOrder = refundPaidOrder;
module.exports.markPaymentSucceeded = markPaymentSucceeded;
module.exports.markPaymentFailed = markPaymentFailed;
