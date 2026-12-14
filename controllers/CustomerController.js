const Customer = require('../models/Customer');
const Area = require('../models/Area');
const Subscription = require('../models/Subscription');
const Invoice = require('../models/Invoice');
const Ticket = require('../models/Ticket');
const ServicePlan = require('../models/ServicePlan');
const Notification = require('../models/Notification');

class CustomerController {
  /** UC-02 search / list customers */
  static index(req, res) {
    const q = req.query.q || '';
    res.render('customers/index', { title: 'Customers', customers: Customer.search(q), q });
  }
  static newForm(req, res) {
    res.render('customers/form', { title: 'Register customer', c: {}, errors: {}, areas: Area.all(), isNew: true });
  }
  /** UC-08 Register customer */
  static create(req, res) {
    const r = Customer.register(req.body, req.session.user.userId);
    if (r.errors) return res.status(400).render('customers/form', { title: 'Register customer', c: req.body, errors: r.errors, areas: Area.all(), isNew: true });
    if (r.existingId) {
      req.session.flash = { type: 'warning', text: 'A customer with this national ID already exists. The existing account was opened instead.' };
      return res.redirect('/customers/' + r.existingId);
    }
    req.session.flash = { type: 'success', text: `Customer registered. Portal login sent by SMS: username ${r.username}, temporary password ${r.tempPassword}` };
    res.redirect('/customers/' + r.customerId);
  }
  /** Customer profile with subscription, invoices and tickets (FR-1.3) */
  static show(req, res) {
    const c = Customer.findById(req.params.id);
    if (!c) return res.status(404).render('error', { title: 'Not found', message: 'Customer not found.' });
    res.render('customers/show', {
      title: c.full_name, c,
      subscriptions: Subscription.forCustomer(c.customer_id), current: Subscription.current(c.customer_id),
      invoices: Invoice.forCustomer(c.customer_id), tickets: Ticket.forCustomer(c.customer_id),
      notifications: Notification.forCustomer(c.customer_id).slice(0, 8), plans: ServicePlan.active(),
    });
  }
  static editForm(req, res) {
    const c = Customer.findById(req.params.id);
    if (!c) return res.status(404).render('error', { title: 'Not found', message: 'Customer not found.' });
    res.render('customers/form', { title: 'Edit customer', c, errors: {}, areas: Area.all(), isNew: false });
  }
  static update(req, res) {
    const r = Customer.update(Number(req.params.id), req.body, req.session.user.userId);
    if (r.errors) return res.status(400).render('customers/form', { title: 'Edit customer', c: { ...req.body, customer_id: req.params.id }, errors: r.errors, areas: Area.all(), isNew: false });
    req.session.flash = { type: 'success', text: 'Customer data saved.' };
    res.redirect('/customers/' + req.params.id);
  }
  /** FR-1.5 deactivate / reactivate */
  static setStatus(req, res) {
    const status = req.body.status === 'Active' ? 'Active' : 'Inactive';
    Customer.setStatus(Number(req.params.id), status, req.session.user.userId);
    req.session.flash = { type: 'success', text: status === 'Active' ? 'Customer reactivated.' : 'Customer deactivated. History is kept.' };
    res.redirect('/customers/' + req.params.id);
  }
}
module.exports = CustomerController;
