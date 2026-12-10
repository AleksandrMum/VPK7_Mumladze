const { randomUUID } = require('crypto');

const API_URL = 'https://api.yookassa.ru/v3';
const TIMEOUT_MS = 15000;

function mode() {
  return process.env.PAYMENT_MODE === 'yookassa' ? 'yookassa' : 'mock';
}

function publicBaseUrl() {
  return (process.env.PUBLIC_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
}

function makeError(status, code, message) {
  const error = new Error(message || 'Ошибка платёжного провайдера');
  error.status = status;
  error.code = code || 'PAYMENT_PROVIDER_ERROR';
  return error;
}

function formatMoney(kopecks) {
  return (Number(kopecks) / 100).toFixed(2);
}

function authHeader() {
  const shopId = process.env.YOOKASSA_SHOP_ID;
  const secret = process.env.YOOKASSA_SECRET_KEY;
  if (!shopId || !secret) {
    throw makeError(500, 'PAYMENT_CONFIG_ERROR', 'Не заданы ключи ЮKassa');
  }
  return `Basic ${Buffer.from(`${shopId}:${secret}`).toString('base64')}`;
}

async function providerRequest(path, { method = 'GET', body } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const headers = {
    Authorization: authHeader(),
    'Content-Type': 'application/json',
  };
  if (method === 'POST') headers['Idempotence-Key'] = randomUUID();

  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (error) {
    if (error.name === 'AbortError') {
      throw makeError(502, 'PAYMENT_TIMEOUT', 'ЮKassa не ответила вовремя');
    }
    if (error.status) throw error;
    throw makeError(502, 'PAYMENT_UNAVAILABLE', 'ЮKassa недоступна');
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
    const message = data && (data.description || data.code)
      ? data.description || data.code
      : `ЮKassa вернула ${response.status}`;
    throw makeError(502, 'PAYMENT_PROVIDER_ERROR', message);
  }

  return data || {};
}

async function createPaymentMock(order) {
  return {
    externalPaymentId: `mock-${randomUUID()}`,
    status: 'pending',
    confirmationUrl: `/payment/mock?orderId=${order.id}`,
  };
}

async function getPaymentMock() {
  return { status: 'pending', amount: null };
}

async function refundMock() {
  return { refundId: `mock-refund-${randomUUID()}`, status: 'succeeded' };
}

async function createPaymentYooKassa(order) {
  const data = await providerRequest('/payments', {
    method: 'POST',
    body: {
      amount: { value: formatMoney(order.totalPrice), currency: 'RUB' },
      capture: true,
      confirmation: {
        type: 'redirect',
        return_url: `${publicBaseUrl()}/payment/return?orderId=${order.id}`,
      },
      description: `Заказ ${order.id}`.slice(0, 128),
      metadata: { orderId: order.id },
    },
  });
  return {
    externalPaymentId: data.id,
    status: data.status,
    confirmationUrl: data.confirmation ? data.confirmation.confirmation_url : null,
  };
}

async function getPaymentYooKassa(externalPaymentId) {
  const data = await providerRequest(`/payments/${encodeURIComponent(externalPaymentId)}`);
  return {
    status: data.status,
    amount: data.amount ? Number(data.amount.value) : null,
    paid: Boolean(data.paid),
  };
}

async function refundYooKassa(externalPaymentId, amount) {
  const data = await providerRequest('/refunds', {
    method: 'POST',
    body: {
      amount: { value: formatMoney(amount), currency: 'RUB' },
      payment_id: externalPaymentId,
    },
  });
  return { refundId: data.id, status: data.status };
}

function createPayment(order) {
  return mode() === 'yookassa' ? createPaymentYooKassa(order) : createPaymentMock(order);
}

function getPayment(externalPaymentId) {
  return mode() === 'yookassa' ? getPaymentYooKassa(externalPaymentId) : getPaymentMock();
}

function refund(externalPaymentId, amount) {
  return mode() === 'yookassa' ? refundYooKassa(externalPaymentId, amount) : refundMock();
}

module.exports = {
  createPayment,
  getPayment,
  refund,
  mode,
  publicBaseUrl,
};
