const express = require('express');
const { auth, requireRole } = require('./auth');
const register = require('./handlers/register');
const login = require('./handlers/login');
const createRestaurant = require('./handlers/createRestaurant');
const listRestaurants = require('./handlers/listRestaurants');
const getMyRestaurant = require('./handlers/getMyRestaurant');
const createOrder = require('./handlers/createOrder');
const listOrders = require('./handlers/listOrders');
const getOrder = require('./handlers/getOrder');
const listStaffOrders = require('./handlers/listStaffOrders');
const createPayment = require('./handlers/createPayment');
const startCooking = require('./handlers/startCooking');
const markReady = require('./handlers/markReady');
const cancelOrder = require('./handlers/cancelOrder');

const router = express.Router();

router.post('/auth/register', register);
router.post('/auth/login', login);

router.post('/restaurants', auth, requireRole('STAFF'), createRestaurant);
router.get('/restaurants', auth, listRestaurants);
router.get('/restaurants/me', auth, requireRole('STAFF'), getMyRestaurant);

router.post('/orders', auth, requireRole('CUSTOMER'), createOrder);
router.get('/orders', auth, requireRole('CUSTOMER'), listOrders);
router.get('/orders/:orderId', auth, requireRole('CUSTOMER'), getOrder);
router.get('/staff/orders', auth, requireRole('STAFF'), listStaffOrders);
router.post('/orders/:orderId/payment', auth, requireRole('CUSTOMER'), createPayment);
router.post('/orders/:orderId/cooking', auth, requireRole('STAFF'), startCooking);
router.post('/orders/:orderId/ready', auth, requireRole('STAFF'), markReady);
router.post('/orders/:orderId/cancel', auth, requireRole('CUSTOMER'), cancelOrder);

module.exports = router;
