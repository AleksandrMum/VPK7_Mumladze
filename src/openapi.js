const errorResponse = {
  description: 'Ошибка',
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/Error' },
    },
  },
};

const orderStatus = {
  type: 'string',
  enum: [
    'CREATED',
    'PAYMENT_PENDING',
    'PAID',
    'COOKING',
    'READY',
    'DELIVERY_REQUESTED',
    'DELIVERING',
    'DELIVERED',
    'CANCELLED',
    'PAYMENT_FAILED',
  ],
};

module.exports = {
  openapi: '3.0.3',
  info: {
    title: 'FoodDelivery Order Service',
    version: '1.0.0',
    description: 'API оформления заказов, оплаты и доставки. Деньги передаются строками вида "28.00".',
  },
  servers: [{ url: '/' }],
  tags: [
    { name: 'Auth', description: 'Вход заказчика' },
    { name: 'Orders', description: 'Заказы' },
    { name: 'Service', description: 'Служебные методы' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      serviceToken: { type: 'apiKey', in: 'header', name: 'X-Service-Token' },
    },
    schemas: {
      Error: {
        type: 'object',
        properties: {
          error: {
            type: 'object',
            properties: {
              code: { type: 'string' },
              message: { type: 'string' },
              details: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: { field: { type: 'string' }, message: { type: 'string' } },
                },
              },
            },
          },
        },
      },
      LoginRequest: {
        type: 'object',
        required: ['customerId'],
        properties: {
          customerId: { type: 'string', maxLength: 64, example: 'customer-1' },
          name: { type: 'string', maxLength: 100 },
        },
      },
      LoginResponse: {
        type: 'object',
        properties: {
          token: { type: 'string' },
          customerId: { type: 'string' },
        },
      },
      OrderItemInput: {
        type: 'object',
        required: ['name', 'quantity', 'price'],
        properties: {
          name: { type: 'string', example: 'Маргарита' },
          quantity: { type: 'integer', minimum: 1, example: 2 },
          price: { type: 'string', example: '12.50' },
        },
      },
      OrderCreate: {
        type: 'object',
        required: ['restaurantName', 'deliveryAddress', 'deliveryLatitude', 'deliveryLongitude', 'items'],
        properties: {
          restaurantName: { type: 'string', example: 'Pizza House' },
          deliveryAddress: { type: 'string', example: 'Берлин, Alexanderplatz 1' },
          deliveryLatitude: { type: 'number', example: 52.5219 },
          deliveryLongitude: { type: 'number', example: 13.4132 },
          pickupAddress: { type: 'string', example: 'ул. Петровская, 99' },
          pickupLatitude: { type: 'number', example: 47.218 },
          pickupLongitude: { type: 'number', example: 38.922 },
          items: {
            type: 'array',
            items: { $ref: '#/components/schemas/OrderItemInput' },
          },
        },
      },
      OrderCreated: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          status: orderStatus,
          totalPrice: { type: 'string', example: '28.00' },
        },
      },
      OrderItem: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          name: { type: 'string' },
          quantity: { type: 'integer' },
          price: { type: 'string' },
        },
      },
      Order: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          status: orderStatus,
          restaurantName: { type: 'string' },
          deliveryAddress: { type: 'string' },
          totalPrice: { type: 'string' },
          courierId: { type: 'string', nullable: true },
          deliveryId: { type: 'string', nullable: true },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      OrderDetailed: {
        allOf: [
          { $ref: '#/components/schemas/Order' },
          {
            type: 'object',
            properties: {
              pickupAddress: { type: 'string' },
              pickupLatitude: { type: 'number' },
              pickupLongitude: { type: 'number' },
              deliveryLatitude: { type: 'number' },
              deliveryLongitude: { type: 'number' },
              items: { type: 'array', items: { $ref: '#/components/schemas/OrderItem' } },
            },
          },
        ],
      },
      OrderList: {
        type: 'object',
        properties: {
          items: { type: 'array', items: { $ref: '#/components/schemas/Order' } },
          total: { type: 'integer' },
          page: { type: 'integer' },
          limit: { type: 'integer' },
        },
      },
      PaymentInit: {
        type: 'object',
        properties: {
          orderId: { type: 'string', format: 'uuid' },
          status: orderStatus,
          paymentId: { type: 'string', nullable: true },
          confirmationUrl: { type: 'string', nullable: true },
        },
      },
      WebhookEvent: {
        type: 'object',
        required: ['eventId', 'eventType', 'payload'],
        properties: {
          eventId: { type: 'string', format: 'uuid' },
          eventType: {
            type: 'string',
            enum: ['CourierAssigned', 'DeliveryPickedUp', 'DeliveryStarted', 'DeliveryCompleted', 'DeliveryCancelled'],
          },
          occurredAt: { type: 'string', format: 'date-time' },
          payload: { type: 'object', additionalProperties: true },
        },
      },
    },
  },
  paths: {
    '/health': {
      get: {
        summary: 'Проверка работоспособности',
        responses: { 200: { description: 'Сервис работает' } },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Демо-вход заказчика',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/LoginRequest' } } },
        },
        responses: {
          200: {
            description: 'Токен выдан',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/LoginResponse' } } },
          },
          422: errorResponse,
        },
      },
    },
    '/api/orders': {
      post: {
        tags: ['Orders'],
        summary: 'Создать заказ',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/OrderCreate' } } },
        },
        responses: {
          201: {
            description: 'Заказ создан',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/OrderCreated' } } },
          },
          401: errorResponse,
          422: errorResponse,
        },
      },
      get: {
        tags: ['Orders'],
        summary: 'Список заказов заказчика',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'status', in: 'query', schema: orderStatus },
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 } },
        ],
        responses: {
          200: {
            description: 'Список заказов',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/OrderList' } } },
          },
          401: errorResponse,
          422: errorResponse,
        },
      },
    },
    '/api/orders/{orderId}': {
      get: {
        tags: ['Orders'],
        summary: 'Получить заказ',
        description: 'Если заказ в PAYMENT_PENDING, статус платежа проверяется в ЮKassa и заказ обновляется.',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'orderId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: {
            description: 'Заказ',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/OrderDetailed' } } },
          },
          401: errorResponse,
          404: errorResponse,
        },
      },
    },
    '/api/orders/{orderId}/cooking': {
      post: {
        tags: ['Service'],
        summary: 'Перевести заказ в COOKING',
        security: [{ serviceToken: [] }],
        parameters: [{ name: 'orderId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Статус обновлён' },
          401: errorResponse,
          403: errorResponse,
          404: errorResponse,
          409: errorResponse,
        },
      },
    },
    '/api/orders/{orderId}/ready': {
      post: {
        tags: ['Service'],
        summary: 'Перевести заказ в READY',
        security: [{ serviceToken: [] }],
        parameters: [{ name: 'orderId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Статус обновлён' },
          401: errorResponse,
          403: errorResponse,
          404: errorResponse,
          409: errorResponse,
        },
      },
    },
    '/api/orders/{orderId}/cancel': {
      post: {
        tags: ['Orders'],
        summary: 'Отменить заказ',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'orderId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Заказ отменён' },
          401: errorResponse,
          404: errorResponse,
          409: errorResponse,
        },
      },
    },
    '/api/orders/{orderId}/payment': {
      post: {
        tags: ['Orders'],
        summary: 'Создать платёж',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'orderId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: {
            description: 'Платёж создан',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/PaymentInit' } } },
          },
          401: errorResponse,
          404: errorResponse,
          409: errorResponse,
          502: errorResponse,
        },
      },
    },
    '/payment/mock': {
      get: {
        tags: ['Orders'],
        summary: 'Завершение оплаты в режиме mock',
        parameters: [{ name: 'orderId', in: 'query', required: true, schema: { type: 'string' } }],
        responses: {
          302: { description: 'Перенаправление на /payment/return' },
          404: errorResponse,
        },
      },
    },
    '/api/webhooks/courier': {
      post: {
        tags: ['Service'],
        summary: 'Входящие события Courier Service',
        security: [{ serviceToken: [] }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/WebhookEvent' } } },
        },
        responses: {
          200: { description: 'Событие обработано или повторено' },
          400: errorResponse,
          401: errorResponse,
          403: errorResponse,
        },
      },
    },
    '/api/webhooks/yookassa': {
      post: {
        tags: ['Service'],
        summary: 'Уведомления ЮKassa',
        description: 'Статус проверяется через GET /v3/payments/{id}. Всегда отвечает 200.',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } },
        },
        responses: {
          200: { description: 'Уведомление обработано или проигнорировано' },
        },
      },
    },
  },
};
