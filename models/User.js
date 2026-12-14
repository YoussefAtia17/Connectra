const crypto = require('node:crypto');
const Database = require('../config/Database');
const AuditLog = require('./AuditLog');
const { now } = require('../utils/dates');

const MAX_FAILED = 5;          // NFR-2: lock after 5 failed logins
const LOCK_MINUTES = 15;

class User {
  static hashPassword(password) {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${hash}`;
  }
  static verifyPassword(password, stored) {
    const [salt, hash] = stored.split(':');
    const test = crypto.scryptSync(password, salt, 64);
    return crypto.timingSafeEqual(test, Buffer.from(hash, 'hex'));
  }
  static validatePassword(pw) {
    return typeof pw === 'string' && pw.length >= 8 && /[A-Za-z]/.test(pw) && /\d/.test(pw);
  }

  static create({ username, email, password, role }) {
    const db = Database.getInstance();
    const r = db.run('INSERT INTO User (username, email, password_hash, role) VALUES (?,?,?,?)',
      username.trim().toLowerCase(), email.trim().toLowerCase(), User.hashPassword(password), role);
    return Number(r.lastInsertRowid);
  }
  static findById(id) { return Database.getInstance().get('SELECT * FROM User WHERE user_id = ?', id); }
  static findByUsername(u) { return Database.getInstance().get('SELECT * FROM User WHERE username = ?', String(u || '').trim().toLowerCase()); }
  static exists(username, email) {
    return Database.getInstance().get('SELECT user_id FROM User WHERE username = ? OR email = ?',
      String(username).trim().toLowerCase(), String(email).trim().toLowerCase());
  }

  /**
   * UC-01 Login. Returns { user } on success or { error } on failure.
   * Locks the account for 15 minutes after 5 failed attempts.
   */
  static authenticate(username, password, ip = null) {
    const db = Database.getInstance();
    const user = User.findByUsername(username);
    if (!user) return { error: 'Invalid username or password.' };
    if (user.status === 'Disabled') return { error: 'This account is disabled. Please contact the administrator.' };
    if (user.locked_until && user.locked_until > now()) {
      return { error: `Account locked after ${MAX_FAILED} failed attempts. Try again after ${user.locked_until.slice(11, 16)}.` };
    }
    if (user.status === 'Locked' && !user.locked_until) return { error: 'This account is locked by the administrator.' };
    if (!User.verifyPassword(password || '', user.password_hash)) {
      const failed = user.failed_logins + 1;
      if (failed >= MAX_FAILED) {
        const until = new Date(Date.now() + LOCK_MINUTES * 60000);
        const s = require('../utils/dates').fmtDateTime(until);
        db.run("UPDATE User SET failed_logins = 0, locked_until = ?, status = 'Locked' WHERE user_id = ?", s, user.user_id);
        AuditLog.record(user.user_id, 'ACCOUNT_LOCKED', 'User', user.user_id, ip);
        return { error: `Too many failed attempts. The account is locked for ${LOCK_MINUTES} minutes.` };
      }
      db.run('UPDATE User SET failed_logins = ? WHERE user_id = ?', failed, user.user_id);
      return { error: `Invalid username or password. ${MAX_FAILED - failed} attempt(s) left.` };
    }
    db.run("UPDATE User SET failed_logins = 0, locked_until = NULL, status = 'Active', last_login = ? WHERE user_id = ?", now(), user.user_id);
    AuditLog.record(user.user_id, 'LOGIN', 'User', user.user_id, ip);
    return { user: User.findById(user.user_id) };
  }

  // ---- UC-12 Manage Users & Roles (staff accounts) ----
  static staffList() {
    return Database.getInstance().all(`SELECT u.*, e.employee_id, e.full_name, e.department, e.job_title, e.phone
      FROM User u JOIN Employee e ON e.user_id = u.user_id ORDER BY u.user_id`);
  }
  static createStaff(data, byUserId) {
    const errors = {};
    const roles = ['Agent', 'TechSupport', 'Billing', 'Manager', 'Admin'];
    if (!data.full_name || data.full_name.trim().length < 3) errors.full_name = 'Full name is required (min 3 letters).';
    if (!/^[a-z0-9._]{3,30}$/i.test(data.username || '')) errors.username = 'Username: 3-30 letters, digits, dot or underscore.';
    if (!/^\S+@\S+\.\S+$/.test(data.email || '')) errors.email = 'Valid e-mail is required.';
    if (!roles.includes(data.role)) errors.role = 'Choose a role.';
    if (!User.validatePassword(data.password)) errors.password = 'Password: at least 8 characters with letters and digits.';
    if (!errors.username && !errors.email && User.exists(data.username, data.email)) errors.username = 'Username or e-mail is already used.';
    if (Object.keys(errors).length) return { errors };
    const db = Database.getInstance();
    const dept = { Agent: 'Customer Care', TechSupport: 'Technical', Billing: 'Finance', Manager: 'Management', Admin: 'IT' }[data.role];
    const title = { Agent: 'Customer Service Agent', TechSupport: 'Technical Support Engineer', Billing: 'Billing Officer', Manager: 'Manager', Admin: 'System Administrator' }[data.role];
    const userId = db.transaction(() => {
      const id = User.create(data);
      db.run('INSERT INTO Employee (user_id, full_name, department, job_title, phone, hire_date) VALUES (?,?,?,?,?,date(\'now\'))',
        id, data.full_name.trim(), dept, title, data.phone || null);
      return id;
    });
    AuditLog.record(byUserId, 'CREATE_USER', 'User', userId);
    return { userId };
  }
  static setStatus(userId, status, byUserId) {
    Database.getInstance().run('UPDATE User SET status = ?, locked_until = NULL, failed_logins = 0 WHERE user_id = ?', status, userId);
    AuditLog.record(byUserId, status === 'Active' ? 'UNLOCK_USER' : 'LOCK_USER', 'User', userId);
  }
  static changePassword(userId, newPassword, byUserId) {
    if (!User.validatePassword(newPassword)) return { error: 'Password: at least 8 characters with letters and digits.' };
    Database.getInstance().run('UPDATE User SET password_hash = ? WHERE user_id = ?', User.hashPassword(newPassword), userId);
    AuditLog.record(byUserId, 'CHANGE_PASSWORD', 'User', userId);
    return { ok: true };
  }
}
module.exports = User;
