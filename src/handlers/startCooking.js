const { Order } = require('../database');
const { asyncHandler, fail } = require('../utils');
const { getStaffRestaurant, transition } = require('../orderService');

module.exports = asyncHandler(async (req, res) => {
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
});
