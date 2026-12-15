const Database = require('../config/Database');
const Area = require('./Area');
const ServicePlan = require('./ServicePlan');
const bus = require('../patterns/EventBus');
const { today, now, currentMonth, nextMonth } = require('../utils/dates');

const SELECT = `SELECT s.*, p.name AS plan_name, p.speed_mbps, p.quota_gb, p.monthly_price,
    np.name AS next_plan_name, c.full_name AS customer_name, c.area_id
  FROM Subscription s JOIN ServicePlan p ON p.plan_id = s.plan_id
  LEFT JOIN ServicePlan np ON np.plan_id = s.next_plan_id
  JOIN Customer c ON c.customer_id = s.customer_id`;

class Subscription {
  static findById(id) { return Database.getInstance().get(SELECT + ' WHERE s.subscription_id = ?', id); }
  static forCustomer(customerId) { return Database.getInstance().all(SELECT + ' WHERE s.customer_id = ? ORDER BY s.subscription_id DESC', customerId); }
  /** The customer's current (not cancelled) subscription, if any. */
  static current(customerId) {
    return Database.getInstance().get(SELECT + " WHERE s.customer_id = ? AND s.status <> 'Cancelled' ORDER BY s.subscription_id DESC LIMIT 1", customerId);
  }
  static list(status = '') {
    const db = Database.getInstance();
    return status ? db.all(SELECT + ' WHERE s.status = ? ORDER BY s.subscription_id DESC', status)
                  : db.all(SELECT + ' ORDER BY s.subscription_id DESC');
  }

  /** Included use case "Check Coverage". */
  static checkCoverage(areaId) { return Area.isCovered(areaId); }

  /**
   * UC-03 Subscribe to Service Plan (FR-2.2). Returns { subscriptionId } or { error }.
   * <<include>> Check Coverage.
   */
  static subscribe(customerId, planId, byUserId) {
    const db = Database.getInstance();
    const customer = db.get('SELECT * FROM Customer WHERE customer_id = ?', customerId);
    if (!customer) return { error: 'Customer not found.' };
    if (customer.status !== 'Active') return { error: 'The customer account is inactive.' };
    const plan = ServicePlan.findById(planId);
    if (!plan || !plan.is_active) return { error: 'Please choose an active service plan.' };
    if (!Subscription.checkCoverage(customer.area_id)) return { error: 'Sorry, the service is not available in the customer\'s area yet.' };
    if (Subscription.current(customerId)) return { error: 'The customer already has a subscription. Use "Change plan" instead.' };
    const r = db.run('INSERT INTO Subscription (customer_id, plan_id, start_date, status) VALUES (?,?,?,\'Pending\')',
      customerId, planId, today());
    const id = Number(r.lastInsertRowid);
    bus.publish('subscription.created', { customerId, planName: plan.name, byUserId, entity: 'Subscription', entityId: id });
    return { subscriptionId: id };
  }

  /** Changes the state and records the date (FR-2.4). */
  static setStatus(id, status, byUserId, reason = '') {
    const s = Subscription.findById(id);
    if (!s) return { error: 'Subscription not found.' };
    const allowed = {
      Pending: ['Active', 'Cancelled'],
      Active: ['Suspended', 'Cancelled'],
      Suspended: ['Active', 'Cancelled'],
      Cancelled: [],
    };
    if (!allowed[s.status].includes(status)) return { error: `Cannot change a ${s.status} subscription to ${status}.` };
    const db = Database.getInstance();
    const ip = status === 'Active' && !s.ip_address ? `10.${s.area_id}.${Math.floor(id / 250)}.${(id % 250) + 2}` : s.ip_address;
    db.run('UPDATE Subscription SET status = ?, status_changed_at = ?, end_date = ?, ip_address = ? WHERE subscription_id = ?',
      status, now(), status === 'Cancelled' ? today() : s.end_date, ip, id);
    bus.publish('subscription.changed', { customerId: s.customer_id, status, reason, byUserId, entity: 'Subscription', entityId: id });
    return { ok: true };
  }

  /** UC-04 Change Service Plan (FR-2.3): new plan applies from the next billing month. */
  static changePlan(id, newPlanId, byUserId) {
    const s = Subscription.findById(id);
    if (!s) return { error: 'Subscription not found.' };
    if (!['Active', 'Pending'].includes(s.status)) return { error: 'Only an active or pending subscription can change plan.' };
    const plan = ServicePlan.findById(newPlanId);
    if (!plan || !plan.is_active) return { error: 'Please choose an active service plan.' };
    if (Number(newPlanId) === s.plan_id) return { error: 'The customer is already on this plan.' };
    const overdue = Database.getInstance().get(`SELECT COUNT(*) AS n FROM Invoice WHERE subscription_id = ? AND status = 'Overdue'`, id).n;
    if (overdue) return { error: 'The customer has an overdue invoice. It must be paid before changing the plan.' };
    if (s.status === 'Pending') {      // not billed yet: change immediately
      Database.getInstance().run('UPDATE Subscription SET plan_id = ?, next_plan_id = NULL, next_plan_month = NULL WHERE subscription_id = ?', newPlanId, id);
    } else {
      // the current month is billed on the old plan; the new plan starts with next month's invoice
      Database.getInstance().run('UPDATE Subscription SET next_plan_id = ?, next_plan_month = ? WHERE subscription_id = ?',
        newPlanId, nextMonth(currentMonth()), id);
    }
    bus.publish('subscription.changed', { customerId: s.customer_id, status: s.status,
      reason: `plan change to ${plan.name}${s.status === 'Pending' ? '' : ' from next billing month'}`, byUserId, entity: 'Subscription', entityId: id });
    return { ok: true, effective: s.status === 'Pending' ? 'now' : 'next month' };
  }

  /**
   * Applies scheduled plan changes that are due for the given billing month (YYYY-MM).
   * Called at the start of a billing run, so a change made in December is billed from January.
   */
  static applyScheduledChanges(month = '9999-12') {
    Database.getInstance().run(`UPDATE Subscription SET plan_id = next_plan_id, next_plan_id = NULL, next_plan_month = NULL
      WHERE next_plan_id IS NOT NULL AND status IN ('Active','Suspended')
        AND (next_plan_month IS NULL OR next_plan_month <= ?)`, month);
  }
}
module.exports = Subscription;
