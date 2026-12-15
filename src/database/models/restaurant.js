module.exports = (sequelize, DataTypes) => sequelize.define('Restaurant', {
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  name: { type: DataTypes.STRING(200), allowNull: false, unique: true },
  address: { type: DataTypes.STRING(300), allowNull: false },
  latitude: { type: DataTypes.DECIMAL(9, 6), allowNull: true },
  longitude: { type: DataTypes.DECIMAL(9, 6), allowNull: true },
  ownerUserId: { type: DataTypes.UUID, allowNull: false, unique: true },
}, { tableName: 'restaurants' });
