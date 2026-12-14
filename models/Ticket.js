const Database = require('../config/Database');
const ServiceStatus = require('./ServiceStatus');
const bus = require('../patterns/EventBus');
const { now } = require('../utils/dates');

const SELECT = `SELECT t.*, c.full_name AS customer_name, c.area_id, c.phone AS customer_phone, e.full_name AS assignee_name,
    o.description AS outage_description, o.event_type AS outage_type, o.state AS outage_state
  FROM Ticket t JOIN Customer c ON c.customer_id = t.customer_id
  LEFT JOIN Employee e ON e.employee_id = t.assigned_to
  LEFT JOIN ServiceStatus o ON o.status_id = t.outage_id`;

// Allowed status transitions (FR-4.3)
const FLOW = {
  Open: ['InProgress', 'Resolved', 'Closed'],
  InProgress: ['Resolved'],
  Resolved: ['Closed', 'Reopened'],
  Reopened: ['InProgress', 'Resolved'],
  Closed: [],
};

class Ticket {
  static findById(id) { return Database.getInstance().get(SELECT + ' WHERE t.ticket_id = ?', id); }
  static forCustomer(customerId) { return Database.getInstance().all(SELECT + ' WHERE t.customer_id = ? ORDER BY t.ticket_id DESC', customerId); }
  static list({ status = '', type = '', assignedTo = '' } = {}) {
    const where = [], params = [];
    if (status === 'active') where.push("t.status IN ('Open','InProgress','Reopened')");
    else if (status) { where.push('t.status = ?'); params.push(status); }
    if (type) { where.push('t.type = ?'); params.push(type); }
    if (assignedTo) { where.push('t.assigned_to = ?'); params.push(Number(assignedTo)); }
    return Database.getInstance().all(SELECT + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY t.ticket_id DESC', ...params);
  }
  static comments(ticketId) {
    return Database.getInstance().all(`SELECT tc.*, u.username, u.role FROM TicketComment tc JOIN User u ON u.user_id = tc.author_id
      WHERE tc.ticket_id = ? ORDER BY tc.comment_id`, ticketId);
  }

  /**
   * UC-05 Open Ticket (FR-4.1). <<extend>> Link to Outage when there is an active outage in the area (FR-5.4).
   * Returns { ticketId, outage } or { errors }.
   */
  static open(d, byUserId) {
    const e = {};
    if (!['Technical', 'Billing', 'Complaint', 'Inquiry'].includes(d.type)) e.type = 'Choose the ticket type.';
    if (!['Low', 'Medium', 'High', 'Critical'].includes(d.priority || 'Medium')) e.priority = 'Invalid priority.';
    if (!d.subject || d.subject.trim().length < 3) e.subject = 'Subject is required (min 3 letters).';
    if (!d.description || d.description.trim().length < 10) e.description = 'Please describe the problem (min 10 letters).';
    const db = Database.getInstance();
    const customer = db.get('SELECT * FROM Customer WHERE customer_id = ?', Number(d.customer_id));
    if (!customer) e.customer_id = 'Customer not found.';
    if (Object.keys(e).length) return { errors: e };
    const outage = d.type === 'Technical' ? ServiceStatus.activeForArea(customer.area_id) : null;
    const r = db.run(`INSERT INTO Ticket (customer_id, outage_id, type, priority, subject, description) VALUES (?,?,?,?,?,?)`,
      customer.customer_id, outage ? outage.status_id : null, d.type, d.priority || 'Medium', d.subject.trim(), d.description.trim());
    const ticketId = Number(r.lastInsertRowid);
    bus.publish('ticket.opened', { customerId: customer.customer_id, ticketId, subject: d.subject.trim(), byUserId, entity: 'Ticket', entityId: ticketId });
    return { ticketId, outage };
  }

  /** FR-4.2 assign a ticket to an agent or a technical support engineer. */
  static assign(ticketId, employeeId, byUserId) {
    const t = Ticket.findById(ticketId);
    if (!t) return { error: 'Ticket not found.' };
    if (t.status === 'Closed') return { error: 'A closed ticket cannot be assigned.' };
    Database.getInstance().run('UPDATE Ticket SET assigned_to = ? WHERE ticket_id = ?', employeeId ? Number(employeeId) : null, ticketId);
    require('./AuditLog').record(byUserId, 'ASSIGN_TICKET', 'Ticket', ticketId);
    // Work starts once someone owns the ticket
    if (employeeId && ['Open', 'Reopened'].includes(t.status)) Ticket.changeStatus(ticketId, 'InProgress', byUserId);
    return { ok: true };
  }

  /** FR-4.3 status life cycle; FR-4.5 customer is notified (Observer). */
  static changeStatus(ticketId, status, byUserId, comment = '') {
    const t = Ticket.findById(ticketId);
    if (!t) return { error: 'Ticket not found.' };
    if (!FLOW[t.status].includes(status)) return { error: `Cannot move a ${t.status} ticket to ${status}.` };
    if (status === 'Resolved' && !comment.trim()) return { error: 'Please write a resolution note.' };
    const db = Database.getInstance();
    db.run('UPDATE Ticket SET status = ?, resolved_at = ? WHERE ticket_id = ?', status,
      status === 'Resolved' ? now() : (status === 'Reopened' ? null : t.resolved_at), ticketId);
    if (comment.trim()) Ticket.addComment(ticketId, byUserId, comment);
    bus.publish('ticket.statusChanged', { customerId: t.customer_id, ticketId, status, byUserId, entity: 'Ticket', entityId: ticketId });
    return { ok: true };
  }

  /** FR-4.4 comments store author and time. */
  static addComment(ticketId, authorId, text) {
    if (!text || !text.trim()) return { error: 'Comment cannot be empty.' };
    Database.getInstance().run('INSERT INTO TicketComment (ticket_id, author_id, comment) VALUES (?,?,?)', ticketId, authorId, text.trim());
    return { ok: true };
  }

  /** FR-4.6 customer confirms and rates a resolved ticket (1..5); the ticket is closed. */
  static rateAndClose(ticketId, rating, byUserId) {
    const t = Ticket.findById(ticketId);
    if (!t) return { error: 'Ticket not found.' };
    if (t.status !== 'Resolved') return { error: 'Only a resolved ticket can be confirmed and rated.' };
    const r = Number(rating);
    if (!Number.isInteger(r) || r < 1 || r > 5) return { error: 'Rating must be from 1 to 5.' };
    Database.getInstance().run("UPDATE Ticket SET rating = ? WHERE ticket_id = ?", r, ticketId);
    return Ticket.changeStatus(ticketId, 'Closed', byUserId);
  }
}
Ticket.FLOW = FLOW;
module.exports = Ticket;
