const ServiceStatus = require('../models/ServiceStatus');
const Area = require('../models/Area');
const Customer = require('../models/Customer');
const Subscription = require('../models/Subscription');
const networkMonitor = require('../patterns/NetworkMonitor');

class StatusController {
  /** UC-06 Check service status (staff view) */
  static index(req, res) {
    let line = null, lineCustomer = null;
    if (req.query.customer) {
      lineCustomer = Customer.search(req.query.customer)[0] || null;
      if (lineCustomer) {
        const sub = Subscription.current(lineCustomer.customer_id);
        line = networkMonitor.checkLine(sub, ServiceStatus.activeForArea(lineCustomer.area_id));
      } else line = { state: 'Not found', detail: 'No customer matches the search.' };
    }
    res.render('status/index', { title: 'Service status', board: ServiceStatus.board(), history: ServiceStatus.history(20),
      areas: Area.all(), errors: {}, e: {}, line, lineCustomer, q: req.query.customer || '' });
  }
  /** FR-5.2 record an outage / maintenance event */
  static record(req, res) {
    const r = ServiceStatus.record(req.body, req.session.user.userId);
    if (r.errors) {
      return res.status(400).render('status/index', { title: 'Service status', board: ServiceStatus.board(), history: ServiceStatus.history(20),
        areas: Area.all(), errors: r.errors, e: req.body, line: null, lineCustomer: null, q: '' });
    }
    req.session.flash = { type: 'warning', text: 'Event recorded. All customers in the area were notified.' };
    res.redirect('/status');
  }
  static resolve(req, res) {
    const r = ServiceStatus.resolve(Number(req.params.id), req.session.user.userId);
    req.session.flash = r.error ? { type: 'danger', text: r.error } : { type: 'success', text: `Event resolved. Customers notified, ${r.tickets} linked ticket(s) resolved.` };
    res.redirect('/status');
  }
}
module.exports = StatusController;
