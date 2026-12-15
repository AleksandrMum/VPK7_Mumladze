module.exports = (sequelize, DataTypes) => sequelize.define('ProcessedEvent', {
  eventId: { type: DataTypes.STRING(64), primaryKey: true },
  eventType: { type: DataTypes.STRING(64), allowNull: false },
  receivedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
}, { tableName: 'processed_events', timestamps: false });
