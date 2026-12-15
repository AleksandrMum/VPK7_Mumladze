const { Restaurant } = require('../database');
const {
  asyncHandler,
  fail,
  isNonEmptyString,
  parseCoordinate,
  serializeRestaurant,
} = require('../utils');
const { getStaffRestaurant } = require('../orderService');

module.exports = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const details = [];

  if (!isNonEmptyString(body.name, 200)) {
    details.push({ field: 'name', message: 'Обязательное поле, до 200 символов' });
  }
  if (!isNonEmptyString(body.address, 300)) {
    details.push({ field: 'address', message: 'Обязательное поле, до 300 символов' });
  }

  let latitude = null;
  if (body.latitude !== undefined && body.latitude !== null && body.latitude !== '') {
    latitude = parseCoordinate(body.latitude, -90, 90);
    if (latitude === null) details.push({ field: 'latitude', message: 'Число от -90 до 90' });
  }
  let longitude = null;
  if (body.longitude !== undefined && body.longitude !== null && body.longitude !== '') {
    longitude = parseCoordinate(body.longitude, -180, 180);
    if (longitude === null) details.push({ field: 'longitude', message: 'Число от -180 до 180' });
  }
  if (details.length) {
    return fail(res, 422, 'VALIDATION_ERROR', 'Некорректные входные данные', details);
  }

  const existing = await getStaffRestaurant(req.user.id);
  if (existing) {
    return fail(res, 409, 'RESTAURANT_ALREADY_EXISTS', 'У сотрудника уже есть ресторан');
  }

  let restaurant;
  try {
    restaurant = await Restaurant.create({
      name: body.name.trim(),
      address: body.address.trim(),
      latitude,
      longitude,
      ownerUserId: req.user.id,
    });
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') {
      return fail(res, 409, 'RESTAURANT_ALREADY_EXISTS', 'Ресторан с таким названием уже существует');
    }
    throw error;
  }

  return res.status(201).json(serializeRestaurant(restaurant));
});
