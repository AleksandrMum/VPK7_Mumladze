const bcrypt = require('bcryptjs');
const { User } = require('../database');
const {
  asyncHandler,
  fail,
  isNonEmptyString,
  serializeUser,
} = require('../utils');
const { signToken } = require('../auth');

module.exports = asyncHandler(async (req, res) => {
  const body = req.body || {};
  if (!isNonEmptyString(body.login, 32) || typeof body.password !== 'string') {
    return fail(res, 401, 'INVALID_CREDENTIALS', 'Неверный логин или пароль');
  }
  if (!process.env.JWT_SECRET) {
    return fail(res, 500, 'INTERNAL_ERROR', 'JWT_SECRET не настроен');
  }

  const user = await User.findOne({ where: { login: body.login.trim() } });
  const passwordMatches = user ? await bcrypt.compare(body.password, user.passwordHash) : false;
  if (!user || !passwordMatches) {
    return fail(res, 401, 'INVALID_CREDENTIALS', 'Неверный логин или пароль');
  }

  return res.json({ token: signToken(user), user: serializeUser(user) });
});
