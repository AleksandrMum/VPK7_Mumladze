function asyncHandler(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function fail(res, status, code, message, details) {
  const error = { code, message };
  if (details) error.details = details;
  return res.status(status).json({ error });
}

function isNonEmptyString(value, maxLength = 300) {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= maxLength;
}

function parseCoordinate(value, min, max) {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof number !== 'number' || !Number.isFinite(number) || number < min || number > max) {
    return null;
  }
  return number;
}

function makeError(status, code, message) {
  const error = new Error(message || 'Ошибка сервиса');
  error.status = status;
  error.code = code || 'SERVICE_ERROR';
  return error;
}

function toKopecks(value) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) return null;
    const kopecks = Math.round(value * 100);
    if (Math.abs(value * 100 - kopecks) > 1e-6) return null;
    return kopecks;
  }
  if (typeof value === 'string' && /^\d+(\.\d{1,2})?$/.test(value.trim())) {
    const [rubles, cents = ''] = value.trim().split('.');
    return Number(rubles) * 100 + Number(cents.padEnd(2, '0'));
  }
  return null;
}

function formatMoney(kopecks) {
  return (Number(kopecks) / 100).toFixed(2);
}

function serializeUser(user) {
  return {
    id: user.id,
    login: user.login,
    role: user.role,
    createdAt: user.createdAt,
  };
}

function serializeRestaurant(restaurant) {
  return {
    id: restaurant.id,
    name: restaurant.name,
    address: restaurant.address,
    latitude: restaurant.latitude === null || restaurant.latitude === undefined
      ? null
      : Number(restaurant.latitude),
    longitude: restaurant.longitude === null || restaurant.longitude === undefined
      ? null
      : Number(restaurant.longitude),
  };
}

function serializeOrder(order, { detailed = false } = {}) {
  const plain = order.get({ plain: true });
  const result = {
    id: plain.id,
    status: plain.status,
    restaurantId: plain.restaurantId,
    restaurantName: plain.restaurantName,
    deliveryAddress: plain.deliveryAddress,
    totalPrice: formatMoney(plain.totalPrice),
    courierId: plain.courierId,
    deliveryId: plain.deliveryId,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  };
  if (detailed) {
    result.deliveryLatitude = Number(plain.deliveryLatitude);
    result.deliveryLongitude = Number(plain.deliveryLongitude);
    result.pickupAddress = plain.pickupAddress;
    result.pickupLatitude = plain.pickupLatitude === null || plain.pickupLatitude === undefined
      ? null
      : Number(plain.pickupLatitude);
    result.pickupLongitude = plain.pickupLongitude === null || plain.pickupLongitude === undefined
      ? null
      : Number(plain.pickupLongitude);
    result.items = (plain.items || []).map((item) => ({
      id: item.id,
      name: item.name,
      quantity: item.quantity,
      price: formatMoney(item.price),
    }));
  }
  return result;
}

module.exports = {
  asyncHandler,
  fail,
  isNonEmptyString,
  parseCoordinate,
  makeError,
  toKopecks,
  formatMoney,
  serializeUser,
  serializeRestaurant,
  serializeOrder,
};
