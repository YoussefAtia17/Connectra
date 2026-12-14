const Customer = require('../models/Customer');
const Subscription = require('../models/Subscription');
const ServicePlan = require('../models/ServicePlan');
const Invoice = require('../models/Invoice');
const Payment = require('../models/Payment');
const Ticket = require('../models/Ticket');
const ServiceStatus = require('../models/ServiceStatus');
const Notification = require('../models/Notification');

/** Customer self-service portal. Every action is limited to the logged-in customer's own data. */
class PortalController {
  static #me(req) { return Customer.findById(req.session.user.customerId); }

  static home(req, res) {
    const c = PortalController.#me(req);
    const invoices = Invoice.forCustomer(c.customer_id);
    res.render('portal/home', { title: 'My account', c, sub: Subscription.current(c.customer_id),
      due: invoices.filter(i => ['Unpaid', 'Overdue'].includes(i.status)), tickets: Ticket.forCustomer(c.customer_id).slice(0, 5),
      outage: ServiceStatus.activeForArea(c.area_id), notifications: Notification.forCustomer(c.customer_id).slice(0, 5) });
  }
  // --- plan ---
  static plan(req, res) {
    const c = PortalController.#me(req);
    res.render('portal/plan', { title: 'My plan', c, sub: Subscription.current(c.customer_id), plans: ServicePlan.active() });
  }
  static subscribe(req, res) {
    const r = Subscription.subscribe(req.session.user.customerId, Number(req.body.plan_id), req.session.user.userId);
    req.session.flash = r.error ? { type: 'danger', text: r.error } : { type: 'success', text: 'Request received. Our team will contact you to schedule installation.' };
    res.redirect('/portal/plan');
  }
  static changePlan(req, res) {
    const sub = Subscription.current(req.session.user.customerId);
    const r = sub ? Subscription.changePlan(sub.subscription_id, Number(req.body.plan_id), req.session.user.userId) : { error: 'You have no subscription.' };
    req.session.flash = r.error ? { type: 'danger', text: r.error } : { type: 'success', text: `Plan change saved (effective ${r.effective}).` };
    res.redirect('/portal/plan');
  }
  // --- invoices & payment ---
  static invoices(req, res) {
    res.render('portal/invoices', { title: 'My invoices', invoices: Invoice.forCustomer(req.session.user.customerId) });
  }
  static #myInvoice(req, res) {
    const inv = Invoice.findById(req.params.id);
    if (!inv || inv.customer_id !== req.session.user.customerId) {
      res.status(404).render('error', { title: 'Not found', message: 'Invoice not found.' }); return null;
    }
    return inv;
  }
  static invoice(req, res) {
    const inv = PortalController.#myInvoice(req, res); if (!inv) return;
    res.render('billing/invoice', { title: inv.invoice_number, inv, payments: Payment.forInvoice(inv.invoice_id), portal: true });
  }
  static payForm(req, res) {
    const inv = PortalController.#myInvoice(req, res); if (!inv) return;
    res.render('portal/pay', { title: 'Pay invoice', inv, error: null });
  }
  /** UC-07 Pay invoice online */
  static pay(req, res) {
    const inv = PortalController.#myInvoice(req, res); if (!inv) return;
    const r = Payment.payOnline(inv.invoice_id, { number: req.body.number, expiry: req.body.expiry, cvv: req.body.cvv }, req.session.user.userId);
    if (r.error) return res.status(402).render('portal/pay', { title: 'Pay invoice', inv: Invoice.findById(inv.invoice_id), error: r.error });
    req.session.flash = { type: 'success', text: 'Payment successful. Thank you!' + (r.reactivated ? ' Your internet service has been reactivated.' : '') };
    res.redirect('/billing/receipt/' + r.paymentId);
  }
  // --- tickets ---
  static tickets(req, res) {
    const c = PortalController.#me(req);
    res.render('portal/tickets', { title: 'My tickets', tickets: Ticket.forCustomer(c.customer_id), outage: ServiceStatus.activeForArea(c.area_id) });
  }
  static newTicket(req, res) {
    const c = PortalController.#me(req);
    res.render('tickets/form', { title: 'New ticket', c, t: {}, errors: {}, action: '/portal/tickets', outage: ServiceStatus.activeForArea(c.area_id) });
  }
  static createTicket(req, res) {
    const c = PortalController.#me(req);
    const r = Ticket.open({ ...req.body, customer_id: c.customer_id }, req.session.user.userId);
    if (r.errors) return res.status(400).render('tickets/form', { title: 'New ticket', c, t: req.body, errors: r.errors, action: '/portal/tickets', outage: ServiceStatus.activeForArea(c.area_id) });
    req.session.flash = { type: 'success', text: `Ticket #${r.ticketId} opened.` + (r.outage ? ' It is linked to the known outage in your area; we will update you when it is fixed.' : '') };
    res.redirect('/portal/tickets/' + r.ticketId);
  }
  static #myTicket(req, res) {
    const t = Ticket.findById(req.params.id);
    if (!t || t.customer_id !== req.session.user.customerId) { res.status(404).render('error', { title: 'Not found', message: 'Ticket not found.' }); return null; }
    return t;
  }
  static ticket(req, res) {
    const t = PortalController.#myTicket(req, res); if (!t) return;
    res.render('portal/ticket', { title: 'Ticket #' + t.ticket_id, t, comments: Ticket.comments(t.ticket_id) });
  }
  static ticketComment(req, res) {
    const t = PortalController.#myTicket(req, res); if (!t) return;
    Ticket.addComment(t.ticket_id, req.session.user.userId, req.body.comment);
    res.redirect('/portal/tickets/' + t.ticket_id);
  }
  /** Confirm & rate (close) or reopen a resolved ticket */
  static ticketFeedback(req, res) {
    const t = PortalController.#myTicket(req, res); if (!t) return;
    const r = req.body.action === 'reopen'
      ? Ticket.changeStatus(t.ticket_id, 'Reopened', req.session.user.userId, req.body.comment || 'Customer says the problem is not solved.')
      : Ticket.rateAndClose(t.ticket_id, req.body.rating, req.session.user.userId);
    req.session.flash = r.error ? { type: 'danger', text: r.error } : { type: 'success', text: req.body.action === 'reopen' ? 'Ticket reopened.' : 'Thank you for your feedback!' };
    res.redirect('/portal/tickets/' + t.ticket_id);
  }
  // --- status, notifications, profile ---
  static status(req, res) {
    const c = PortalController.#me(req);
    res.render('portal/status', { title: 'Service status', c, outage: ServiceStatus.activeForArea(c.area_id), board: ServiceStatus.board() });
  }
  static notifications(req, res) {
    const list = Notification.forCustomer(req.session.user.customerId);
    Notification.markAllRead(req.session.user.customerId);
    res.render('portal/notifications', { title: 'Notifications', list });
  }
  static profile(req, res) { res.render('portal/profile', { title: 'My profile', c: PortalController.#me(req), errors: {} }); }
  static updateProfile(req, res) {
    const r = Customer.update(req.session.user.customerId, req.body, req.session.user.userId, { self: true });
    if (r.errors) return res.status(400).render('portal/profile', { title: 'My profile', c: { ...PortalController.#me(req), ...req.body }, errors: r.errors });
    req.session.flash = { type: 'success', text: 'Your contact data was updated.' };
    res.redirect('/portal/profile');
  }
}
module.exports = PortalController;
