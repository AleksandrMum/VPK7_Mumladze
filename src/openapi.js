module.exports = {
  openapi: '3.0.3',
  info: {
    title: 'FoodDelivery Order Service',
    version: '1.0.0',
    description: 'API оформления заказов, оплаты и доставки.',
  },
  servers: [{ url: '/' }],
  paths: {
    '/health': {
      get: {
        summary: 'Проверка работоспособности',
        responses: { 200: { description: 'Сервис работает' } },
      },
    },
  },
};
