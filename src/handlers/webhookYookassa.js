const { Order, Payment } = require('../database');
const { asyncHandler } = require('../utils');
const paymentClient = require('../paymentClient');
const {
  refundPaidOrder,
  markPaymentSucceeded,
  markPaymentFailed,
} = require('../orderService');

module.exports = asyncHandler(async (req, res) => {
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
});
