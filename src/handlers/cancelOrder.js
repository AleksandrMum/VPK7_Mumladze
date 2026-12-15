const { Order, Payment, CANCELABLE_STATUSES } = require('../database');
const { asyncHandler, fail } = require('../utils');
const { syncOrderPayment, transition, refundPaidOrder } = require('../orderService');
const courierClient = require('../courierClient');

module.exports = asyncHandler(async (req, res) => {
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
});
