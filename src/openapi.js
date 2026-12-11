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

const role = { type: 'string', enum: ['CUSTOMER', 'STAFF'] };

module.exports = {
  openapi: '3.0.3',
  info: {
    title: 'FoodDelivery Order Service',
    version: '2.0.0',
    description: 'Заказы, пользователи, рестораны, оплата и доставка. Деньги передаются строками вида "28.00".',
  },
  servers: [{ url: '/' }],
  tags: [
    { name: 'Auth', description: 'Регистрация и вход' },
    { name: 'Restaurants', description: 'Рестораны' },
    { name: 'Orders', description: 'Заказы клиента' },
    { name: 'Staff', description: 'Методы сотрудника ресторана' },
    { name: 'Service', description: 'Служебные методы и webhook-и' },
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
      User: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          login: { type: 'string', example: 'customer-1' },
          role,
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      RegisterRequest: {
        type: 'object',
        required: ['login', 'password', 'role'],
        properties: {
          login: { type: 'string', pattern: '^[A-Za-z0-9._-]{3,32}$', example: 'customer-1' },
          password: { type: 'string', minLength: 6, maxLength: 72, example: 'secret123' },
          role,
        },
      },
      LoginRequest: {
        type: 'object',
        required: ['login', 'password'],
        properties: {
          login: { type: 'string', example: 'customer-1' },
          password: { type: 'string', example: 'secret123' },
        },
      },
      AuthResponse: {
        type: 'object',
        properties: {
          token: { type: 'string' },
          user: { $ref: '#/components/schemas/User' },
        },
      },
      Restaurant: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          name: { type: 'string', example: 'Pizza House' },
          address: { type: 'string', example: 'ul. Petrovskaya, 99, Taganrog' },
          latitude: { type: 'number', nullable: true, example: 47.218 },
          longitude: { type: 'number', nullable: true, example: 38.922 },
        },
      },
      RestaurantCreate: {
        type: 'object',
        required: ['name', 'address'],
        properties: {
          name: { type: 'string', maxLength: 200, example: 'Pizza House' },
          address: { type: 'string', maxLength: 300, example: 'ul. Petrovskaya, 99, Taganrog' },
          latitude: { type: 'number', minimum: -90, maximum: 90, example: 47.218 },
          longitude: { type: 'number', minimum: -180, maximum: 180, example: 38.922 },
        },
      },
      RestaurantList: {
        type: 'object',
        properties: {
          items: { type: 'array', items: { $ref: '#/components/schemas/Restaurant' } },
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
        required: ['restaurantId', 'deliveryAddress', 'deliveryLatitude', 'deliveryLongitude', 'items'],
        properties: {
          restaurantId: { type: 'string', format: 'uuid' },
          deliveryAddress: { type: 'string', example: 'Smirnovsky lane 12' },
          deliveryLatitude: { type: 'number', example: 47.229 },
          deliveryLongitude: { type: 'number', example: 38.915 },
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
          restaurantId: { type: 'string', format: 'uuid' },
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
              pickupAddress: { type: 'string', description: 'Копия адреса ресторана на момент создания заказа' },
              pickupLatitude: { type: 'number', nullable: true },
              pickupLongitude: { type: 'number', nullable: true },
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
      StaffOrderList: {
        type: 'object',
        properties: {
          items: { type: 'array', items: { $ref: '#/components/schemas/OrderDetailed' } },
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
    '/api/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Регистрация пользователя',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/RegisterRequest' } } },
        },
        responses: {
          201: {
            description: 'Пользователь создан',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthResponse' } } },
          },
          409: errorResponse,
          422: errorResponse,
        },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Вход по логину и паролю',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/LoginRequest' } } },
        },
        responses: {
          200: {
            description: 'Токен выдан',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthResponse' } } },
          },
          401: errorResponse,
        },
      },
    },
    '/api/restaurants': {
      post: {
        tags: ['Restaurants'],
        summary: 'Создать ресторан (только STAFF, один ресторан на сотрудника)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/RestaurantCreate' } } },
        },
        responses: {
          201: {
            description: 'Ресторан создан',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Restaurant' } } },
          },
          401: errorResponse,
          403: errorResponse,
          409: errorResponse,
          422: errorResponse,
        },
      },
      get: {
        tags: ['Restaurants'],
        summary: 'Список ресторанов для выбора клиентом',
        security: [{ bearerAuth: [] }],
        responses: {
          200: {
            description: 'Список ресторанов',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/RestaurantList' } } },
          },
          401: errorResponse,
        },
      },
    },
    '/api/restaurants/me': {
      get: {
        tags: ['Restaurants'],
        summary: 'Свой ресторан сотрудника',
        security: [{ bearerAuth: [] }],
        responses: {
          200: {
            description: 'Ресторан',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Restaurant' } } },
          },
          401: errorResponse,
          403: errorResponse,
          404: errorResponse,
        },
      },
    },
    '/api/orders': {
      post: {
        tags: ['Orders'],
        summary: 'Создать заказ (только CUSTOMER)',
        description: 'Название и адрес ресторана копируются в заказ из ресторана.',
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
          403: errorResponse,
          404: errorResponse,
          422: errorResponse,
        },
      },
      get: {
        tags: ['Orders'],
        summary: 'Заказы текущего клиента',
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
          403: errorResponse,
          422: errorResponse,
        },
      },
    },
    '/api/orders/{orderId}': {
      get: {
        tags: ['Orders'],
        summary: 'Получить свой заказ',
        description: 'Если заказ в PAYMENT_PENDING, статус платежа проверяется в ЮKassa.',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'orderId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: {
            description: 'Заказ',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/OrderDetailed' } } },
          },
          401: errorResponse,
          403: errorResponse,
          404: errorResponse,
        },
      },
    },
    '/api/orders/{orderId}/payment': {
      post: {
        tags: ['Orders'],
        summary: 'Создать платёж (только CUSTOMER)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'orderId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: {
            description: 'Платёж создан',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/PaymentInit' } } },
          },
          401: errorResponse,
          403: errorResponse,
          404: errorResponse,
          409: errorResponse,
          502: errorResponse,
        },
      },
    },
    '/api/orders/{orderId}/cancel': {
      post: {
        tags: ['Orders'],
        summary: 'Отменить свой заказ (только CUSTOMER)',
        description: 'Отмена разрешена только из CREATED, PAYMENT_PENDING, PAYMENT_FAILED и PAID. После COOKING отмена через API запрещена.',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'orderId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Заказ отменён' },
          401: errorResponse,
          403: errorResponse,
          404: errorResponse,
          409: errorResponse,
        },
      },
    },
    '/api/orders/{orderId}/cooking': {
      post: {
        tags: ['Staff'],
        summary: 'Перевести заказ своего ресторана в COOKING (только STAFF)',
        security: [{ bearerAuth: [] }],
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
        tags: ['Staff'],
        summary: 'Перевести заказ своего ресторана в READY и создать доставку (только STAFF)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'orderId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Статус обновлён, доставка создана' },
          401: errorResponse,
          403: errorResponse,
          404: errorResponse,
          409: errorResponse,
          502: errorResponse,
        },
      },
    },
    '/api/staff/orders': {
      get: {
        tags: ['Staff'],
        summary: 'Заказы своего ресторана (только STAFF)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'status', in: 'query', schema: orderStatus },
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 } },
        ],
        responses: {
          200: {
            description: 'Список заказов ресторана',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/StaffOrderList' } } },
          },
          401: errorResponse,
          403: errorResponse,
          404: errorResponse,
          422: errorResponse,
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
