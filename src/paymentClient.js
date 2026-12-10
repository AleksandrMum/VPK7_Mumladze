const { randomUUID } = require('crypto');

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

async function createPaymentMock(order) {
  const externalPaymentId = `mock-${randomUUID()}`;
  return {
    externalPaymentId,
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

async function createPayment(order) {
  if (mode() === 'mock') return createPaymentMock(order);
  throw makeError(500, 'PAYMENT_MODE_UNSUPPORTED', 'Режим yookassa ещё не подключён');
}

async function getPayment(externalPaymentId) {
  if (mode() === 'mock') return getPaymentMock(externalPaymentId);
  throw makeError(500, 'PAYMENT_MODE_UNSUPPORTED', 'Режим yookassa ещё не подключён');
}

async function refund(externalPaymentId, amount) {
  if (mode() === 'mock') return refundMock(externalPaymentId, amount);
  throw makeError(500, 'PAYMENT_MODE_UNSUPPORTED', 'Режим yookassa ещё не подключён');
}

module.exports = { createPayment, getPayment, refund, mode, publicBaseUrl };
