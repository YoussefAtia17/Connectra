const Database = require('../config/Database');
class Area {
  static all() { return Database.getInstance().all('SELECT * FROM Area ORDER BY city, name'); }
  static findById(id) { return Database.getInstance().get('SELECT * FROM Area WHERE area_id = ?', id); }
  static isCovered(id) { const a = Area.findById(id); return !!(a && a.is_covered); }
}
module.exports = Area;
