const Database = require('../config/Database');
class AuditLog {
  static record(userId, action, entity = null, entityId = null, ip = null) {
    Database.getInstance().run('INSERT INTO AuditLog (user_id, action, entity, entity_id, ip_address) VALUES (?,?,?,?,?)',
      userId ?? null, action, entity, entityId, ip);
  }
  static recent(limit = 100) {
    return Database.getInstance().all(`SELECT a.*, u.username FROM AuditLog a LEFT JOIN User u ON u.user_id = a.user_id
      ORDER BY a.log_id DESC LIMIT ?`, limit);
  }
}
module.exports = AuditLog;
