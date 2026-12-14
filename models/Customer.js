const Database = require('../config/Database');
const User = require('./User');
const Area = require('./Area');
const AuditLog = require('./AuditLog');
const bus = require('../patterns/EventBus');

class Customer {
  /** Validation rules for customer data (FR-1.1). Returns an object of field -> message. */
  static validate(d, { partial = false } = {}) {
    const e = {};
    if (!partial) {
      if (!/^\d{14}$/.test(d.national_id || '')) e.national_id = 'National ID must be exactly 14 digits.';
      if (!d.area_id || !Area.findById(Number(d.area_id))) e.area_id = 'Choose a service area.';
    }
    if (!d.full_name || d.full_name.trim().length < 3) e.full_name = 'Full name is required (min 3 letters).';
    if (!/^01[0125]\d{8}$/.test(d.phone || '')) e.phone = 'Phone must be an Egyptian mobile number (11 digits, starts with 010/011/012/015).';
    if (!/^\S+@\S+\.\S+$/.test(d.email || '')) e.email = 'Enter a valid e-mail address.';
    if (!d.address || d.address.trim().length < 5) e.address = 'Installation address is required.';
    return e;
  }

  /**
   * UC-08 Register Customer.
   * Returns { customerId, username, tempPassword } | { errors } | { existingId } (national ID already registered).
   */
  static register(d, byUserId) {
    const errors = Customer.validate(d);
    if (Object.keys(errors).length) return { errors };
    const db = Database.getInstance();
    const existing = db.get('SELECT customer_id FROM Customer WHERE national_id = ?', d.national_id);
    if (existing) return { existingId: existing.customer_id };
    if (User.exists(d.email, d.email)) return { errors: { email: 'This e-mail is already used by another account.' } };

    const tempPassword = 'Net' + d.national_id.slice(-4) + '@' + Math.floor(100 + Math.random() * 900);
    const customerId = db.transaction(() => {
      const userId = User.create({ username: d.email, email: d.email, password: tempPassword, role: 'Customer' });
      const r = db.run(`INSERT INTO Customer (user_id, area_id, national_id, full_name, phone, email, address, date_of_birth)
        VALUES (?,?,?,?,?,?,?,?)`, userId, Number(d.area_id), d.national_id, d.full_name.trim(), d.phone,
        d.email.trim().toLowerCase(), d.address.trim(), d.date_of_birth || null);
      return Number(r.lastInsertRowid);
    });
    bus.publish('customer.registered', { customerId, username: d.email.trim().toLowerCase(), tempPassword,
      byUserId, entity: 'Customer', entityId: customerId });
    return { customerId, username: d.email.trim().toLowerCase(), tempPassword };
  }

  /** UC-02 search by name, national ID, phone or customer ID (FR-1.3). */
  static search(q = '') {
    const db = Database.getInstance();
    const base = `SELECT c.*, a.name AS area_name, a.city,
        (SELECT p.name FROM Subscription s JOIN ServicePlan p ON p.plan_id = s.plan_id
          WHERE s.customer_id = c.customer_id AND s.status <> 'Cancelled' ORDER BY s.subscription_id DESC LIMIT 1) AS plan_name
      FROM Customer c JOIN Area a ON a.area_id = c.area_id`;
    q = String(q).trim();
    if (!q) return db.all(base + ' ORDER BY c.customer_id DESC');
    const like = `%${q}%`;
    return db.all(base + ` WHERE c.full_name LIKE ? OR c.national_id LIKE ? OR c.phone LIKE ? OR c.customer_id = ?
      ORDER BY c.customer_id DESC`, like, like, like, Number(q) || -1);
  }

  static findById(id) {
    return Database.getInstance().get(`SELECT c.*, a.name AS area_name, a.city, u.username, u.status AS user_status
      FROM Customer c JOIN Area a ON a.area_id = c.area_id LEFT JOIN User u ON u.user_id = c.user_id
      WHERE c.customer_id = ?`, id);
  }
  static findByUserId(userId) {
    const c = Database.getInstance().get('SELECT customer_id FROM Customer WHERE user_id = ?', userId);
    return c ? Customer.findById(c.customer_id) : null;
  }

  /** FR-1.4: staff update all personal data; customer (self = true) only phone and e-mail. */
  static update(id, d, byUserId, { self = false } = {}) {
    const current = Customer.findById(id);
    if (!current) return { errors: { general: 'Customer not found.' } };
    const merged = self ? { ...current, phone: d.phone, email: d.email } : { ...current, ...d };
    const errors = Customer.validate(merged, { partial: true });
    if (!self && (!merged.area_id || !Area.findById(Number(merged.area_id)))) errors.area_id = 'Choose a service area.';
    if (Object.keys(errors).length) return { errors };
    const db = Database.getInstance();
    db.run(`UPDATE Customer SET full_name = ?, phone = ?, email = ?, address = ?, area_id = ?, date_of_birth = ?
      WHERE customer_id = ?`, merged.full_name.trim(), merged.phone, merged.email.trim().toLowerCase(),
      merged.address.trim(), Number(merged.area_id), merged.date_of_birth || null, id);
    AuditLog.record(byUserId, 'UPDATE_CUSTOMER', 'Customer', id);
    return { ok: true };
  }

  /** FR-1.5: deactivate / reactivate, history is kept. */
  static setStatus(id, status, byUserId) {
    const db = Database.getInstance();
    const c = Customer.findById(id);
    if (!c) return;
    db.run('UPDATE Customer SET status = ? WHERE customer_id = ?', status, id);
    if (c.user_id) db.run('UPDATE User SET status = ? WHERE user_id = ?', status === 'Active' ? 'Active' : 'Disabled', c.user_id);
    AuditLog.record(byUserId, status === 'Active' ? 'REACTIVATE_CUSTOMER' : 'DEACTIVATE_CUSTOMER', 'Customer', id);
  }
}
module.exports = Customer;
