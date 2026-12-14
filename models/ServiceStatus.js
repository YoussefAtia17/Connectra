const Database = require('../config/Database');
const bus = require('../patterns/EventBus');
const { now } = require('../utils/dates');

class ServiceStatus {
  /** Active event (outage / maintenance / degraded) in an area, or undefined. */
  static activeForArea(areaId) {
    return Database.getInstance().get("SELECT * FROM ServiceStatus WHERE area_id = ? AND state = 'Active' ORDER BY status_id DESC LIMIT 1", areaId);
  }
  static findById(id) { return Database.getInstance().get('SELECT s.*, a.name AS area_name FROM ServiceStatus s JOIN Area a ON a.area_id = s.area_id WHERE status_id = ?', id); }

  /** FR-5.1: current status of every area: Normal, Degraded, Outage or Maintenance. */
  static board() {
    return Database.getInstance().all(`SELECT a.*,
        (SELECT event_type FROM ServiceStatus s WHERE s.area_id = a.area_id AND s.state = 'Active' ORDER BY status_id DESC LIMIT 1) AS event_type,
        (SELECT description FROM ServiceStatus s WHERE s.area_id = a.area_id AND s.state = 'Active' ORDER BY status_id DESC LIMIT 1) AS description,
        (SELECT start_time FROM ServiceStatus s WHERE s.area_id = a.area_id AND s.state = 'Active' ORDER BY status_id DESC LIMIT 1) AS start_time
      FROM Area a ORDER BY a.city, a.name`).map(a => ({ ...a, status: a.event_type || 'Normal' }));
  }
  static history(limit = 50) {
    return Database.getInstance().all(`SELECT s.*, a.name AS area_name, a.city,
        (SELECT COUNT(*) FROM Ticket t WHERE t.outage_id = s.status_id) AS ticket_count
      FROM ServiceStatus s JOIN Area a ON a.area_id = s.area_id ORDER BY s.status_id DESC LIMIT ?`, limit);
  }

  /** FR-5.2 record an event; FR-5.4 notify all customers in the area. */
  static record({ area_id, event_type, description }, byUserId) {
    const e = {};
    if (!area_id) e.area_id = 'Choose an area.';
    if (!['Outage', 'Maintenance', 'Degraded'].includes(event_type)) e.event_type = 'Choose the event type.';
    if (!description || description.trim().length < 5) e.description = 'Describe the event (min 5 letters).';
    if (Object.keys(e).length) return { errors: e };
    if (ServiceStatus.activeForArea(area_id)) return { errors: { area_id: 'This area already has an active event. Resolve it first.' } };
    const db = Database.getInstance();
    const r = db.run('INSERT INTO ServiceStatus (area_id, event_type, description, start_time) VALUES (?,?,?,?)',
      Number(area_id), event_type, description.trim(), now());
    const id = Number(r.lastInsertRowid);
    for (const c of db.all("SELECT customer_id FROM Customer WHERE area_id = ? AND status = 'Active'", Number(area_id))) {
      bus.publish('outage.started', { customerId: c.customer_id, description: `${event_type} - ${description.trim()}` });
    }
    require('./AuditLog').record(byUserId, 'RECORD_OUTAGE', 'ServiceStatus', id);
    return { statusId: id };
  }

  /** Ends an event: notifies the area and resolves the tickets linked to it. */
  static resolve(id, byUserId) {
    const db = Database.getInstance();
    const ev = ServiceStatus.findById(id);
    if (!ev || ev.state !== 'Active') return { error: 'Event not found or already resolved.' };
    db.run("UPDATE ServiceStatus SET state = 'Resolved', end_time = ? WHERE status_id = ?", now(), id);
    for (const c of db.all("SELECT customer_id FROM Customer WHERE area_id = ? AND status = 'Active'", ev.area_id)) {
      bus.publish('outage.resolved', { customerId: c.customer_id });
    }
    const Ticket = require('./Ticket');
    let tickets = 0;
    for (const t of db.all("SELECT ticket_id FROM Ticket WHERE outage_id = ? AND status IN ('Open','InProgress','Reopened')", id)) {
      Ticket.changeStatus(t.ticket_id, 'Resolved', byUserId, 'Resolved automatically: the area outage was fixed.');
      tickets++;
    }
    require('./AuditLog').record(byUserId, 'RESOLVE_OUTAGE', 'ServiceStatus', id);
    return { ok: true, tickets };
  }
}
module.exports = ServiceStatus;
