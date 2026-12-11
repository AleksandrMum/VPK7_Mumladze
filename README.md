# FoodDelivery — Order Service

Микросервис заказов, пользователей, ресторанов, оплаты и передачи доставки в Courier Service.
Node.js 22, Express, Sequelize, SQLite. Деплой на Serv00 (Passenger).

## Запуск

```bash
npm install
copy .env.example .env
npm start
```

Интерфейс — `/`, Swagger — `/api-docs`, OpenAPI JSON — `/api-docs.json`.

При изменении схемы БД удалите тестовый файл `data/order.sqlite`: таблицы создаются
заново через `sequelize.sync()` при старте.

Переменные `.env`:

```text
PORT                  порт приложения (на Serv00 задаёт Passenger)
DB_PATH               путь к файлу SQLite, по умолчанию data/order.sqlite
JWT_SECRET            секрет подписи токенов
X_SERVICE_TOKEN       токен входящего webhook Courier Service
COURIER_BASE_URL      базовый URL Courier Service
COURIER_SERVICE_TOKEN токен запросов в Courier Service (иначе X_SERVICE_TOKEN)
PAYMENT_MODE          mock или yookassa
YOOKASSA_SHOP_ID, YOOKASSA_SECRET_KEY
PUBLIC_BASE_URL       публичный HTTPS-адрес сервиса
```

## Роли

- `CUSTOMER` — создаёт заказы, оплачивает, отменяет, видит только свои заказы.
- `STAFF` — создаёт один ресторан и ведёт заказы только своего ресторана.

Роль передаётся при регистрации, JWT содержит `sub` (id пользователя) и `role`.

## API

| Метод | Путь | Доступ |
| --- | --- | --- |
| POST | `/api/auth/register` | без авторизации |
| POST | `/api/auth/login` | без авторизации |
| POST | `/api/restaurants` | STAFF |
| GET | `/api/restaurants` | любой авторизованный |
| GET | `/api/restaurants/me` | STAFF |
| POST | `/api/orders` | CUSTOMER |
| GET | `/api/orders` | CUSTOMER |
| GET | `/api/orders/{id}` | CUSTOMER |
| POST | `/api/orders/{id}/payment` | CUSTOMER |
| POST | `/api/orders/{id}/cancel` | CUSTOMER |
| GET | `/api/staff/orders` | STAFF |
| POST | `/api/orders/{id}/cooking` | STAFF |
| POST | `/api/orders/{id}/ready` | STAFF |
| POST | `/api/webhooks/courier` | `X-Service-Token` |
| POST | `/api/webhooks/yookassa` | без заголовка, проверка через ЮKassa |
| GET | `/payment/mock` | только при `PAYMENT_MODE=mock` |
| GET | `/payment/return` | страница возврата после оплаты |
| GET | `/health`, `/health/ready` | без авторизации |

Webhook Courier Service: `PUBLIC_BASE_URL/api/webhooks/courier`.
Webhook ЮKassa: `PUBLIC_BASE_URL/api/webhooks/yookassa`.

## Примеры

Регистрация сотрудника:

```bash
curl -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d "{\"login\":\"staff-1\",\"password\":\"secret123\",\"role\":\"STAFF\"}"
```

Создание ресторана (подставьте токен сотрудника):

```bash
curl -X POST http://localhost:3000/api/restaurants \
  -H "Authorization: Bearer <STAFF_TOKEN>" \
  -H "Content-Type: application/json" \
  -d "{\"name\":\"Pizza House\",\"address\":\"Smirnovsky lane 12\",\"latitude\":47.229,\"longitude\":38.915}"
```

Регистрация клиента и создание заказа:

```bash
curl -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d "{\"login\":\"customer-1\",\"password\":\"secret123\",\"role\":\"CUSTOMER\"}"

curl -X POST http://localhost:3000/api/orders \
  -H "Authorization: Bearer <CUSTOMER_TOKEN>" \
  -H "Content-Type: application/json" \
  -d "{\"restaurantId\":\"<RESTAURANT_ID>\",\"deliveryAddress\":\"Taganrog, lane 1\",\"deliveryLatitude\":47.229,\"deliveryLongitude\":38.915,\"items\":[{\"name\":\"Margherita\",\"quantity\":2,\"price\":\"12.50\"}]}"
```

Оплата и кухня:

```bash
curl -X POST http://localhost:3000/api/orders/<ORDER_ID>/payment \
  -H "Authorization: Bearer <CUSTOMER_TOKEN>"

curl -X POST http://localhost:3000/api/orders/<ORDER_ID>/cooking \
  -H "Authorization: Bearer <STAFF_TOKEN>"

curl -X POST http://localhost:3000/api/orders/<ORDER_ID>/ready \
  -H "Authorization: Bearer <STAFF_TOKEN>"
```

В режиме `mock` ссылка на оплату ведёт на `/payment/mock?orderId=...`; после неё заказ
переходит в `PAID`. В режиме `yookassa` возвращается `confirmationUrl` ЮKassa.

## Деплой

Только через `scripts/deploy.ps1`. Скрипт не загружает `.env` и файл БД.
