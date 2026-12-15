require('dotenv').config();

const express = require('express');
const swaggerUi = require('swagger-ui-express');
const { sequelize } = require('./src/database');
const apiRoutes = require('./src/routes');
const webhookRoutes = require('./src/webhooks');
const paymentMockHandler = require('./src/handlers/paymentMock');
const openapi = require('./src/openapi');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);
app.use(express.json({ limit: '100kb' }));

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/health/ready', async (req, res) => {
  try {
    await sequelize.authenticate();
    res.json({ status: 'ok' });
  } catch (error) {
    res.status(503).json({ status: 'unavailable' });
  }
});

app.use('/api/webhooks', webhookRoutes);
app.use('/api', apiRoutes);

app.get('/payment/mock', paymentMockHandler);
app.get('/payment/return', (req, res) => {
  res.sendFile(require('path').join(__dirname, 'public', 'index.html'));
});

app.get('/api-docs.json', (req, res) => res.json(openapi));
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openapi));

app.use(express.static(require('path').join(__dirname, 'public')));

app.use((req, res, next) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({
      error: { code: 'NOT_FOUND', message: 'Маршрут не найден' },
    });
  }
  next();
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Некорректный JSON' },
    });
  }
  if (err.name === 'SequelizeValidationError') {
    return res.status(422).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Некорректные данные',
        details: err.errors.map((item) => ({ field: item.path, message: item.message })),
      },
    });
  }
  const status = Number(err.status) || 500;
  if (status >= 500) console.error('Ошибка:', err.message);
  res.status(status).json({
    error: {
      code: err.code || (status >= 500 ? 'INTERNAL_ERROR' : 'BAD_REQUEST'),
      message: status >= 500 ? 'Внутренняя ошибка' : err.message,
    },
  });
});

async function start() {
  await sequelize.sync();
  const port = process.env.PORT || 3000;
  app.listen(port, () => {
    console.log(`Order Service слушает порт ${port}`);
  });
}

start().catch((error) => {
  console.error('Не удалось запустить сервис:', error.message);
  process.exit(1);
});

module.exports = app;
