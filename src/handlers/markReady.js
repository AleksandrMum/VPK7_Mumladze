const { Order } = require('../database');
const { asyncHandler, fail } = require('../utils');
const { getStaffRestaurant, transition } = require('../orderService');
const courierClient = require('../courierClient');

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

  if (order.status === 'COOKING') {
    await transition(order, 'READY');
  } else if (!(order.status === 'READY' && !order.deliveryId)) {
    return fail(res, 409, 'STATUS_TRANSITION_NOT_ALLOWED', `Заказ в статусе ${order.status} нельзя передать в доставку`);
  }

  try {
    const delivery = await courierClient.createDelivery(order);
    order.deliveryId = delivery.deliveryId || order.deliveryId;
    order.status = 'DELIVERY_REQUESTED';
    await order.save();
    return res.json({
      id: order.id,
      status: order.status,
      deliveryId: order.deliveryId,
      deliveryStatus: delivery.status || null,
    });
  } catch (error) {
    console.error(`Доставка для заказа ${order.id} не создана: ${error.message}`);
    return fail(res, 502, error.code || 'COURIER_UNAVAILABLE', 'Courier Service недоступен, повторите запрос');
  }
});
