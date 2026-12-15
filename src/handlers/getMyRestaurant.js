const { asyncHandler, fail, serializeRestaurant } = require('../utils');
const { getStaffRestaurant } = require('../orderService');

module.exports = asyncHandler(async (req, res) => {
  const restaurant = await getStaffRestaurant(req.user.id);
  if (!restaurant) {
    return fail(res, 404, 'RESTAURANT_NOT_FOUND', 'Ресторан не найден');
  }
  return res.json(serializeRestaurant(restaurant));
});
