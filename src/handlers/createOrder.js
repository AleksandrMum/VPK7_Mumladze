const {
  Restaurant,
  Order,
  OrderItem,
  sequelize,
} = require('../database');
const {
  asyncHandler,
  fail,
  isNonEmptyString,
  parseCoordinate,
  formatMoney,
  toKopecks,
} = require('../utils');

module.exports = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const details = [];

  if (!isNonEmptyString(body.restaurantId, 64)) {
    details.push({ field: 'restaurantId', message: 'Обязательное поле' });
  }
  if (!isNonEmptyString(body.deliveryAddress, 300)) {
    details.push({ field: 'deliveryAddress', message: 'Обязательное поле, до 300 символов' });
  }
  const deliveryLatitude = parseCoordinate(body.deliveryLatitude, -90, 90);
  const deliveryLongitude = parseCoordinate(body.deliveryLongitude, -180, 180);
  if (deliveryLatitude === null) {
    details.push({ field: 'deliveryLatitude', message: 'Число от -90 до 90' });
  }
  if (deliveryLongitude === null) {
    details.push({ field: 'deliveryLongitude', message: 'Число от -180 до 180' });
  }
  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 50) {
    details.push({ field: 'items', message: 'Передайте от 1 до 50 позиций' });
  }

  const items = [];
  if (Array.isArray(body.items)) {
    body.items.forEach((item, index) => {
      const name = item && item.name;
      const quantity = item && item.quantity;
      const price = item && toKopecks(item.price);
      if (!isNonEmptyString(name, 200)) {
        details.push({ field: `items[${index}].name`, message: 'Обязательное поле, до 200 символов' });
      }
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000) {
        details.push({ field: `items[${index}].quantity`, message: 'Целое число от 1 до 1000' });
      }
      if (price === null) {
        details.push({ field: `items[${index}].price`, message: 'Сумма в рублях, до 2 знаков после точки' });
      }
      if (isNonEmptyString(name, 200) && Number.isInteger(quantity) && quantity > 0 && price !== null) {
        items.push({ name: name.trim(), quantity, price });
      }
    });
  }

  if (details.length) {
    return fail(res, 422, 'VALIDATION_ERROR', 'Некорректные входные данные', details);
  }

  const restaurant = await Restaurant.findByPk(body.restaurantId);
  if (!restaurant) {
    return fail(res, 404, 'RESTAURANT_NOT_FOUND', 'Ресторан не найден');
  }

  const totalPrice = items.reduce((sum, item) => sum + item.price * item.quantity, 0);

  const order = await sequelize.transaction(async (t) => {
    const created = await Order.create({
      customerId: req.user.id,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      pickupAddress: restaurant.address,
      pickupLatitude: restaurant.latitude,
      pickupLongitude: restaurant.longitude,
      deliveryAddress: body.deliveryAddress.trim(),
      deliveryLatitude,
      deliveryLongitude,
      totalPrice,
      status: 'CREATED',
    }, { transaction: t });
    await OrderItem.bulkCreate(
      items.map((item) => ({ ...item, orderId: created.id })),
      { transaction: t },
    );
    return created;
  });

  return res.status(201).json({
    id: order.id,
    status: order.status,
    totalPrice: formatMoney(order.totalPrice),
  });
});
