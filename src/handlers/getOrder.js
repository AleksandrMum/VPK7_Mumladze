const { Order, OrderItem } = require('../database');
const { asyncHandler, fail, serializeOrder } = require('../utils');
const { syncOrderPayment } = require('../orderService');

module.exports = asyncHandler(async (req, res) => {
  const order = await Order.findOne({
    where: { id: req.params.orderId, customerId: req.user.id },
    include: [{ model: OrderItem, as: 'items' }],
  });
  if (!order) {
    return fail(res, 404, 'NOT_FOUND', 'Заказ не найден');
  }
  await syncOrderPayment(order);
  return res.json(serializeOrder(order, { detailed: true }));
});
