const Database = require('../config/Database');

/** UC-13 Generate Reports (FR-6.1 .. FR-6.4). Every method returns { title, columns, rows, summary }. */
class Report {
  static TYPES = {
    customers: 'Customer Activity Report',
    revenue: 'Revenue Report',
    tickets: 'Ticket Performance Report',
    service: 'Service Performance Report',
  };

  static generate(type, from, to) {
    if (!Report.TYPES[type]) return { error: 'Choose a report type.' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) return { error: 'Choose a valid period (From must be before To).' };
    return { type, from, to, title: Report.TYPES[type], ...Report[type](from, to + ' 23:59:59') };
  }

  static customers(from, to) {
    const db = Database.getInstance();
    const n = (sql, ...p) => db.get(sql, ...p).n;
    const summary = {
      'New customers': n('SELECT COUNT(*) n FROM Customer WHERE registered_at BETWEEN ? AND ?', from, to),
      'Active subscriptions': n("SELECT COUNT(*) n FROM Subscription WHERE status = 'Active'"),
      'Suspended subscriptions': n("SELECT COUNT(*) n FROM Subscription WHERE status = 'Suspended'"),
      'Cancelled in period': n("SELECT COUNT(*) n FROM Subscription WHERE status = 'Cancelled' AND status_changed_at BETWEEN ? AND ?", from, to),
    };
    const rows = db.all(`SELECT p.name AS plan, COUNT(s.subscription_id) AS total,
        SUM(s.status = 'Active') AS active, SUM(s.status = 'Suspended') AS suspended, SUM(s.status = 'Pending') AS pending, SUM(s.status = 'Cancelled') AS cancelled
      FROM ServicePlan p LEFT JOIN Subscription s ON s.plan_id = p.plan_id GROUP BY p.plan_id ORDER BY total DESC`);
    return { columns: ['Plan', 'Total', 'Active', 'Suspended', 'Pending', 'Cancelled'], keys: ['plan', 'total', 'active', 'suspended', 'pending', 'cancelled'], rows, summary };
  }

  static revenue(from, to) {
    const db = Database.getInstance();
    const rows = db.all(`SELECT i.billing_month AS month, p.name AS plan, COUNT(*) AS invoices,
        ROUND(SUM(i.total),2) AS billed,
        ROUND(SUM(CASE WHEN i.status = 'Paid' THEN i.total ELSE 0 END),2) AS collected,
        ROUND(SUM(CASE WHEN i.status = 'Overdue' THEN i.total ELSE 0 END),2) AS overdue
      FROM Invoice i JOIN Subscription s ON s.subscription_id = i.subscription_id JOIN ServicePlan p ON p.plan_id = s.plan_id
      WHERE i.issue_date BETWEEN ? AND ? GROUP BY i.billing_month, p.plan_id ORDER BY i.billing_month, p.name`, from, to);
    const sum = (k) => Math.round(rows.reduce((a, r) => a + (r[k] || 0), 0) * 100) / 100;
    const billed = sum('billed'), collected = sum('collected');
    return {
      columns: ['Month', 'Plan', 'Invoices', 'Billed (EGP)', 'Collected (EGP)', 'Overdue (EGP)'],
      keys: ['month', 'plan', 'invoices', 'billed', 'collected', 'overdue'], rows,
      summary: { 'Total billed (EGP)': billed, 'Total collected (EGP)': collected, 'Total overdue (EGP)': sum('overdue'),
        'Collection rate': billed ? Math.round(collected / billed * 100) + '%' : '-' },
    };
  }

  static tickets(from, to) {
    const db = Database.getInstance();
    const rows = db.all(`SELECT type, COUNT(*) AS total,
        SUM(status IN ('Resolved','Closed')) AS resolved,
        ROUND(AVG(CASE WHEN resolved_at IS NOT NULL THEN (julianday(resolved_at) - julianday(created_at)) * 24 END),1) AS avg_hours,
        SUM(resolved_at IS NOT NULL AND (julianday(resolved_at) - julianday(created_at)) * 24 <= 48) AS within_sla,
        ROUND(AVG(rating),1) AS avg_rating
      FROM Ticket WHERE created_at BETWEEN ? AND ? GROUP BY type ORDER BY total DESC`, from, to)
      .map(r => ({ ...r, sla_pct: r.resolved ? Math.round(r.within_sla / r.resolved * 100) + '%' : '-' }));
    const total = rows.reduce((a, r) => a + r.total, 0), resolved = rows.reduce((a, r) => a + r.resolved, 0);
    const rated = db.get('SELECT ROUND(AVG(rating),1) AS r FROM Ticket WHERE rating IS NOT NULL AND created_at BETWEEN ? AND ?', from, to).r;
    return {
      columns: ['Type', 'Tickets', 'Resolved', 'Avg. resolution (hours)', 'Within 48h SLA', 'Avg. rating'],
      keys: ['type', 'total', 'resolved', 'avg_hours', 'sla_pct', 'avg_rating'], rows,
      summary: { 'Total tickets': total, 'Resolved / closed': resolved, 'Open': total - resolved, 'Average rating': rated ?? '-' },
    };
  }

  static service(from, to) {
    const db = Database.getInstance();
    const rows = db.all(`SELECT a.name AS area, a.city, COUNT(s.status_id) AS events,
        SUM(s.event_type = 'Outage') AS outages,
        ROUND(SUM(CASE WHEN s.event_type = 'Outage' THEN (julianday(COALESCE(s.end_time, datetime('now','localtime'))) - julianday(s.start_time)) * 24 ELSE 0 END),1) AS downtime_h
      FROM Area a LEFT JOIN ServiceStatus s ON s.area_id = a.area_id AND s.start_time BETWEEN ? AND ?
      GROUP BY a.area_id ORDER BY downtime_h DESC, a.name`, from, to);
    return {
      columns: ['Area', 'City', 'Events', 'Outages', 'Downtime (hours)'], keys: ['area', 'city', 'events', 'outages', 'downtime_h'], rows,
      summary: { 'Areas': rows.length, 'Total outages': rows.reduce((a, r) => a + (r.outages || 0), 0),
        'Total downtime (hours)': Math.round(rows.reduce((a, r) => a + (r.downtime_h || 0), 0) * 10) / 10 },
    };
  }

  /** FR-6.5 export as CSV (opens in Excel). */
  static toCSV(report) {
    const esc = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const lines = [esc(report.title), `Period,${report.from},${report.to}`, ''];
    for (const [k, v] of Object.entries(report.summary)) lines.push(`${esc(k)},${esc(v)}`);
    lines.push('', report.columns.map(esc).join(','));
    for (const r of report.rows) lines.push(report.keys.map(k => esc(r[k] ?? 0)).join(','));
    return '﻿' + lines.join('\r\n');
  }
}
module.exports = Report;
