const { Order, OrderItem, ORDER_STATUSES } = require('../database');
const { asyncHandler, fail, serializeOrder } = require('../utils');
const { getStaffRestaurant } = require('../orderService');

module.exports = asyncHandler(async (req, res) => {
  const restaurant = await getStaffRestaurant(req.user.id);
  if (!restaurant) {
    return fail(res, 404, 'RESTAURANT_NOT_FOUND', 'Ресторан не найден');
  }

  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
  const where = { restaurantId: restaurant.id };
  if (req.query.status !== undefined) {
    if (!ORDER_STATUSES.includes(req.query.status)) {
      return fail(res, 422, 'VALIDATION_ERROR', 'Некорректный status');
    }
    where.status = req.query.status;
  }

  const { rows, count } = await Order.findAndCountAll({
    where,
    include: [{ model: OrderItem, as: 'items' }],
    order: [['createdAt', 'DESC']],
    limit,
    offset: (page - 1) * limit,
  });

  return res.json({
    items: rows.map((order) => serializeOrder(order, { detailed: true })),
    total: count,
    page,
    limit,
  });
});
