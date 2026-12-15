const { Restaurant } = require('../database');
const { asyncHandler, serializeRestaurant } = require('../utils');

module.exports = asyncHandler(async (req, res) => {
  const restaurants = await Restaurant.findAll({ order: [['name', 'ASC']] });
  return res.json({ items: restaurants.map(serializeRestaurant) });
});
