const Database = require('../config/Database');
const Subscription = require('./Subscription');
const AuditLog = require('./AuditLog');
const bus = require('../patterns/EventBus');
const { today, addDays } = require('../utils/dates');

const VAT = 0.14;          // 14 % VAT added to the plan price
const DUE_DAYS = 15;       // FR-3.1
const GRACE_DAYS = 7;      // FR-3.6

const SELECT = `SELECT i.*, s.customer_id, s.status AS subscription_status, c.full_name AS customer_name, p.name AS plan_name
  FROM Invoice i JOIN Subscription s ON s.subscription_id = i.subscription_id
  JOIN Customer c ON c.customer_id = s.customer_id JOIN ServicePlan p ON p.plan_id = s.plan_id`;

class Invoice {
  static findById(id) { return Database.getInstance().get(SELECT + ' WHERE i.invoice_id = ?', id); }
  static forCustomer(customerId) { return Database.getInstance().all(SELECT + ' WHERE s.customer_id = ? ORDER BY i.invoice_id DESC', customerId); }
  static list({ status = '', month = '' } = {}) {
    const where = [], params = [];
    if (status) { where.push('i.status = ?'); params.push(status); }
    if (month) { where.push('i.billing_month = ?'); params.push(month); }
    return Database.getInstance().all(SELECT + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY i.invoice_id DESC', ...params);
  }

  /**
   * UC-10 Generate Invoices (FR-3.1, FR-3.2). One invoice per Active subscription for the month.
   * Skips subscriptions that already have an invoice for that month.
   */
  static generateMonthly(month, byUserId, issueDate = today()) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return { error: 'Month must be in the format YYYY-MM.' };
    const db = Database.getInstance();
    Subscription.applyScheduledChanges(month);
    const subs = db.all(`SELECT s.subscription_id, s.customer_id, p.monthly_price FROM Subscription s
      JOIN ServicePlan p ON p.plan_id = s.plan_id WHERE s.status = 'Active'`);
    let created = 0, skipped = 0, total = 0;
    db.transaction(() => {
      for (const s of subs) {
        if (db.get('SELECT 1 FROM Invoice WHERE subscription_id = ? AND billing_month = ?', s.subscription_id, month)) { skipped++; continue; }
        const amount = s.monthly_price, tax = Math.round(amount * VAT * 100) / 100, sum = Math.round((amount + tax) * 100) / 100;
        const dueDate = addDays(issueDate, DUE_DAYS);
        const r = db.run(`INSERT INTO Invoice (subscription_id, invoice_number, billing_month, issue_date, due_date, amount, tax, total)
          VALUES (?, 'TMP', ?, ?, ?, ?, ?, ?)`, s.subscription_id, month, issueDate, dueDate, amount, tax, sum);
        const id = Number(r.lastInsertRowid);
        const number = `INV-${month.replace('-', '')}-${String(id).padStart(5, '0')}`;
        db.run('UPDATE Invoice SET invoice_number = ? WHERE invoice_id = ?', number, id);
        bus.publish('invoice.generated', { customerId: s.customer_id, invoiceNumber: number, month, total: sum, dueDate });
        created++; total += sum;
      }
    });
    AuditLog.record(byUserId, 'GENERATE_INVOICES', 'Invoice', null);
    return { created, skipped, total: Math.round(total * 100) / 100 };
  }

  /**
   * Overdue processing (FR-3.6): unpaid invoices past the due date become Overdue (reminder sent);
   * if still unpaid GRACE_DAYS after the due date, the subscription is suspended.
   */
  static processOverdue(byUserId, onDate = today()) {
    const db = Database.getInstance();
    let overdue = 0, suspended = 0;
    for (const inv of db.all(SELECT + " WHERE i.status = 'Unpaid' AND i.due_date < ?", onDate)) {
      db.run("UPDATE Invoice SET status = 'Overdue' WHERE invoice_id = ?", inv.invoice_id);
      bus.publish('invoice.overdue', { customerId: inv.customer_id, invoiceNumber: inv.invoice_number });
      overdue++;
    }
    const late = db.all(SELECT + " WHERE i.status = 'Overdue' AND i.due_date < ? AND s.status = 'Active'", addDays(onDate, -GRACE_DAYS));
    const done = new Set();
    for (const inv of late) {
      if (done.has(inv.subscription_id)) continue;
      Subscription.setStatus(inv.subscription_id, 'Suspended', byUserId, `invoice ${inv.invoice_number} unpaid`);
      done.add(inv.subscription_id); suspended++;
    }
    AuditLog.record(byUserId, 'PROCESS_OVERDUE', 'Invoice', null);
    return { overdue, suspended };
  }
}
Invoice.VAT = VAT; Invoice.DUE_DAYS = DUE_DAYS; Invoice.GRACE_DAYS = GRACE_DAYS;
module.exports = Invoice;
