const Database = require('../config/Database');
class Employee {
  static findByUserId(userId) { return Database.getInstance().get('SELECT * FROM Employee WHERE user_id = ?', userId); }
  /** Employees who can be assigned tickets (agents and technical support). */
  static assignable() {
    return Database.getInstance().all(`SELECT e.*, u.role FROM Employee e JOIN User u ON u.user_id = e.user_id
      WHERE u.role IN ('Agent','TechSupport') AND u.status = 'Active' ORDER BY u.role, e.full_name`);
  }
}
module.exports = Employee;
