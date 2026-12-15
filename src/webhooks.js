const crypto = require('crypto');
const express = require('express');
const { Order, Payment, ProcessedEvent, sequelize } = require('./database');
const paymentClient = require('./paymentClient');
const {
  refundPaidOrder,
  markPaymentSucceeded,
  markPaymentFailed,
} = require('./routes');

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

router.post('/yookassa', asyncHandler(async (req, res) => {
  const body = req.body || {};
  try {
    if (!body.event || !body.object || typeof body.object.id !== 'string') {
      return res.json({ status: 'ignored', reason: 'INVALID_NOTIFICATION' });
    }

    if (body.event === 'refund.succeeded') {
      const payment = await Payment.findOne({ where: { refundId: body.object.id } });
      if (!payment) {
        return res.json({ status: 'ignored', reason: 'REFUND_NOT_FOUND' });
      }
      await payment.update({ refundStatus: 'SUCCEEDED' });
      return res.json({ status: 'processed', eventType: body.event });
    }

    if (!['payment.succeeded', 'payment.canceled'].includes(body.event)) {
      return res.json({ status: 'ignored', reason: 'EVENT_NOT_SUPPORTED' });
    }

    const payment = await Payment.findOne({ where: { externalPaymentId: body.object.id } });
    if (!payment) {
      return res.json({ status: 'ignored', reason: 'PAYMENT_NOT_FOUND' });
    }
    const order = await Order.findByPk(payment.orderId);
    if (!order) {
      return res.json({ status: 'ignored', reason: 'ORDER_NOT_FOUND' });
    }

    const verified = await paymentClient.getPayment(payment.externalPaymentId);
    if (verified.amount !== null) {
      const verifiedKopecks = Math.round(Number(verified.amount) * 100);
      if (verifiedKopecks !== payment.amount) {
        console.error(`Сумма платежа ${payment.id} не совпадает с заказом ${order.id}`);
        return res.json({ status: 'ignored', reason: 'AMOUNT_MISMATCH' });
      }
    }

    if (verified.status === 'succeeded') {
      await markPaymentSucceeded(payment, order);
      if (order.status === 'CANCELLED') {
        await refundPaidOrder(order.id);
      }
    } else if (verified.status === 'canceled') {
      await markPaymentFailed(payment, order);
    } else {
      return res.json({ status: 'ignored', reason: 'PAYMENT_NOT_FINAL' });
    }

    return res.json({
      status: 'processed',
      eventType: body.event,
      orderStatus: order.status,
    });
  } catch (error) {
    console.error(`Уведомление ЮKassa не обработано: ${error.message}`);
    return res.json({ status: 'ignored', reason: 'PROCESSING_ERROR' });
  }
}));

module.exports = router;
