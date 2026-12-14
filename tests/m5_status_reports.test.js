const { test } = require('node:test');
const assert = require('node:assert/strict');
const { db, ADMIN, userId } = require('./helpers');
const ServiceStatus = require('../models/ServiceStatus');
const Report = require('../models/Report');
const Subscription = require('../models/Subscription');
const NetworkMonitor = require('../patterns/NetworkMonitor');

test('TC-32 recording an outage notifies every customer in the area', () => {
  const inArea = db.get("SELECT COUNT(*) n FROM Customer WHERE area_id = 3 AND status = 'Active'").n;
  const q = "SELECT COUNT(*) n FROM Notification WHERE message LIKE 'Service alert%Fiber cut%'";
  const before = db.get(q).n;
  const r = ServiceStatus.record({ area_id: 3, event_type: 'Outage', description: 'Fiber cut on Road 9' }, userId('tech'));
  assert.ok(r.statusId);
  assert.equal(db.get(q).n - before, inArea);
});
test('TC-33 a second active event for the same area is refused', () => {
  assert.match(ServiceStatus.record({ area_id: 3, event_type: 'Maintenance', description: 'Planned upgrade' }, ADMIN).errors.area_id, /already/);
});
test('TC-34 resolving an outage resolves its linked tickets and notifies customers', () => {
  const active = ServiceStatus.activeForArea(1);       // Nasr City power outage in the seed
  const linked = db.all("SELECT ticket_id FROM Ticket WHERE outage_id = ? AND status NOT IN ('Resolved','Closed')", active.status_id);
  assert.ok(linked.length > 0);
  assert.ok(ServiceStatus.resolve(active.status_id, userId('tech')).ok);
  for (const t of linked) assert.equal(db.get('SELECT status FROM Ticket WHERE ticket_id = ?', t.ticket_id).status, 'Resolved');
  assert.equal(ServiceStatus.activeForArea(1), undefined);
});
test('TC-35 line check reports Down during an outage and Blocked when suspended', () => {
  const ok = Subscription.current(2);
  assert.equal(NetworkMonitor.checkLine(ok, null).state, 'Online');
  assert.equal(NetworkMonitor.checkLine(ok, { event_type: 'Outage' }).state, 'Down');
  assert.equal(NetworkMonitor.checkLine(Subscription.current(4), null).state, 'Blocked');
});
test('TC-36 revenue report for a period shows billed and collected totals', () => {
  const r = Report.generate('revenue', '2026-10-01', '2026-12-31');
  assert.ok(r.rows.length > 0);
  const billed = db.get("SELECT ROUND(SUM(total),2) s FROM Invoice WHERE issue_date BETWEEN '2026-10-01' AND '2026-12-31'").s;
  assert.equal(Math.round(r.rows.reduce((a, x) => a + x.billed, 0) * 100) / 100, billed);
});
test('TC-37 a report with "from" after "to" is refused', () => {
  assert.ok(Report.generate('customers', '2026-12-31', '2026-01-01').error);
});
test('TC-38 report export produces CSV with a header row', () => {
  const r = Report.generate('tickets', '2026-01-01', '2026-12-31');
  const csv = Report.toCSV(r);
  const lines = csv.replace(/^\uFEFF/, '').split('\r\n');
  assert.equal(lines[0], r.title);
  assert.ok(lines.includes(r.columns.join(',')));
});
