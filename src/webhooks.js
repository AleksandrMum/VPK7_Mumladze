const crypto = require('crypto');
const express = require('express');
const { Order, ProcessedEvent, sequelize } = require('./models');
const { refundPaidOrder } = require('./routes');

const router = express.Router();

function asyncHandler(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function fail(res, status, code, message) {
  return res.status(status).json({ error: { code, message } });
}

function checkServiceToken(req, res) {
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

function isNonEmptyString(value, maxLength) {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= maxLength;
}

const KNOWN_EVENTS = [
  'CourierAssigned',
  'DeliveryPickedUp',
  'DeliveryStarted',
  'DeliveryCompleted',
  'DeliveryCancelled',
];

function applyEvent(order, eventType, payload) {
  if (isNonEmptyString(payload.deliveryId, 64)) order.deliveryId = payload.deliveryId;
  if (isNonEmptyString(payload.courierId, 64)) order.courierId = payload.courierId;

  if (eventType === 'CourierAssigned') {
    if (order.status === 'DELIVERY_REQUESTED') order.status = 'DELIVERING';
    return;
  }
  if (eventType === 'DeliveryCompleted') {
    if (['DELIVERY_REQUESTED', 'DELIVERING'].includes(order.status)) {
      order.status = 'DELIVERED';
    }
    return;
  }
  if (eventType === 'DeliveryCancelled') {
    if (['DELIVERY_REQUESTED', 'DELIVERING'].includes(order.status)) {
      order.status = 'CANCELLED';
    }
  }
}

router.post('/courier', asyncHandler(async (req, res) => {
  if (!checkServiceToken(req, res)) return undefined;

  const body = req.body || {};
  if (
    !isNonEmptyString(body.eventId, 64)
    || !isNonEmptyString(body.eventType, 64)
    || !body.payload
    || !isNonEmptyString(body.payload.orderId, 64)
  ) {
    return fail(res, 400, 'VALIDATION_ERROR', 'Ожидается eventId, eventType и payload.orderId');
  }

  const { eventId, eventType, payload } = body;

  if (!KNOWN_EVENTS.includes(eventType)) {
    const [record, created] = await ProcessedEvent.findOrCreate({
      where: { eventId },
      defaults: { eventId, eventType },
    });
    return res.json({ status: created ? 'ignored' : 'duplicate', eventType: record.eventType });
  }

  const order = await Order.findByPk(payload.orderId);
  if (!order) {
    await ProcessedEvent.findOrCreate({
      where: { eventId },
      defaults: { eventId, eventType },
    });
    return res.json({ status: 'ignored', reason: 'ORDER_NOT_FOUND' });
  }

  let shouldRefund = false;
  let orderStatus = order.status;
  try {
    await sequelize.transaction(async (t) => {
      const fresh = await Order.findByPk(payload.orderId, { transaction: t });
      const previousStatus = fresh.status;
      applyEvent(fresh, eventType, payload);
      if (
        eventType === 'DeliveryCancelled'
        && fresh.status === 'CANCELLED'
        && previousStatus !== 'CANCELLED'
      ) {
        shouldRefund = true;
      }
      orderStatus = fresh.status;
      await fresh.save({ transaction: t });
      await ProcessedEvent.create(
        { eventId, eventType },
        { transaction: t },
      );
    });
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') {
      return res.json({ status: 'duplicate' });
    }
    throw error;
  }

  let refund = null;
  if (shouldRefund) {
    refund = await refundPaidOrder(order.id);
  }

  return res.json({
    status: 'processed',
    eventType,
    orderStatus,
    refund: refund ? refund.status : 'NOT_REQUIRED',
  });
}));

module.exports = router;
