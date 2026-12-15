const { Order, ORDER_STATUSES } = require('../database');
const { asyncHandler, fail, serializeOrder } = require('../utils');

const ORDER_LIST_FIELDS = [
  'id',
  'status',
  'restaurantId',
  'restaurantName',
  'deliveryAddress',
  'totalPrice',
  'courierId',
  'deliveryId',
  'createdAt',
];

module.exports = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
  const where = { customerId: req.user.id };
  if (req.query.status !== undefined) {
    if (!ORDER_STATUSES.includes(req.query.status)) {
      return fail(res, 422, 'VALIDATION_ERROR', 'Некорректный status');
    }
    where.status = req.query.status;
  }

  const { rows, count } = await Order.findAndCountAll({
    where,
    attributes: ORDER_LIST_FIELDS,
    order: [['createdAt', 'DESC']],
    limit,
    offset: (page - 1) * limit,
  });

  return res.json({
    items: rows.map((order) => serializeOrder(order)),
    total: count,
    page,
    limit,
  });
});
