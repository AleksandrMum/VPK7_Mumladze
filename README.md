# FoodDelivery — Order Service

Микросервис оформления и сопровождения заказов еды в системе FoodDelivery: пользователи и роли, рестораны, заказы с расчётом стоимости, оплата, возвраты и обмен с Courier Service.

## Назначение и аудитория

**Решаемая задача.** Сервис принимает заказы клиентов, рассчитывает итоговую стоимость по позициям меню, проводит оплату через ЮKassa (или mock-режим для локальной разработки) и передаёт готовый заказ в Courier Service. Он хранит состав заказов, историю платежей, статусы и обеспечивает идемпотентную обработку событий доставки и платёжных уведомлений.

**Целевая аудитория.**

- клиенты (`CUSTOMER`) — регистрируются, выбирают ресторан, оформляют, оплачивают и отменяют свои заказы;
- сотрудники ресторанов (`STAFF`) — создают ресторан и ведут заказы своего ресторана по кухне;
- разработчики и интеграторы — используют REST API, Swagger UI и webhook-и для связи с Courier Service и ЮKassa;
- администраторы/девопсы — разворачивают сервис на Serv00 и сопровождают его.

## Возможности

### Регистрация и роли

- `POST /api/auth/register`, `POST /api/auth/login` — регистрация и вход по логину и паролю.
- Пароли хранятся только в виде хешей `bcryptjs`; для авторизации выдаётся JWT с `sub`, `login` и `role` (срок 12 часов).
- Роль `CUSTOMER`: создаёт заказы, видит только свои заказы, оплачивает и отменяет их в разрешённых статусах.
- Роль `STAFF`: создаёт один ресторан, переводит заказы своего ресторана в `COOKING` и `READY`, смотрит заказы своего ресторана.
- Защищённые методы требуют `Authorization: Bearer <JWT>`; чужой заказ или ресторан недоступен (404/403).

### Рестораны

- Сотрудник создаёт один ресторан: название, адрес, необязательные координаты.
- `GET /api/restaurants` — список ресторанов для выбора клиентом.
- `GET /api/restaurants/me` — ресторан текущего сотрудника.
- Название, адрес и координаты ресторана копируются в заказ на момент его создания.

### Заказы и расчёт стоимости

- Клиент создаёт заказ с рестораном, адресом и координатами доставки и списком позиций (название, количество, цена).
- Сумма позиций хранится в целых копейках; в API деньги передаются строками вида `"28.00"`.
- `totalPrice` рассчитывается автоматически как сумма `price × quantity` по всем позициям.
- Клиент получает список своих заказов с фильтром по статусу и пагинацией `page`/`limit`, а также детали заказа с составом.
- Сотрудник получает заказы своего ресторана с составом и фильтром по статусу.

### Оплата ЮKassa и возвраты

- `PAYMENT_MODE=mock` — локальный режим: создаётся mock-платёж, ссылка `/payment/mock?orderId=...` сразу подтверждает оплату и перенаправляет на `/payment/return`.
- `PAYMENT_MODE=yookassa` — реальный платёж через API ЮKassa: создаётся redirect-ссылка `confirmationUrl`, статус и сумма проверяются запросом `GET /v3/payments/{id}`, а не доверием телу webhook-а.
- Повторная оплата разрешена из `PAYMENT_FAILED`; при создании нового платежа заказ переходит в `PAYMENT_PENDING`.
- Отмена оплаченного заказа запускает полный возврат; при `DeliveryCancelled` от Courier Service выполняется возврат, если платёж был успешным.
- Интерфейс `paymentClient`: `createPayment`, `getPayment`, `refund`; в ЮKassa каждый POST получает новый `Idempotence-Key`.

### Обмен с Courier Service

- После `READY` сервис отправляет в Courier Service событие `OrderReady` (`POST /api/v1/webhooks/order-ready`) с адресом и координатами ресторана и доставки.
- Полученный `deliveryId` сохраняется в заказе, статус переходит в `DELIVERY_REQUESTED`; при `COURIER_ASSIGNED` заказ остаётся в `DELIVERY_REQUESTED` до входящего события `CourierAssigned`.
- Входящие события Courier Service: `CourierAssigned` → `DELIVERING`, `DeliveryCompleted` → `DELIVERED`, `DeliveryCancelled` → `CANCELLED` с возвратом; `DeliveryPickedUp` и `DeliveryStarted` статус не меняют.
- При отмене заказа с существующей доставкой вызывается `POST /api/v1/webhooks/order-cancelled`.
- Ошибки Courier Service при `ready` возвращаются как `502`, заказ остаётся в `READY`; при отмене доставки ошибка не отменяет уже отменённый заказ.

### Webhooks

- `POST /api/webhooks/courier` — входящие события Courier Service; защищён заголовком `X-Service-Token`, идемпотентен по `eventId` (таблица `ProcessedEvent`). Повторное событие возвращает `200 duplicate`, неизвестный заказ/тип — `200 ignored`.
- `POST /api/webhooks/yookassa` — HTTP-уведомления ЮKassa (`payment.succeeded`, `payment.canceled`, `refund.succeeded`); всегда отвечает `200`, статус и сумма перепроверяются через API ЮKassa.
- Все секреты читаются только из переменных окружения и не выводятся в ответах и логах.

## Архитектура

Стек: Node.js 22 (CommonJS), Express 4, Sequelize 6 + SQLite, JWT (`jsonwebtoken`), `bcryptjs`, `swagger-ui-express`, `dotenv`, `uuid`.

Структура `src`: `database/` (модели Sequelize `models/*.js`, связи и экспорт в `index.js`, константы в `constants.js`), `handlers/` (обработчики маршрутов и webhook-ов с префиксом `webhook`), `auth.js` (JWT и middleware), `orderService.js` (статусы, платежи, возвраты), `utils.js` (общие служебные функции), `routes.js` и `webhooks.js` (только маршруты), `courierClient.js`, `paymentClient.js`, `openapi.js`.

Схема компонентов (PlantUML): [docs/diagrams/architecture.puml](docs/diagrams/architecture.puml).

![Схема компонентов Order Service](docs/diagrams/architecture.png)

Сервис состоит из веб-слоя Express (`app.js`), маршрутов и обработчиков, бизнес-операций заказа/платежа, моделей Sequelize над SQLite и двух внешних адаптеров — `paymentClient.js` (ЮKassa) и `courierClient.js` (Courier Service). Swagger UI и JSON-описание отдаются из `src/openapi.js`.

## Статусная модель

Статусы заказа:

| Статус | Значение |
| --- | --- |
| `CREATED` | Заказ создан, ожидает оплаты |
| `PAYMENT_PENDING` | Платёж создан, ожидается подтверждение |
| `PAID` | Заказ оплачен |
| `COOKING` | Заказ готовится в ресторане |
| `READY` | Заказ готов к передаче в доставку |
| `DELIVERY_REQUESTED` | Заявка передана в Courier Service |
| `DELIVERING` | Курьер назначен, доставка выполняется |
| `DELIVERED` | Заказ доставлен |
| `CANCELLED` | Заказ отменён |
| `PAYMENT_FAILED` | Оплата не прошла; можно повторить оплату |

Допустимые переходы:

```text
CREATED             → PAYMENT_PENDING | CANCELLED
PAYMENT_PENDING     → PAID | PAYMENT_FAILED | CANCELLED
PAYMENT_FAILED      → PAYMENT_PENDING | CANCELLED
PAID                → COOKING | CANCELLED
COOKING             → READY | CANCELLED
READY               → DELIVERY_REQUESTED | CANCELLED
DELIVERY_REQUESTED  → DELIVERING | CANCELLED
DELIVERING          → DELIVERED | CANCELLED
DELIVERED           → конечный статус
CANCELLED           → конечный статус
```

- Отмена клиентом через API разрешена только из `CREATED`, `PAYMENT_PENDING`, `PAYMENT_FAILED` и `PAID`; из `COOKING` и далее — `409 STATUS_TRANSITION_NOT_ALLOWED`.
- События Courier Service: `CourierAssigned` переводит `DELIVERY_REQUESTED → DELIVERING`, `DeliveryCompleted` — `DELIVERY_REQUESTED`/`DELIVERING → DELIVERED`, `DeliveryCancelled` — `DELIVERY_REQUESTED`/`DELIVERING → CANCELLED` с возвратом при успешном платеже.
- `DELIVERED` и `CANCELLED` — конечные статусы.

## Эндпоинты

Полное описание запросов, ответов, схем и примеров — в **[Swagger UI `/api-docs`](http://localhost:3000/api-docs)** (локально) и по публичному адресу **[/api-docs](https://order-service.mumladze-a13.serv00.net/api-docs)**; машинночитаемое описание — `GET /api-docs.json`.

| Метод | Путь | Назначение | Доступ |
| --- | --- | --- | --- |
| GET | `/health` | Проверка работы приложения | без авторизации |
| GET | `/health/ready` | Проверка доступности БД | без авторизации |
| POST | `/api/auth/register` | Регистрация пользователя и выдача JWT | без авторизации |
| POST | `/api/auth/login` | Вход по логину и паролю | без авторизации |
| POST | `/api/restaurants` | Создать ресторан | STAFF |
| GET | `/api/restaurants` | Список ресторанов | любой авторизованный |
| GET | `/api/restaurants/me` | Свой ресторан сотрудника | STAFF |
| POST | `/api/orders` | Создать заказ и рассчитать `totalPrice` | CUSTOMER |
| GET | `/api/orders` | Свои заказы (`status`, `page`, `limit`) | CUSTOMER |
| GET | `/api/orders/{orderId}` | Детали своего заказа | CUSTOMER |
| POST | `/api/orders/{orderId}/payment` | Создать платёж | CUSTOMER |
| POST | `/api/orders/{orderId}/cancel` | Отменить свой заказ | CUSTOMER |
| GET | `/api/staff/orders` | Заказы своего ресторана (`status`, `page`, `limit`) | STAFF |
| POST | `/api/orders/{orderId}/cooking` | Перевести заказ в `COOKING` | STAFF |
| POST | `/api/orders/{orderId}/ready` | Перевести в `READY` и создать доставку | STAFF |
| POST | `/api/webhooks/courier` | Webhook Courier Service | `X-Service-Token` |
| POST | `/api/webhooks/yookassa` | Webhook ЮKassa | проверка через API ЮKassa |
| GET | `/payment/mock` | Завершение оплаты в mock-режиме | только при `PAYMENT_MODE=mock` |
| GET | `/payment/return` | Страница возврата после оплаты | без авторизации |
| GET | `/api-docs`, `/api-docs.json` | Swagger UI и OpenAPI JSON | без авторизации |

Webhook-и для внешних сервисов: `PUBLIC_BASE_URL/api/webhooks/courier` и `PUBLIC_BASE_URL/api/webhooks/yookassa`.

## Переменные окружения

Значения задаются только в локальном `.env` или окружении сервера; в репозиторий секреты не попадают. В `.env.example` перечислены только имена:

| Переменная | Назначение |
| --- | --- |
| `PORT` | Порт прослушивания (на Serv00 передаёт Passenger) |
| `DB_PATH` | Путь к файлу SQLite (по умолчанию `data/order.sqlite`) |
| `JWT_SECRET` | Секрет подписи JWT |
| `X_SERVICE_TOKEN` | Токен входящего webhook Courier Service |
| `COURIER_BASE_URL` | Базовый URL Courier Service |
| `COURIER_SERVICE_TOKEN` | Токен исходящих запросов в Courier Service (если не задан, берётся `X_SERVICE_TOKEN`) |
| `PAYMENT_MODE` | Режим оплаты: `mock` или `yookassa` |
| `YOOKASSA_SHOP_ID` | Идентификатор магазина ЮKassa |
| `YOOKASSA_SECRET_KEY` | Секретный ключ ЮKassa |
| `PUBLIC_BASE_URL` | Публичный HTTPS-адрес сервиса для `return_url` и ссылок |

## Локальный запуск

Требуется Node.js 22 и npm.

```bash
npm install
cp .env.example .env
npm start
```

В PowerShell копирование файла: `Copy-Item .env.example .env`. Заполните `.env` значениями переменных из таблицы выше (секреты не коммитьте).

После запуска:

- веб-интерфейс — `http://localhost:3000/`;
- Swagger UI — `http://localhost:3000/api-docs`;
- OpenAPI JSON — `http://localhost:3000/api-docs.json`;
- проверка — `GET http://localhost:3000/health` и `GET /health/ready`.

Таблицы SQLite создаются автоматически через `sequelize.sync()` при старте. При изменении схемы удалите тестовый файл базы (`data/order.sqlite` или файл из `DB_PATH`) и перезапустите сервис.

### Запуск в режиме mock

Для локальной разработки без ЮKassa установите в `.env` переменную `PAYMENT_MODE` в состояние `mock` (остальные значения, включая `PUBLIC_BASE_URL`, при необходимости укажите для локального адреса). Ключи `YOOKASSA_SHOP_ID` и `YOOKASSA_SECRET_KEY` в mock-режиме не используются.

После `POST /api/orders/{orderId}/payment` сервер вернёт относительный `confirmationUrl` вида `/payment/mock?orderId=<id>`; переход по нему подтверждает платёж и перенаправляет на `/payment/return?orderId=<id>`. Для реальной оплаты установите `PAYMENT_MODE` в состояние `yookassa` и заполните ключи магазина.

## Развёртывание

Сервис размещается на Serv00 (Phusion Passenger, HTTPS, Node.js 22). Passenger загружает `app.js` и передаёт порт через `process.env.PORT`; файл SQLite и `.env` создаются на сервере отдельно и не загружаются из репозитория.

Деплой выполняется только через `scripts/deploy.ps1`:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\deploy.ps1
```

Скрипт собирает `app.js`, `package.json`, `package-lock.json`, `src` и `public`, загружает архив по SSH/SCP, устанавливает production-зависимости и перезапускает приложение. Значения переменных окружения и файл базы скриптом не затрагиваются.

## Ссылки

- Репозиторий: [https://github.com/AleksandrMum/VPK7_Mumladze](https://github.com/AleksandrMum/VPK7_Mumladze)
- Swagger UI (публичный сервис): [https://order-service.mumladze-a13.serv00.net/api-docs](https://order-service.mumladze-a13.serv00.net/api-docs)
- OpenAPI JSON (публичный сервис): [https://order-service.mumladze-a13.serv00.net/api-docs.json](https://order-service.mumladze-a13.serv00.net/api-docs.json)
- PlantUML-схема компонентов: [docs/diagrams/architecture.puml](docs/diagrams/architecture.puml)
