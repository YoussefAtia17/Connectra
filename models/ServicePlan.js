const Database = require('../config/Database');
const AuditLog = require('./AuditLog');

class ServicePlan {
  static all() { return Database.getInstance().all('SELECT * FROM ServicePlan ORDER BY is_active DESC, monthly_price'); }
  static active() { return Database.getInstance().all('SELECT * FROM ServicePlan WHERE is_active = 1 ORDER BY monthly_price'); }
  static findById(id) { return Database.getInstance().get('SELECT * FROM ServicePlan WHERE plan_id = ?', id); }

  static validate(d, id = null) {
    const e = {};
    if (!d.name || d.name.trim().length < 2) e.name = 'Plan name is required.';
    if (!(Number(d.speed_mbps) > 0) || !Number.isInteger(Number(d.speed_mbps))) e.speed_mbps = 'Speed must be a positive whole number.';
    if (d.quota_gb !== '' && d.quota_gb != null && !(Number(d.quota_gb) > 0)) e.quota_gb = 'Quota must be positive (leave empty for unlimited).';
    if (d.monthly_price === '' || d.monthly_price == null || !(Number(d.monthly_price) >= 0)) e.monthly_price = 'Price must be zero or more.';
    if (!e.name) {
      const dup = Database.getInstance().get('SELECT plan_id FROM ServicePlan WHERE lower(name) = lower(?) AND plan_id <> ?', d.name.trim(), id || -1);
      if (dup) e.name = 'A plan with this name already exists.';
    }
    return e;
  }

  /** UC-11: create or edit a plan (FR-2.1). */
  static save(d, byUserId, id = null) {
    const errors = ServicePlan.validate(d, id);
    if (Object.keys(errors).length) return { errors };
    const db = Database.getInstance();
    const quota = d.quota_gb === '' || d.quota_gb == null ? null : Number(d.quota_gb);
    if (id) {
      db.run('UPDATE ServicePlan SET name=?, speed_mbps=?, quota_gb=?, monthly_price=?, description=? WHERE plan_id=?',
        d.name.trim(), Number(d.speed_mbps), quota, Number(d.monthly_price), d.description || null, id);
      AuditLog.record(byUserId, 'UPDATE_PLAN', 'ServicePlan', id);
      return { planId: id };
    }
    const r = db.run('INSERT INTO ServicePlan (name, speed_mbps, quota_gb, monthly_price, description) VALUES (?,?,?,?,?)',
      d.name.trim(), Number(d.speed_mbps), quota, Number(d.monthly_price), d.description || null);
    AuditLog.record(byUserId, 'CREATE_PLAN', 'ServicePlan', Number(r.lastInsertRowid));
    return { planId: Number(r.lastInsertRowid) };
  }

  /** Retire (hide from new subscriptions) or re-activate a plan. Existing subscriptions keep it. */
  static setActive(id, active, byUserId) {
    Database.getInstance().run('UPDATE ServicePlan SET is_active = ? WHERE plan_id = ?', active ? 1 : 0, id);
    AuditLog.record(byUserId, active ? 'ACTIVATE_PLAN' : 'RETIRE_PLAN', 'ServicePlan', id);
  }
}
module.exports = ServicePlan;
