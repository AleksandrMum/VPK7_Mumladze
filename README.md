# FoodDelivery — Order Service

Микросервис оформления заказов, оплаты и передачи доставки в Courier Service.
Node.js 22, Express, Sequelize, SQLite. Деплой на Serv00 (Passenger).

## Запуск

```bash
npm install
copy .env.example .env
npm start
```

Заполните `.env`. Локально по умолчанию: `http://localhost:3000`.
Интерфейс — `/`, Swagger — `/api-docs`, OpenAPI JSON — `/api-docs.json`.

Основные переменные:

```text
PORT                  порт приложения (на Serv00 задаёт Passenger)
DB_PATH               путь к файлу SQLite, по умолчанию data/order.sqlite
JWT_SECRET            секрет подписи токенов заказчика
X_SERVICE_TOKEN       токен служебных методов и входящего webhook Courier Service
COURIER_BASE_URL      базовый URL Courier Service
COURIER_SERVICE_TOKEN токен для запросов в Courier Service (иначе X_SERVICE_TOKEN)
PICKUP_ADDRESS, PICKUP_LATITUDE, PICKUP_LONGITUDE  ресторан по умолчанию
PAYMENT_MODE          mock или yookassa
YOOKASSA_SHOP_ID, YOOKASSA_SECRET_KEY
PUBLIC_BASE_URL       публичный HTTPS-адрес сервиса
```

## API

| Метод | Путь | Доступ |
| --- | --- | --- |
| POST | `/api/auth/login` | без авторизации |
| POST | `/api/orders` | Bearer JWT |
| GET | `/api/orders` | Bearer JWT |
| GET | `/api/orders/{id}` | Bearer JWT |
| POST | `/api/orders/{id}/payment` | Bearer JWT |
| POST | `/api/orders/{id}/cancel` | Bearer JWT |
| POST | `/api/orders/{id}/cooking` | `X-Service-Token` |
| POST | `/api/orders/{id}/ready` | `X-Service-Token` |
| POST | `/api/webhooks/courier` | `X-Service-Token` |
| POST | `/api/webhooks/yookassa` | без заголовка, проверка через ЮKassa |
| GET | `/payment/mock` | только при `PAYMENT_MODE=mock` |
| GET | `/payment/return` | страница возврата после оплаты |
| GET | `/health`, `/health/ready` | без авторизации |

Webhook Courier Service: `PUBLIC_BASE_URL/api/webhooks/courier`.
Webhook ЮKassa: `PUBLIC_BASE_URL/api/webhooks/yookassa`.

## Примеры

Вход:

```bash
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d "{\"customerId\":\"demo-customer\"}"
```

Создание заказа (подставьте токен):

```bash
curl -X POST http://localhost:3000/api/orders \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d "{\"restaurantName\":\"Pizza House\",\"deliveryAddress\":\"Smirnovsky lane 12\",\"deliveryLatitude\":47.229,\"deliveryLongitude\":38.915,\"items\":[{\"name\":\"Margherita\",\"quantity\":2,\"price\":\"12.50\"}]}"
```

Оплата и служебные переходы:

```bash
curl -X POST http://localhost:3000/api/orders/<ORDER_ID>/payment \
  -H "Authorization: Bearer <TOKEN>"

curl -X POST http://localhost:3000/api/orders/<ORDER_ID>/cooking \
  -H "X-Service-Token: <SERVICE_TOKEN>"

curl -X POST http://localhost:3000/api/orders/<ORDER_ID>/ready \
  -H "X-Service-Token: <SERVICE_TOKEN>"
```

В режиме `mock` ссылка на оплату ведёт на `/payment/mock?orderId=...`; после неё
заказ переходит в `PAID`. В режиме `yookassa` возвращается `confirmationUrl` ЮKassa,
статус подтверждается webhook-ом или страницей возврата.

## Деплой

Только по явной просьбе, через `scripts/deploy.ps1`. Скрипт не загружает `.env`
и файл БД; их нужно подготовить на сервере один раз.
