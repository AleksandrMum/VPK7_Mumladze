const crypto = require('crypto');
const express = require('express');
const jwt = require('jsonwebtoken');
const {
  Order,
  OrderItem,
  Payment,
  sequelize,
  CANCELABLE_STATUSES,
  ORDER_STATUSES,
  canTransition,
  formatMoney,
  toKopecks,
} = require('./models');
const courierClient = require('./courierClient');
const paymentClient = require('./paymentClient');

const router = express.Router();

const ORDER_LIST_FIELDS = [
  'id',
  'status',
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

function serializeOrder(order, { detailed = false } = {}) {
  const plain = order.get({ plain: true });
  const result = {
    id: plain.id,
    status: plain.status,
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
    result.pickupLatitude = Number(plain.pickupLatitude);
    result.pickupLongitude = Number(plain.pickupLongitude);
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

function publicBaseUrl() {
  return (process.env.PUBLIC_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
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

function requireServiceToken(req, res) {
  const configured = process.env.X_SERVICE_TOKEN;
  const provided = req.get('X-Service-Token');
  if (!provided) {
    fail(res, 401, 'UNAUTHORIZED', 'Не передан X-Service-Token');
    return false;
  }
  if (!configured) {
    fail(res, 503, 'SERVICE_TOKEN_NOT_CONFIGURED', 'Токен сервиса не настроен');
    return false;
  }
  const a = Buffer.from(provided);
  const b = Buffer.from(configured);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    fail(res, 403, 'FORBIDDEN', 'Неверный X-Service-Token');
    return false;
  }
  return true;
}

function auth(req, res, next) {
  const header = req.get('Authorization') || '';
  const [, token] = header.split(' ');
  if (!token) {
    return fail(res, 401, 'UNAUTHORIZED', 'Требуется Authorization: Bearer <token>');
  }
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    req.customerId = payload.sub;
    return next();
  } catch (error) {
    return fail(res, 401, 'UNAUTHORIZED', 'Токен недействителен или истёк');
  }
}

router.post('/auth/login', (req, res) => {
  const { customerId, name } = req.body || {};
  if (!isNonEmptyString(customerId, 64)) {
    return fail(res, 422, 'VALIDATION_ERROR', 'customerId обязателен', [
      { field: 'customerId', message: 'Укажите строку длиной до 64 символов' },
    ]);
  }
  if (!process.env.JWT_SECRET) {
    return fail(res, 500, 'INTERNAL_ERROR', 'JWT_SECRET не настроен');
  }
  const token = jwt.sign(
    { sub: customerId.trim(), name: typeof name === 'string' ? name.slice(0, 100) : undefined },
    process.env.JWT_SECRET,
    { expiresIn: '12h' },
  );
  return res.json({ token, customerId: customerId.trim() });
});

router.post('/orders', auth, asyncHandler(async (req, res) => {
  const body = req.body || {};
  const details = [];

  if (!isNonEmptyString(body.restaurantName, 200)) {
    details.push({ field: 'restaurantName', message: 'Обязательное поле, до 200 символов' });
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

  const pickupAddress = isNonEmptyString(body.pickupAddress, 300)
    ? body.pickupAddress.trim()
    : (process.env.PICKUP_ADDRESS || '').trim();
  const pickupLatitude = parseCoordinate(
    body.pickupLatitude !== undefined ? body.pickupLatitude : process.env.PICKUP_LATITUDE,
    -90,
    90,
  );
  const pickupLongitude = parseCoordinate(
    body.pickupLongitude !== undefined ? body.pickupLongitude : process.env.PICKUP_LONGITUDE,
    -180,
    180,
  );
  if (!pickupAddress) {
    details.push({ field: 'pickupAddress', message: 'Не задан адрес ресторана' });
  }
  if (pickupLatitude === null) {
    details.push({ field: 'pickupLatitude', message: 'Число от -90 до 90' });
  }
  if (pickupLongitude === null) {
    details.push({ field: 'pickupLongitude', message: 'Число от -180 до 180' });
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

  const totalPrice = items.reduce((sum, item) => sum + item.price * item.quantity, 0);

  const order = await sequelize.transaction(async (t) => {
    const created = await Order.create({
      customerId: req.customerId,
      restaurantName: body.restaurantName.trim(),
      pickupAddress,
      pickupLatitude,
      pickupLongitude,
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

router.get('/orders', auth, asyncHandler(async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
  const where = { customerId: req.customerId };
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

router.get('/orders/:orderId', auth, asyncHandler(async (req, res) => {
  const order = await Order.findOne({
    where: { id: req.params.orderId, customerId: req.customerId },
    include: [{ model: OrderItem, as: 'items' }],
  });
  if (!order) {
    return fail(res, 404, 'NOT_FOUND', 'Заказ не найден');
  }
  await syncOrderPayment(order);
  return res.json(serializeOrder(order, { detailed: true }));
}));

router.post('/orders/:orderId/payment', auth, asyncHandler(async (req, res) => {
  const order = await Order.findOne({
    where: { id: req.params.orderId, customerId: req.customerId },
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

router.post('/orders/:orderId/cooking', asyncHandler(async (req, res) => {
  if (!requireServiceToken(req, res)) return undefined;
  const order = await Order.findByPk(req.params.orderId);
  if (!order) {
    return fail(res, 404, 'NOT_FOUND', 'Заказ не найден');
  }
  await transition(order, 'COOKING');
  return res.json({ id: order.id, status: order.status });
}));

router.post('/orders/:orderId/ready', asyncHandler(async (req, res) => {
  if (!requireServiceToken(req, res)) return undefined;
  const order = await Order.findByPk(req.params.orderId);
  if (!order) {
    return fail(res, 404, 'NOT_FOUND', 'Заказ не найден');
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

router.post('/orders/:orderId/cancel', auth, asyncHandler(async (req, res) => {
  const order = await Order.findOne({
    where: { id: req.params.orderId, customerId: req.customerId },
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
