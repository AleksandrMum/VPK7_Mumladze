const { Restaurant, Payment, sequelize, canTransition } = require('./database');
const paymentClient = require('./paymentClient');

async function getStaffRestaurant(userId) {
  return Restaurant.findOne({ where: { ownerUserId: userId } });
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

module.exports = {
  getStaffRestaurant,
  transition,
  refundPaidOrder,
  markPaymentSucceeded,
  markPaymentFailed,
  syncOrderPayment,
};
