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

const paymentStatus = {
  type: 'string',
  enum: ['PENDING', 'SUCCEEDED', 'CANCELED', 'REFUNDED'],
};

const role = { type: 'string', enum: ['CUSTOMER', 'STAFF'] };

function jsonContent(schema, example) {
  const content = { schema };
  if (example !== undefined) content.example = example;
  return { 'application/json': content };
}

function successResponse(description, schema, example) {
  return {
    description,
    content: jsonContent(schema, example),
  };
}

function errorResponse(description, code, message, details) {
  const error = { code, message };
  if (details) error.details = details;
  return {
    description,
    content: jsonContent({ $ref: '#/components/schemas/Error' }, { error }),
  };
}

const badJsonResponse = () => errorResponse(
  'Некорректный JSON в теле запроса',
  'VALIDATION_ERROR',
  'Некорректный JSON',
);

const unauthorizedResponse = () => errorResponse(
  'Требуется авторизация',
  'UNAUTHORIZED',
  'Требуется Authorization: Bearer <token>',
);

const forbiddenResponse = (message = 'Недостаточно прав') => errorResponse(
  'Доступ запрещён',
  'FORBIDDEN',
  message,
);

const orderIdParam = () => ({
  name: 'orderId',
  in: 'path',
  required: true,
  description: 'UUID заказа',
  schema: { type: 'string', format: 'uuid' },
  example: 'e2515c0d-2948-4af4-a097-d0fdda27e282',
});

const orderQueryParams = () => [
  {
    name: 'status',
    in: 'query',
    required: false,
    description: 'Фильтр по статусу заказа',
    schema: orderStatus,
    example: 'CREATED',
  },
  {
    name: 'page',
    in: 'query',
    required: false,
    description: 'Номер страницы, начиная с 1',
    schema: { type: 'integer', minimum: 1, default: 1 },
    example: 1,
  },
  {
    name: 'limit',
    in: 'query',
    required: false,
    description: 'Размер страницы от 1 до 100',
    schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
    example: 20,
  },
];

const serviceTokenHeader = () => ({
  name: 'X-Service-Token',
  in: 'header',
  required: true,
  description: 'Токен межсервисного взаимодействия из переменной X_SERVICE_TOKEN',
  schema: { type: 'string' },
  example: 'service-token',
});

const orderExample = {
  id: 'e2515c0d-2948-4af4-a097-d0fdda27e282',
  status: 'PAYMENT_PENDING',
  restaurantId: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
  restaurantName: 'Pizza House',
  deliveryAddress: 'Таганрог, переулок Смирновский, 12',
  totalPrice: '28.00',
  courierId: null,
  deliveryId: null,
  createdAt: '2026-12-15T10:00:00.000Z',
  updatedAt: '2026-12-15T10:00:05.000Z',
};

const orderDetailedExample = {
  ...orderExample,
  status: 'PAID',
  pickupAddress: 'Таганрог, ул. Петровская, 99',
  pickupLatitude: 47.218,
  pickupLongitude: 38.922,
  deliveryLatitude: 47.229,
  deliveryLongitude: 38.915,
  items: [
    {
      id: 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e',
      name: 'Маргарита',
      quantity: 2,
      price: '12.50',
    },
    {
      id: 'c3d4e5f6-a7b8-4c9d-8e1f-2a3b4c5d6e7f',
      name: 'Кола',
      quantity: 1,
      price: '3.00',
    },
  ],
};

module.exports = {
  openapi: '3.0.3',
  info: {
    title: 'FoodDelivery Order Service',
    version: '2.0.0',
    description: 'Заказы, пользователи, рестораны, оплата и доставка. Деньги передаются строками вида "28.00".',
  },
  servers: [{ url: '/', description: 'Текущий хост сервиса' }],
  tags: [
    { name: 'Auth', description: 'Регистрация и вход' },
    { name: 'Restaurants', description: 'Рестораны' },
    { name: 'Orders', description: 'Заказы клиента и оплата' },
    { name: 'Staff', description: 'Методы сотрудника ресторана' },
    { name: 'Service', description: 'Служебные методы, Swagger UI, интерфейс и webhook-и' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'JWT пользователя с ролью CUSTOMER или STAFF в заголовке Authorization',
      },
      serviceToken: {
        type: 'apiKey',
        in: 'header',
        name: 'X-Service-Token',
        description: 'Токен входящего webhook Courier Service из переменной X_SERVICE_TOKEN',
      },
    },
    schemas: {
      Error: {
        type: 'object',
        required: ['error'],
        properties: {
          error: {
            type: 'object',
            required: ['code', 'message'],
            properties: {
              code: { type: 'string', example: 'VALIDATION_ERROR' },
              message: { type: 'string', example: 'Некорректные входные данные' },
              details: {
                type: 'array',
                description: 'Подробности ошибок валидации полей',
                items: {
                  type: 'object',
                  required: ['field', 'message'],
                  properties: {
                    field: { type: 'string', example: 'login' },
                    message: { type: 'string', example: 'Обязательное поле' },
                  },
                },
              },
            },
          },
        },
        example: {
          error: {
            code: 'NOT_FOUND',
            message: 'Заказ не найден',
          },
        },
      },
      User: {
        type: 'object',
        required: ['id', 'login', 'role', 'createdAt'],
        properties: {
          id: { type: 'string', format: 'uuid', example: '7f1d2c3b-4a59-4e6f-8a1b-2c3d4e5f6a7b' },
          login: { type: 'string', example: 'customer-1' },
          role,
          createdAt: { type: 'string', format: 'date-time', example: '2026-12-15T09:55:00.000Z' },
        },
      },
      RegisterRequest: {
        type: 'object',
        required: ['login', 'password', 'role'],
        properties: {
          login: {
            type: 'string',
            pattern: '^[A-Za-z0-9._-]{3,32}$',
            description: '3-32 символа: латиница, цифры, точка, подчёркивание, дефис',
            example: 'customer-1',
          },
          password: { type: 'string', minLength: 6, maxLength: 72, example: 'secret123' },
          role,
        },
        example: {
          login: 'customer-1',
          password: 'secret123',
          role: 'CUSTOMER',
        },
      },
      LoginRequest: {
        type: 'object',
        required: ['login', 'password'],
        properties: {
          login: { type: 'string', example: 'customer-1' },
          password: { type: 'string', example: 'secret123' },
        },
        example: {
          login: 'customer-1',
          password: 'secret123',
        },
      },
      AuthResponse: {
        type: 'object',
        required: ['token', 'user'],
        properties: {
          token: { type: 'string', description: 'JWT для заголовка Authorization', example: '<JWT>' },
          user: { $ref: '#/components/schemas/User' },
        },
        example: {
          token: '<JWT>',
          user: {
            id: '7f1d2c3b-4a59-4e6f-8a1b-2c3d4e5f6a7b',
            login: 'customer-1',
            role: 'CUSTOMER',
            createdAt: '2026-12-15T09:55:00.000Z',
          },
        },
      },
      Restaurant: {
        type: 'object',
        required: ['id', 'name', 'address', 'latitude', 'longitude'],
        properties: {
          id: { type: 'string', format: 'uuid', example: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d' },
          name: { type: 'string', example: 'Pizza House' },
          address: { type: 'string', example: 'Таганрог, ул. Петровская, 99' },
          latitude: { type: 'number', nullable: true, example: 47.218 },
          longitude: { type: 'number', nullable: true, example: 38.922 },
        },
        example: {
          id: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
          name: 'Pizza House',
          address: 'Таганрог, ул. Петровская, 99',
          latitude: 47.218,
          longitude: 38.922,
        },
      },
      RestaurantCreate: {
        type: 'object',
        required: ['name', 'address'],
        properties: {
          name: { type: 'string', minLength: 1, maxLength: 200, example: 'Pizza House' },
          address: { type: 'string', minLength: 1, maxLength: 300, example: 'Таганрог, ул. Петровская, 99' },
          latitude: { type: 'number', minimum: -90, maximum: 90, nullable: true, example: 47.218 },
          longitude: { type: 'number', minimum: -180, maximum: 180, nullable: true, example: 38.922 },
        },
        example: {
          name: 'Pizza House',
          address: 'Таганрог, ул. Петровская, 99',
          latitude: 47.218,
          longitude: 38.922,
        },
      },
      RestaurantList: {
        type: 'object',
        required: ['items'],
        properties: {
          items: { type: 'array', items: { $ref: '#/components/schemas/Restaurant' } },
        },
        example: {
          items: [
            {
              id: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
              name: 'Pizza House',
              address: 'Таганрог, ул. Петровская, 99',
              latitude: 47.218,
              longitude: 38.922,
            },
          ],
        },
      },
      OrderItemInput: {
        type: 'object',
        required: ['name', 'quantity', 'price'],
        properties: {
          name: { type: 'string', minLength: 1, maxLength: 200, example: 'Маргарита' },
          quantity: { type: 'integer', minimum: 1, maximum: 1000, example: 2 },
          price: {
            type: 'string',
            pattern: '^\\d+(\\.\\d{1,2})?$',
            description: 'Цена одной позиции в рублях, строка до 2 знаков после точки',
            example: '12.50',
          },
        },
        example: { name: 'Маргарита', quantity: 2, price: '12.50' },
      },
      OrderCreate: {
        type: 'object',
        required: ['restaurantId', 'deliveryAddress', 'deliveryLatitude', 'deliveryLongitude', 'items'],
        properties: {
          restaurantId: {
            type: 'string',
            format: 'uuid',
            description: 'Идентификатор ресторана; название и адрес копируются в заказ',
            example: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
          },
          deliveryAddress: {
            type: 'string',
            minLength: 1,
            maxLength: 300,
            example: 'Таганрог, переулок Смирновский, 12',
          },
          deliveryLatitude: { type: 'number', minimum: -90, maximum: 90, example: 47.229 },
          deliveryLongitude: { type: 'number', minimum: -180, maximum: 180, example: 38.915 },
          items: {
            type: 'array',
            minItems: 1,
            maxItems: 50,
            items: { $ref: '#/components/schemas/OrderItemInput' },
            example: [
              { name: 'Маргарита', quantity: 2, price: '12.50' },
              { name: 'Кола', quantity: 1, price: '3.00' },
            ],
          },
        },
        example: {
          restaurantId: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
          deliveryAddress: 'Таганрог, переулок Смирновский, 12',
          deliveryLatitude: 47.229,
          deliveryLongitude: 38.915,
          items: [
            { name: 'Маргарита', quantity: 2, price: '12.50' },
            { name: 'Кола', quantity: 1, price: '3.00' },
          ],
        },
      },
      OrderCreated: {
        type: 'object',
        required: ['id', 'status', 'totalPrice'],
        properties: {
          id: { type: 'string', format: 'uuid', example: 'e2515c0d-2948-4af4-a097-d0fdda27e282' },
          status: orderStatus,
          totalPrice: { type: 'string', example: '28.00' },
        },
        example: {
          id: 'e2515c0d-2948-4af4-a097-d0fdda27e282',
          status: 'CREATED',
          totalPrice: '28.00',
        },
      },
      OrderItem: {
        type: 'object',
        required: ['id', 'name', 'quantity', 'price'],
        properties: {
          id: { type: 'string', format: 'uuid', example: 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e' },
          name: { type: 'string', example: 'Маргарита' },
          quantity: { type: 'integer', example: 2 },
          price: { type: 'string', example: '12.50' },
        },
        example: {
          id: 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e',
          name: 'Маргарита',
          quantity: 2,
          price: '12.50',
        },
      },
      Order: {
        type: 'object',
        required: [
          'id',
          'status',
          'restaurantId',
          'restaurantName',
          'deliveryAddress',
          'totalPrice',
          'createdAt',
          'updatedAt',
        ],
        properties: {
          id: { type: 'string', format: 'uuid', example: 'e2515c0d-2948-4af4-a097-d0fdda27e282' },
          status: orderStatus,
          restaurantId: { type: 'string', format: 'uuid', example: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d' },
          restaurantName: { type: 'string', example: 'Pizza House' },
          deliveryAddress: { type: 'string', example: 'Таганрог, переулок Смирновский, 12' },
          totalPrice: { type: 'string', example: '28.00' },
          courierId: { type: 'string', nullable: true, example: null },
          deliveryId: { type: 'string', nullable: true, example: null },
          createdAt: { type: 'string', format: 'date-time', example: '2026-12-15T10:00:00.000Z' },
          updatedAt: { type: 'string', format: 'date-time', example: '2026-12-15T10:00:05.000Z' },
        },
        example: orderExample,
      },
      OrderDetailed: {
        allOf: [
          { $ref: '#/components/schemas/Order' },
          {
            type: 'object',
            required: [
              'pickupAddress',
              'pickupLatitude',
              'pickupLongitude',
              'deliveryLatitude',
              'deliveryLongitude',
              'items',
            ],
            properties: {
              pickupAddress: {
                type: 'string',
                description: 'Копия адреса ресторана на момент создания заказа',
                example: 'Таганрог, ул. Петровская, 99',
              },
              pickupLatitude: { type: 'number', nullable: true, example: 47.218 },
              pickupLongitude: { type: 'number', nullable: true, example: 38.922 },
              deliveryLatitude: { type: 'number', example: 47.229 },
              deliveryLongitude: { type: 'number', example: 38.915 },
              items: {
                type: 'array',
                items: { $ref: '#/components/schemas/OrderItem' },
              },
            },
          },
        ],
        example: orderDetailedExample,
      },
      Pagination: {
        type: 'object',
        required: ['total', 'page', 'limit'],
        properties: {
          total: { type: 'integer', minimum: 0, example: 1 },
          page: { type: 'integer', minimum: 1, example: 1 },
          limit: { type: 'integer', minimum: 1, maximum: 100, example: 20 },
        },
      },
      OrderList: {
        allOf: [
          { $ref: '#/components/schemas/Pagination' },
          {
            type: 'object',
            required: ['items'],
            properties: {
              items: { type: 'array', items: { $ref: '#/components/schemas/Order' } },
            },
          },
        ],
        example: {
          items: [orderExample],
          total: 1,
          page: 1,
          limit: 20,
        },
      },
      StaffOrderList: {
        allOf: [
          { $ref: '#/components/schemas/Pagination' },
          {
            type: 'object',
            required: ['items'],
            properties: {
              items: { type: 'array', items: { $ref: '#/components/schemas/OrderDetailed' } },
            },
          },
        ],
        example: {
          items: [orderDetailedExample],
          total: 1,
          page: 1,
          limit: 20,
        },
      },
      Payment: {
        type: 'object',
        required: ['id', 'orderId', 'amount', 'status', 'createdAt', 'updatedAt'],
        properties: {
          id: { type: 'string', format: 'uuid', example: '9a8b7c6d-5e4f-4a3b-9c2d-1e0f2a3b4c5d' },
          orderId: { type: 'string', format: 'uuid', example: 'e2515c0d-2948-4af4-a097-d0fdda27e282' },
          externalPaymentId: { type: 'string', nullable: true, example: '2c8f4a1e-000f-5000-9000-1a2b3c4d5e6f' },
          amount: { type: 'string', description: 'Сумма платежа в рублях', example: '28.00' },
          status: paymentStatus,
          confirmationUrl: { type: 'string', nullable: true, example: '/payment/mock?orderId=e2515c0d-2948-4af4-a097-d0fdda27e282' },
          refundId: { type: 'string', nullable: true, example: null },
          refundStatus: {
            type: 'string',
            nullable: true,
            enum: ['SUCCEEDED', 'FAILED', null],
            example: null,
          },
          createdAt: { type: 'string', format: 'date-time', example: '2026-12-15T10:01:00.000Z' },
          updatedAt: { type: 'string', format: 'date-time', example: '2026-12-15T10:01:05.000Z' },
        },
        example: {
          id: '9a8b7c6d-5e4f-4a3b-9c2d-1e0f2a3b4c5d',
          orderId: 'e2515c0d-2948-4af4-a097-d0fdda27e282',
          externalPaymentId: '2c8f4a1e-000f-5000-9000-1a2b3c4d5e6f',
          amount: '28.00',
          status: 'PENDING',
          confirmationUrl: '/payment/mock?orderId=e2515c0d-2948-4af4-a097-d0fdda27e282',
          refundId: null,
          refundStatus: null,
          createdAt: '2026-12-15T10:01:00.000Z',
          updatedAt: '2026-12-15T10:01:05.000Z',
        },
      },
      PaymentInit: {
        type: 'object',
        required: ['orderId', 'status', 'paymentId', 'confirmationUrl'],
        properties: {
          orderId: { type: 'string', format: 'uuid', example: 'e2515c0d-2948-4af4-a097-d0fdda27e282' },
          status: orderStatus,
          paymentId: { type: 'string', nullable: true, example: '2c8f4a1e-000f-5000-9000-1a2b3c4d5e6f' },
          confirmationUrl: {
            type: 'string',
            nullable: true,
            description: 'Ссылка на оплату: относительная для mock, абсолютная для ЮKassa',
            example: '/payment/mock?orderId=e2515c0d-2948-4af4-a097-d0fdda27e282',
          },
        },
        example: {
          orderId: 'e2515c0d-2948-4af4-a097-d0fdda27e282',
          status: 'PAYMENT_PENDING',
          paymentId: '2c8f4a1e-000f-5000-9000-1a2b3c4d5e6f',
          confirmationUrl: '/payment/mock?orderId=e2515c0d-2948-4af4-a097-d0fdda27e282',
        },
      },
      StatusUpdate: {
        type: 'object',
        required: ['id', 'status'],
        properties: {
          id: { type: 'string', format: 'uuid', example: 'e2515c0d-2948-4af4-a097-d0fdda27e282' },
          status: orderStatus,
        },
        example: {
          id: 'e2515c0d-2948-4af4-a097-d0fdda27e282',
          status: 'COOKING',
        },
      },
      ReadyResponse: {
        type: 'object',
        required: ['id', 'status', 'deliveryId', 'deliveryStatus'],
        properties: {
          id: { type: 'string', format: 'uuid', example: 'e2515c0d-2948-4af4-a097-d0fdda27e282' },
          status: orderStatus,
          deliveryId: { type: 'string', nullable: true, example: '29395e21-6e46-49d2-be3b-43b944203d26' },
          deliveryStatus: { type: 'string', nullable: true, example: 'COURIER_ASSIGNED' },
        },
        example: {
          id: 'e2515c0d-2948-4af4-a097-d0fdda27e282',
          status: 'DELIVERY_REQUESTED',
          deliveryId: '29395e21-6e46-49d2-be3b-43b944203d26',
          deliveryStatus: 'COURIER_ASSIGNED',
        },
      },
      CancelResponse: {
        type: 'object',
        required: ['id', 'status', 'refund', 'deliveryCancelled'],
        properties: {
          id: { type: 'string', format: 'uuid', example: 'e2515c0d-2948-4af4-a097-d0fdda27e282' },
          status: orderStatus,
          refund: {
            type: 'string',
            enum: ['NOT_REQUIRED', 'SUCCEEDED', 'FAILED'],
            example: 'SUCCEEDED',
          },
          deliveryCancelled: { type: 'boolean', nullable: true, example: null },
        },
        example: {
          id: 'e2515c0d-2948-4af4-a097-d0fdda27e282',
          status: 'CANCELLED',
          refund: 'SUCCEEDED',
          deliveryCancelled: null,
        },
      },
      HealthResponse: {
        type: 'object',
        required: ['status'],
        properties: {
          status: { type: 'string', enum: ['ok', 'unavailable'], example: 'ok' },
        },
        example: { status: 'ok' },
      },
      CourierWebhookEvent: {
        type: 'object',
        required: ['eventId', 'eventType', 'payload'],
        properties: {
          eventId: {
            type: 'string',
            format: 'uuid',
            description: 'Идентификатор события для идемпотентности',
            example: 'd67e1179-70f6-4390-903d-6a3b98f5563b',
          },
          eventType: {
            type: 'string',
            enum: [
              'CourierAssigned',
              'DeliveryPickedUp',
              'DeliveryStarted',
              'DeliveryCompleted',
              'DeliveryCancelled',
            ],
            description: 'Неизвестный тип события сохраняется и возвращает 200 ignored',
          },
          occurredAt: { type: 'string', format: 'date-time', example: '2026-12-15T10:10:00.000Z' },
          payload: {
            type: 'object',
            required: ['orderId'],
            properties: {
              orderId: { type: 'string', format: 'uuid', example: 'e2515c0d-2948-4af4-a097-d0fdda27e282' },
              deliveryId: { type: 'string', example: '29395e21-6e46-49d2-be3b-43b944203d26' },
              courierId: { type: 'string', example: '11111111-1111-4111-8111-111111111111' },
              courierName: { type: 'string', example: 'Иван' },
              courierPhone: { type: 'string', example: '+79001000001' },
              estimatedMinutes: { type: 'integer', example: 18 },
              distanceMeters: { type: 'integer', example: 2500 },
              courierToPickupMeters: { type: 'integer', example: 1200 },
              pickedUpAt: { type: 'string', format: 'date-time', example: '2026-12-15T10:08:00.000Z' },
              startedAt: { type: 'string', format: 'date-time', example: '2026-12-15T10:09:00.000Z' },
              completedAt: { type: 'string', format: 'date-time', example: '2026-12-15T10:20:00.000Z' },
              reason: { type: 'string', example: 'Курьер отменил доставку' },
              cancelledAt: { type: 'string', format: 'date-time', example: '2026-12-15T10:15:00.000Z' },
            },
            additionalProperties: true,
          },
        },
        example: {
          eventId: 'd67e1179-70f6-4390-903d-6a3b98f5563b',
          eventType: 'CourierAssigned',
          occurredAt: '2026-12-15T10:10:00.000Z',
          payload: {
            orderId: 'e2515c0d-2948-4af4-a097-d0fdda27e282',
            deliveryId: '29395e21-6e46-49d2-be3b-43b944203d26',
            courierId: '11111111-1111-4111-8111-111111111111',
            courierName: 'Иван',
            courierPhone: '+79001000001',
            estimatedMinutes: 18,
          },
        },
      },
      CourierWebhookResponse: {
        type: 'object',
        required: ['status'],
        properties: {
          status: {
            type: 'string',
            enum: ['processed', 'duplicate', 'ignored'],
            example: 'processed',
          },
          eventType: { type: 'string', example: 'CourierAssigned' },
          orderStatus,
          refund: {
            type: 'string',
            enum: ['NOT_REQUIRED', 'SUCCEEDED', 'FAILED'],
            example: 'NOT_REQUIRED',
          },
          reason: { type: 'string', example: 'ORDER_NOT_FOUND' },
        },
        example: {
          status: 'processed',
          eventType: 'CourierAssigned',
          orderStatus: 'DELIVERING',
          refund: 'NOT_REQUIRED',
        },
      },
      YookassaNotification: {
        type: 'object',
        required: ['event', 'object'],
        properties: {
          type: { type: 'string', example: 'notification' },
          event: {
            type: 'string',
            enum: ['payment.succeeded', 'payment.canceled', 'refund.succeeded'],
            example: 'payment.succeeded',
          },
          object: {
            type: 'object',
            required: ['id'],
            properties: {
              id: { type: 'string', description: 'Идентификатор платежа или возврата ЮKassa', example: '2c8f4a1e-000f-5000-9000-1a2b3c4d5e6f' },
              status: { type: 'string', example: 'succeeded' },
              amount: {
                type: 'object',
                properties: {
                  value: { type: 'string', example: '28.00' },
                  currency: { type: 'string', example: 'RUB' },
                },
              },
              metadata: {
                type: 'object',
                properties: {
                  orderId: { type: 'string', format: 'uuid', example: 'e2515c0d-2948-4af4-a097-d0fdda27e282' },
                },
              },
            },
            additionalProperties: true,
          },
        },
        example: {
          type: 'notification',
          event: 'payment.succeeded',
          object: {
            id: '2c8f4a1e-000f-5000-9000-1a2b3c4d5e6f',
            status: 'succeeded',
            amount: { value: '28.00', currency: 'RUB' },
            metadata: { orderId: 'e2515c0d-2948-4af4-a097-d0fdda27e282' },
          },
        },
      },
      YookassaWebhookResponse: {
        type: 'object',
        required: ['status'],
        properties: {
          status: { type: 'string', enum: ['processed', 'ignored'], example: 'processed' },
          eventType: { type: 'string', example: 'payment.succeeded' },
          orderStatus,
          reason: { type: 'string', example: 'EVENT_NOT_SUPPORTED' },
        },
        example: {
          status: 'processed',
          eventType: 'payment.succeeded',
          orderStatus: 'PAID',
        },
      },
    },
  },
  paths: {
    '/': {
      get: {
        tags: ['Service'],
        summary: 'Веб-интерфейс сервиса',
        description: 'Статическая страница public/index.html для регистрации, входа и работы с заказами.',
        security: [],
        responses: {
          200: {
            description: 'HTML-страница интерфейса',
            content: {
              'text/html': {
                schema: { type: 'string' },
                example: '<!doctype html><html lang="ru">...</html>',
              },
            },
          },
        },
      },
    },
    '/health': {
      get: {
        tags: ['Service'],
        summary: 'Проверка работоспособности',
        description: 'Возвращает ok, если приложение запущено.',
        security: [],
        responses: {
          200: successResponse(
            'Сервис работает',
            { $ref: '#/components/schemas/HealthResponse' },
            { status: 'ok' },
          ),
        },
      },
    },
    '/health/ready': {
      get: {
        tags: ['Service'],
        summary: 'Проверка готовности базы данных',
        description: 'Проверяет подключение к SQLite через sequelize.authenticate().',
        security: [],
        responses: {
          200: successResponse(
            'База данных доступна',
            { $ref: '#/components/schemas/HealthResponse' },
            { status: 'ok' },
          ),
          503: successResponse(
            'База данных недоступна',
            { $ref: '#/components/schemas/HealthResponse' },
            { status: 'unavailable' },
          ),
        },
      },
    },
    '/api-docs': {
      get: {
        tags: ['Service'],
        summary: 'Swagger UI',
        description: 'Интерактивная документация OpenAPI 3.',
        security: [],
        responses: {
          200: {
            description: 'HTML-страница Swagger UI',
            content: {
              'text/html': {
                schema: { type: 'string' },
                example: '<!doctype html><html lang="en">...Swagger UI...</html>',
              },
            },
          },
        },
      },
    },
    '/api-docs.json': {
      get: {
        tags: ['Service'],
        summary: 'JSON-описание OpenAPI',
        description: 'Машинночитаемое описание API в формате OpenAPI 3.0.3.',
        security: [],
        responses: {
          200: successResponse(
            'Описание OpenAPI',
            {
              type: 'object',
              properties: {
                openapi: { type: 'string', example: '3.0.3' },
                info: { type: 'object', additionalProperties: true },
                paths: { type: 'object', additionalProperties: true },
              },
            },
            {
              openapi: '3.0.3',
              info: { title: 'FoodDelivery Order Service', version: '2.0.0' },
              paths: {},
            },
          ),
        },
      },
    },
    '/api/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Регистрация пользователя',
        description: 'Создаёт пользователя с ролью CUSTOMER или STAFF и возвращает JWT.',
        security: [],
        requestBody: {
          required: true,
          content: jsonContent(
            { $ref: '#/components/schemas/RegisterRequest' },
            { login: 'customer-1', password: 'secret123', role: 'CUSTOMER' },
          ),
        },
        responses: {
          201: successResponse(
            'Пользователь создан',
            { $ref: '#/components/schemas/AuthResponse' },
            {
              token: '<JWT>',
              user: {
                id: '7f1d2c3b-4a59-4e6f-8a1b-2c3d4e5f6a7b',
                login: 'customer-1',
                role: 'CUSTOMER',
                createdAt: '2026-12-15T09:55:00.000Z',
              },
            },
          ),
          400: badJsonResponse(),
          409: errorResponse(
            'Логин уже занят',
            'LOGIN_ALREADY_EXISTS',
            'Пользователь с таким логином уже существует',
          ),
          422: errorResponse(
            'Ошибка валидации',
            'VALIDATION_ERROR',
            'Некорректные входные данные',
            [
              {
                field: 'login',
                message: '3-32 символа: латиница, цифры, точка, подчёркивание, дефис',
              },
            ],
          ),
          500: errorResponse(
            'JWT_SECRET не настроен',
            'INTERNAL_ERROR',
            'JWT_SECRET не настроен',
          ),
        },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Вход по логину и паролю',
        description: 'Проверяет пароль через bcryptjs и возвращает JWT.',
        security: [],
        requestBody: {
          required: true,
          content: jsonContent(
            { $ref: '#/components/schemas/LoginRequest' },
            { login: 'customer-1', password: 'secret123' },
          ),
        },
        responses: {
          200: successResponse(
            'Токен выдан',
            { $ref: '#/components/schemas/AuthResponse' },
            {
              token: '<JWT>',
              user: {
                id: '7f1d2c3b-4a59-4e6f-8a1b-2c3d4e5f6a7b',
                login: 'customer-1',
                role: 'CUSTOMER',
                createdAt: '2026-12-15T09:55:00.000Z',
              },
            },
          ),
          400: badJsonResponse(),
          401: errorResponse(
            'Неверный логин или пароль',
            'INVALID_CREDENTIALS',
            'Неверный логин или пароль',
          ),
          500: errorResponse(
            'JWT_SECRET не настроен',
            'INTERNAL_ERROR',
            'JWT_SECRET не настроен',
          ),
        },
      },
    },
    '/api/restaurants': {
      post: {
        tags: ['Restaurants'],
        summary: 'Создать ресторан (только STAFF, один ресторан на сотрудника)',
        description: 'Сотрудник может создать только один ресторан; название уникально.',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: jsonContent(
            { $ref: '#/components/schemas/RestaurantCreate' },
            {
              name: 'Pizza House',
              address: 'Таганрог, ул. Петровская, 99',
              latitude: 47.218,
              longitude: 38.922,
            },
          ),
        },
        responses: {
          201: successResponse(
            'Ресторан создан',
            { $ref: '#/components/schemas/Restaurant' },
            {
              id: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
              name: 'Pizza House',
              address: 'Таганрог, ул. Петровская, 99',
              latitude: 47.218,
              longitude: 38.922,
            },
          ),
          400: badJsonResponse(),
          401: unauthorizedResponse(),
          403: forbiddenResponse(),
          409: errorResponse(
            'Ресторан уже существует',
            'RESTAURANT_ALREADY_EXISTS',
            'У сотрудника уже есть ресторан',
          ),
          422: errorResponse(
            'Ошибка валидации',
            'VALIDATION_ERROR',
            'Некорректные входные данные',
            [{ field: 'address', message: 'Обязательное поле, до 300 символов' }],
          ),
        },
      },
      get: {
        tags: ['Restaurants'],
        summary: 'Список ресторанов для выбора клиентом',
        description: 'Доступен любому авторизованному пользователю.',
        security: [{ bearerAuth: [] }],
        responses: {
          200: successResponse(
            'Список ресторанов',
            { $ref: '#/components/schemas/RestaurantList' },
            {
              items: [
                {
                  id: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
                  name: 'Pizza House',
                  address: 'Таганрог, ул. Петровская, 99',
                  latitude: 47.218,
                  longitude: 38.922,
                },
              ],
            },
          ),
          401: unauthorizedResponse(),
        },
      },
    },
    '/api/restaurants/me': {
      get: {
        tags: ['Restaurants'],
        summary: 'Свой ресторан сотрудника',
        description: 'Возвращает ресторан, владельцем которого является текущий STAFF.',
        security: [{ bearerAuth: [] }],
        responses: {
          200: successResponse(
            'Ресторан сотрудника',
            { $ref: '#/components/schemas/Restaurant' },
            {
              id: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
              name: 'Pizza House',
              address: 'Таганрог, ул. Петровская, 99',
              latitude: 47.218,
              longitude: 38.922,
            },
          ),
          401: unauthorizedResponse(),
          403: forbiddenResponse(),
          404: errorResponse(
            'Ресторан не найден',
            'RESTAURANT_NOT_FOUND',
            'Ресторан не найден',
          ),
        },
      },
    },
    '/api/orders': {
      post: {
        tags: ['Orders'],
        summary: 'Создать заказ (только CUSTOMER)',
        description: 'Название и адрес ресторана копируются в заказ, totalPrice рассчитывается по позициям.',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: jsonContent(
            { $ref: '#/components/schemas/OrderCreate' },
            {
              restaurantId: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
              deliveryAddress: 'Таганрог, переулок Смирновский, 12',
              deliveryLatitude: 47.229,
              deliveryLongitude: 38.915,
              items: [
                { name: 'Маргарита', quantity: 2, price: '12.50' },
                { name: 'Кола', quantity: 1, price: '3.00' },
              ],
            },
          ),
        },
        responses: {
          201: successResponse(
            'Заказ создан',
            { $ref: '#/components/schemas/OrderCreated' },
            {
              id: 'e2515c0d-2948-4af4-a097-d0fdda27e282',
              status: 'CREATED',
              totalPrice: '28.00',
            },
          ),
          400: badJsonResponse(),
          401: unauthorizedResponse(),
          403: forbiddenResponse(),
          404: errorResponse(
            'Ресторан не найден',
            'RESTAURANT_NOT_FOUND',
            'Ресторан не найден',
          ),
          422: errorResponse(
            'Ошибка валидации',
            'VALIDATION_ERROR',
            'Некорректные входные данные',
            [{ field: 'items[0].quantity', message: 'Целое число от 1 до 1000' }],
          ),
        },
      },
      get: {
        tags: ['Orders'],
        summary: 'Заказы текущего клиента',
        description: 'Постраничный список заказов CUSTOMER с фильтром по статусу.',
        security: [{ bearerAuth: [] }],
        parameters: orderQueryParams(),
        responses: {
          200: successResponse(
            'Список заказов',
            { $ref: '#/components/schemas/OrderList' },
            { items: [orderExample], total: 1, page: 1, limit: 20 },
          ),
          401: unauthorizedResponse(),
          403: forbiddenResponse(),
          422: errorResponse(
            'Некорректный статус',
            'VALIDATION_ERROR',
            'Некорректный status',
          ),
        },
      },
    },
    '/api/orders/{orderId}': {
      get: {
        tags: ['Orders'],
        summary: 'Получить свой заказ',
        description: 'Если заказ в PAYMENT_PENDING, статус платежа предварительно синхронизируется через paymentClient.getPayment.',
        security: [{ bearerAuth: [] }],
        parameters: [orderIdParam()],
        responses: {
          200: successResponse(
            'Детали заказа',
            { $ref: '#/components/schemas/OrderDetailed' },
            orderDetailedExample,
          ),
          401: unauthorizedResponse(),
          403: forbiddenResponse(),
          404: errorResponse('Заказ не найден', 'NOT_FOUND', 'Заказ не найден'),
        },
      },
    },
    '/api/orders/{orderId}/payment': {
      post: {
        tags: ['Orders'],
        summary: 'Создать платёж (только CUSTOMER)',
        description: 'Переводит CREATED или PAYMENT_FAILED в PAYMENT_PENDING и создаёт платёж в mock или ЮKassa.',
        security: [{ bearerAuth: [] }],
        parameters: [orderIdParam()],
        responses: {
          200: successResponse(
            'Платёж создан',
            { $ref: '#/components/schemas/PaymentInit' },
            {
              orderId: 'e2515c0d-2948-4af4-a097-d0fdda27e282',
              status: 'PAYMENT_PENDING',
              paymentId: '2c8f4a1e-000f-5000-9000-1a2b3c4d5e6f',
              confirmationUrl: '/payment/mock?orderId=e2515c0d-2948-4af4-a097-d0fdda27e282',
            },
          ),
          401: unauthorizedResponse(),
          403: forbiddenResponse(),
          404: errorResponse('Заказ не найден', 'NOT_FOUND', 'Заказ не найден'),
          409: errorResponse(
            'Оплата недоступна',
            'PAYMENT_NOT_ALLOWED',
            'Заказ в статусе PAID нельзя оплатить',
          ),
          502: errorResponse(
            'Платёжный сервис недоступен',
            'PAYMENT_UNAVAILABLE',
            'Платёжный сервис недоступен',
          ),
        },
      },
    },
    '/api/orders/{orderId}/cooking': {
      post: {
        tags: ['Staff'],
        summary: 'Перевести заказ своего ресторана в COOKING (только STAFF)',
        description: 'Допустим переход PAID → COOKING; сотрудник должен владеть рестораном заказа.',
        security: [{ bearerAuth: [] }],
        parameters: [orderIdParam()],
        responses: {
          200: successResponse(
            'Статус обновлён',
            { $ref: '#/components/schemas/StatusUpdate' },
            {
              id: 'e2515c0d-2948-4af4-a097-d0fdda27e282',
              status: 'COOKING',
            },
          ),
          401: unauthorizedResponse(),
          403: forbiddenResponse(),
          404: errorResponse('Заказ не найден', 'NOT_FOUND', 'Заказ не найден'),
          409: errorResponse(
            'Недопустимый переход',
            'STATUS_TRANSITION_NOT_ALLOWED',
            'Недопустимый переход: CREATED → COOKING',
          ),
        },
      },
    },
    '/api/orders/{orderId}/ready': {
      post: {
        tags: ['Staff'],
        summary: 'Перевести заказ своего ресторана в READY и создать доставку (только STAFF)',
        description: 'COOKING → READY и POST order-ready в Courier Service; READY без deliveryId повторяет запрос.',
        security: [{ bearerAuth: [] }],
        parameters: [orderIdParam()],
        responses: {
          200: successResponse(
            'Статус обновлён, доставка создана',
            { $ref: '#/components/schemas/ReadyResponse' },
            {
              id: 'e2515c0d-2948-4af4-a097-d0fdda27e282',
              status: 'DELIVERY_REQUESTED',
              deliveryId: '29395e21-6e46-49d2-be3b-43b944203d26',
              deliveryStatus: 'COURIER_ASSIGNED',
            },
          ),
          401: unauthorizedResponse(),
          403: forbiddenResponse(),
          404: errorResponse('Заказ не найден', 'NOT_FOUND', 'Заказ не найден'),
          409: errorResponse(
            'Недопустимый переход',
            'STATUS_TRANSITION_NOT_ALLOWED',
            'Заказ в статусе DELIVERED нельзя передать в доставку',
          ),
          502: errorResponse(
            'Courier Service недоступен',
            'COURIER_UNAVAILABLE',
            'Courier Service недоступен, повторите запрос',
          ),
        },
      },
    },
    '/api/orders/{orderId}/cancel': {
      post: {
        tags: ['Orders'],
        summary: 'Отменить свой заказ (только CUSTOMER)',
        description: 'Отмена разрешена только из CREATED, PAYMENT_PENDING, PAYMENT_FAILED и PAID. После COOKING отмена через API запрещена.',
        security: [{ bearerAuth: [] }],
        parameters: [orderIdParam()],
        responses: {
          200: successResponse(
            'Заказ отменён',
            { $ref: '#/components/schemas/CancelResponse' },
            {
              id: 'e2515c0d-2948-4af4-a097-d0fdda27e282',
              status: 'CANCELLED',
              refund: 'SUCCEEDED',
              deliveryCancelled: null,
            },
          ),
          401: unauthorizedResponse(),
          403: forbiddenResponse(),
          404: errorResponse('Заказ не найден', 'NOT_FOUND', 'Заказ не найден'),
          409: errorResponse(
            'Отмена запрещена',
            'STATUS_TRANSITION_NOT_ALLOWED',
            'Заказ в статусе COOKING нельзя отменить',
          ),
        },
      },
    },
    '/api/staff/orders': {
      get: {
        tags: ['Staff'],
        summary: 'Заказы своего ресторана (только STAFF)',
        description: 'Постраничный список заказов ресторана сотрудника с составом.',
        security: [{ bearerAuth: [] }],
        parameters: orderQueryParams(),
        responses: {
          200: successResponse(
            'Список заказов ресторана',
            { $ref: '#/components/schemas/StaffOrderList' },
            { items: [orderDetailedExample], total: 1, page: 1, limit: 20 },
          ),
          401: unauthorizedResponse(),
          403: forbiddenResponse(),
          404: errorResponse(
            'Ресторан не найден',
            'RESTAURANT_NOT_FOUND',
            'Ресторан не найден',
          ),
          422: errorResponse(
            'Некорректный статус',
            'VALIDATION_ERROR',
            'Некорректный status',
          ),
        },
      },
    },
    '/payment/mock': {
      get: {
        tags: ['Orders'],
        summary: 'Завершение оплаты в режиме mock',
        description: 'Доступен только при PAYMENT_MODE=mock; переводит заказ в PAID и перенаправляет на /payment/return.',
        security: [],
        parameters: [
          {
            name: 'orderId',
            in: 'query',
            required: true,
            description: 'UUID оплачиваемого заказа',
            schema: { type: 'string', format: 'uuid' },
            example: 'e2515c0d-2948-4af4-a097-d0fdda27e282',
          },
        ],
        responses: {
          302: {
            description: 'Перенаправление на страницу возврата после оплаты',
            headers: {
              Location: {
                description: 'Относительный адрес страницы возврата',
                schema: { type: 'string' },
                example: '/payment/return?orderId=e2515c0d-2948-4af4-a097-d0fdda27e282',
              },
            },
          },
          404: errorResponse(
            'Режим не mock или заказ не найден',
            'NOT_FOUND',
            'Заказ не найден',
          ),
        },
      },
    },
    '/payment/return': {
      get: {
        tags: ['Service'],
        summary: 'Страница возврата после оплаты',
        description: 'Отдаёт public/index.html; страница запрашивает актуальный статус заказа через GET /api/orders/{orderId}.',
        security: [],
        parameters: [
          {
            name: 'orderId',
            in: 'query',
            required: false,
            description: 'UUID заказа для отображения статуса на странице',
            schema: { type: 'string', format: 'uuid' },
            example: 'e2515c0d-2948-4af4-a097-d0fdda27e282',
          },
        ],
        responses: {
          200: {
            description: 'HTML-страница возврата после оплаты',
            content: {
              'text/html': {
                schema: { type: 'string' },
                example: '<!doctype html><html lang="ru">...</html>',
              },
            },
          },
        },
      },
    },
    '/api/webhooks/courier': {
      post: {
        tags: ['Service'],
        summary: 'Входящие события Courier Service',
        description: 'Идемпотентная обработка событий по eventId; статус заказа меняется по типу события. Неизвестный eventType или заказ возвращают 200 ignored.',
        security: [{ serviceToken: [] }],
        parameters: [serviceTokenHeader()],
        requestBody: {
          required: true,
          content: jsonContent(
            { $ref: '#/components/schemas/CourierWebhookEvent' },
            {
              eventId: 'd67e1179-70f6-4390-903d-6a3b98f5563b',
              eventType: 'CourierAssigned',
              occurredAt: '2026-12-15T10:10:00.000Z',
              payload: {
                orderId: 'e2515c0d-2948-4af4-a097-d0fdda27e282',
                deliveryId: '29395e21-6e46-49d2-be3b-43b944203d26',
                courierId: '11111111-1111-4111-8111-111111111111',
                courierName: 'Иван',
                courierPhone: '+79001000001',
                estimatedMinutes: 18,
              },
            },
          ),
        },
        responses: {
          200: successResponse(
            'Событие обработано, повторено или проигнорировано',
            { $ref: '#/components/schemas/CourierWebhookResponse' },
            {
              status: 'processed',
              eventType: 'CourierAssigned',
              orderStatus: 'DELIVERING',
              refund: 'NOT_REQUIRED',
            },
          ),
          400: errorResponse(
            'Некорректное событие',
            'VALIDATION_ERROR',
            'Ожидается eventId, eventType и payload.orderId',
          ),
          401: errorResponse(
            'Не передан X-Service-Token',
            'UNAUTHORIZED',
            'Не передан X-Service-Token',
          ),
          403: errorResponse(
            'Неверный X-Service-Token',
            'FORBIDDEN',
            'Неверный X-Service-Token',
          ),
          503: errorResponse(
            'Токен сервиса не настроен',
            'SERVICE_TOKEN_NOT_CONFIGURED',
            'Токен сервиса не настроен',
          ),
        },
      },
    },
    '/api/webhooks/yookassa': {
      post: {
        tags: ['Service'],
        summary: 'Уведомления ЮKassa',
        description: 'Статус проверяется через GET /v3/payments/{id}; сумма сверяется с платежом. Всегда отвечает 200, кроме некорректного JSON.',
        security: [],
        requestBody: {
          required: true,
          content: jsonContent(
            { $ref: '#/components/schemas/YookassaNotification' },
            {
              type: 'notification',
              event: 'payment.succeeded',
              object: {
                id: '2c8f4a1e-000f-5000-9000-1a2b3c4d5e6f',
                status: 'succeeded',
                amount: { value: '28.00', currency: 'RUB' },
                metadata: { orderId: 'e2515c0d-2948-4af4-a097-d0fdda27e282' },
              },
            },
          ),
        },
        responses: {
          200: successResponse(
            'Уведомление обработано или проигнорировано',
            { $ref: '#/components/schemas/YookassaWebhookResponse' },
            {
              status: 'processed',
              eventType: 'payment.succeeded',
              orderStatus: 'PAID',
            },
          ),
          400: badJsonResponse(),
        },
      },
    },
  },
};
