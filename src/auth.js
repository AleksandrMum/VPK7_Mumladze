const jwt = require('jsonwebtoken');
const { USER_ROLES } = require('./database');
const { fail } = require('./utils');

function signToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, login: user.login },
    process.env.JWT_SECRET,
    { expiresIn: '12h' },
  );
}

function auth(req, res, next) {
  const header = req.get('Authorization') || '';
  const [, token] = header.split(' ');
  if (!token) {
    return fail(res, 401, 'UNAUTHORIZED', 'Требуется Authorization: Bearer <token>');
  }
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    if (!payload.sub || !USER_ROLES.includes(payload.role)) {
      return fail(res, 401, 'UNAUTHORIZED', 'Токен недействителен или истёк');
    }
    req.user = { id: payload.sub, role: payload.role, login: payload.login };
    return next();
  } catch (error) {
    return fail(res, 401, 'UNAUTHORIZED', 'Токен недействителен или истёк');
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return fail(res, 401, 'UNAUTHORIZED', 'Требуется авторизация');
    }
    if (!roles.includes(req.user.role)) {
      return fail(res, 403, 'FORBIDDEN', 'Недостаточно прав');
    }
    return next();
  };
}

module.exports = { signToken, auth, requireRole };
