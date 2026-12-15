const bcrypt = require('bcryptjs');
const { User, USER_ROLES } = require('../database');
const {
  asyncHandler,
  fail,
  isNonEmptyString,
  serializeUser,
} = require('../utils');
const { signToken } = require('../auth');

const LOGIN_PATTERN = /^[A-Za-z0-9._-]{3,32}$/;
const PASSWORD_MIN_LENGTH = 6;
const PASSWORD_MAX_LENGTH = 72;

module.exports = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const details = [];

  if (!isNonEmptyString(body.login, 32) || !LOGIN_PATTERN.test(body.login.trim())) {
    details.push({
      field: 'login',
      message: '3-32 символа: латиница, цифры, точка, подчёркивание, дефис',
    });
  }
  if (
    typeof body.password !== 'string'
    || body.password.length < PASSWORD_MIN_LENGTH
    || body.password.length > PASSWORD_MAX_LENGTH
  ) {
    details.push({ field: 'password', message: 'Пароль от 6 до 72 символов' });
  }
  if (!USER_ROLES.includes(body.role)) {
    details.push({ field: 'role', message: 'Роль должна быть CUSTOMER или STAFF' });
  }
  if (!process.env.JWT_SECRET) {
    return fail(res, 500, 'INTERNAL_ERROR', 'JWT_SECRET не настроен');
  }
  if (details.length) {
    return fail(res, 422, 'VALIDATION_ERROR', 'Некорректные входные данные', details);
  }

  const login = body.login.trim();
  const existing = await User.findOne({ where: { login } });
  if (existing) {
    return fail(res, 409, 'LOGIN_ALREADY_EXISTS', 'Пользователь с таким логином уже существует');
  }

  let user;
  try {
    user = await User.create({
      login,
      passwordHash: await bcrypt.hash(body.password, 10),
      role: body.role,
    });
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') {
      return fail(res, 409, 'LOGIN_ALREADY_EXISTS', 'Пользователь с таким логином уже существует');
    }
    throw error;
  }

  return res.status(201).json({ token: signToken(user), user: serializeUser(user) });
});
