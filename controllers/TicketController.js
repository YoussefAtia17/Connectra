const Ticket = require('../models/Ticket');
const Employee = require('../models/Employee');
const Customer = require('../models/Customer');

class TicketController {
  static index(req, res) {
    const filter = { status: req.query.status ?? 'active', type: req.query.type || '', assignedTo: req.query.mine ? req.session.user.employeeId : '' };
    res.render('tickets/index', { title: 'Tickets', tickets: Ticket.list(filter), filter, mine: !!req.query.mine });
  }
  static newForm(req, res) {
    const c = Customer.findById(req.query.customer_id);
    if (!c) { req.session.flash = { type: 'warning', text: 'Open the customer profile first, then choose "New ticket".' }; return res.redirect('/customers'); }
    res.render('tickets/form', { title: 'New ticket', c, t: {}, errors: {}, action: '/tickets' });
  }
  /** UC-05 Open ticket (agent on behalf of the customer) */
  static create(req, res) {
    const r = Ticket.open(req.body, req.session.user.userId);
    if (r.errors) return res.status(400).render('tickets/form', { title: 'New ticket', c: Customer.findById(req.body.customer_id), t: req.body, errors: r.errors, action: '/tickets' });
    req.session.flash = { type: r.outage ? 'warning' : 'success',
      text: `Ticket #${r.ticketId} opened.` + (r.outage ? ` It was linked to the active outage in the area: ${r.outage.description}.` : '') };
    res.redirect('/tickets/' + r.ticketId);
  }
  static show(req, res) {
    const t = Ticket.findById(req.params.id);
    if (!t) return res.status(404).render('error', { title: 'Not found', message: 'Ticket not found.' });
    res.render('tickets/show', { title: 'Ticket #' + t.ticket_id, t, comments: Ticket.comments(t.ticket_id),
      employees: Employee.assignable(), next: Ticket.FLOW[t.status].filter(s => s !== 'Reopened') });
  }
  static assign(req, res) {
    const r = Ticket.assign(Number(req.params.id), req.body.employee_id, req.session.user.userId);
    req.session.flash = r.error ? { type: 'danger', text: r.error } : { type: 'success', text: 'Ticket assigned.' };
    res.redirect('/tickets/' + req.params.id);
  }
  /** UC-09 Resolve ticket (status changes) */
  static setStatus(req, res) {
    const r = Ticket.changeStatus(Number(req.params.id), req.body.status, req.session.user.userId, req.body.comment || '');
    req.session.flash = r.error ? { type: 'danger', text: r.error } : { type: 'success', text: `Ticket status changed to ${req.body.status}. The customer was notified.` };
    res.redirect('/tickets/' + req.params.id);
  }
  static comment(req, res) {
    const r = Ticket.addComment(Number(req.params.id), req.session.user.userId, req.body.comment);
    if (r.error) req.session.flash = { type: 'danger', text: r.error };
    res.redirect('/tickets/' + req.params.id);
  }
}
module.exports = TicketController;
