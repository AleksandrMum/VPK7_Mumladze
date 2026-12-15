const { Order, Payment } = require('../database');
const { asyncHandler, fail } = require('../utils');
const paymentClient = require('../paymentClient');
const { markPaymentSucceeded } = require('../orderService');

module.exports = asyncHandler(async (req, res) => {
  if (paymentClient.mode() !== 'mock') {
    return fail(res, 404, 'NOT_FOUND', 'Маршрут не найден');
  }
  const order = await Order.findByPk(req.query.orderId);
  if (!order) {
    return fail(res, 404, 'NOT_FOUND', 'Заказ не найден');
  }
  const payment = await Payment.findOne({
    where: { orderId: order.id, status: 'PENDING' },
    order: [['createdAt', 'DESC']],
  });
  if (payment) {
    await markPaymentSucceeded(payment, order);
  }
  return res.redirect(302, `/payment/return?orderId=${order.id}`);
});
