const { USER_ROLES } = require('../constants');

module.exports = (sequelize, DataTypes) => sequelize.define('User', {
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  login: {
    type: DataTypes.STRING(32),
    allowNull: false,
    unique: true,
    validate: { is: /^[A-Za-z0-9._-]{3,32}$/ },
  },
  passwordHash: { type: DataTypes.STRING(100), allowNull: false },
  role: {
    type: DataTypes.STRING(16),
    allowNull: false,
    validate: { isIn: [USER_ROLES] },
  },
}, { tableName: 'users' });
