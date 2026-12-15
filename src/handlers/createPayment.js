const { Order, Payment } = require('../database');
const { asyncHandler, fail } = require('../utils');
const paymentClient = require('../paymentClient');
const {
  markPaymentSucceeded,
  markPaymentFailed,
  syncOrderPayment,
} = require('../orderService');

module.exports = asyncHandler(async (req, res) => {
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
});
