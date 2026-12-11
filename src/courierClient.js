const { randomUUID } = require('crypto');

const BASE_URL = (process.env.COURIER_BASE_URL).replace(/\/+$/, '');
const TIMEOUT_MS = 10000;

function getToken() {
  return process.env.COURIER_SERVICE_TOKEN || process.env.X_SERVICE_TOKEN || '';
}

function makeError(status, code, message) {
  const error = new Error(message || 'Ошибка Courier Service');
  error.status = status;
  error.code = code || 'COURIER_ERROR';
  return error;
}

async function request(path, body) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Service-Token': getToken(),
        'X-Request-Id': randomUUID(),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (error) {
    if (error.name === 'AbortError') {
      throw makeError(502, 'COURIER_TIMEOUT', 'Courier Service не ответил вовремя');
    }
    throw makeError(502, 'COURIER_UNAVAILABLE', 'Courier Service недоступен');
  } finally {
    clearTimeout(timer);
  }

  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (error) {
    data = null;
  }

  if (!response.ok) {
    const code = data && data.error && data.error.code ? data.error.code : 'COURIER_ERROR';
    const message = data && data.error && data.error.message
      ? data.error.message
      : `Courier Service вернул ${response.status}`;
    throw makeError(response.status || 502, code, message);
  }

  return data || {};
}

function createDelivery(order) {
  const payload = {
    orderId: order.id,
    pickupAddress: order.pickupAddress,
    deliveryAddress: order.deliveryAddress,
    deliveryLatitude: Number(order.deliveryLatitude),
    deliveryLongitude: Number(order.deliveryLongitude),
  };
  if (order.pickupLatitude !== null && order.pickupLatitude !== undefined) {
    payload.pickupLatitude = Number(order.pickupLatitude);
  }
  if (order.pickupLongitude !== null && order.pickupLongitude !== undefined) {
    payload.pickupLongitude = Number(order.pickupLongitude);
  }
  return request('/api/v1/webhooks/order-ready', {
    eventId: randomUUID(),
    eventType: 'OrderReady',
    occurredAt: new Date().toISOString(),
    payload,
  });
}

function cancelDelivery(order, reason) {
  const payload = {
    orderId: order.id,
    reason: reason || 'Заказ отменён в Order Service',
    cancelledAt: new Date().toISOString(),
  };
  return request('/api/v1/webhooks/order-cancelled', {
    eventId: randomUUID(),
    eventType: 'OrderCancelled',
    occurredAt: new Date().toISOString(),
    payload,
  });
}

module.exports = { createDelivery, cancelDelivery, BASE_URL };
