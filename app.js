const express = require('express');
const swaggerUi = require('swagger-ui-express');
const { sequelize } = require('./src/models');
const apiRoutes = require('./src/routes');
const webhookRoutes = require('./src/webhooks');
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
  console.error('Ошибка:', err.message);
  res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Внутренняя ошибка' },
  });
});

async function start() {
  await sequelize.sync();
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, () => {
    console.log(`Order Service слушает порт ${port}`);
  });
}

if (require.main === module) {
  start().catch((error) => {
    console.error('Не удалось запустить сервис:', error.message);
    process.exit(1);
  });
}

module.exports = app;
