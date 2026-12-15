const express = require('express');
const webhookCourier = require('./handlers/webhookCourier');
const webhookYookassa = require('./handlers/webhookYookassa');

const router = express.Router();

router.post('/courier', webhookCourier);
router.post('/yookassa', webhookYookassa);

module.exports = router;
