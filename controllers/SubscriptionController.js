const Subscription = require('../models/Subscription');

class SubscriptionController {
  static index(req, res) {
    const status = req.query.status || '';
    res.render('subscriptions/index', { title: 'Subscriptions', subs: Subscription.list(status), status });
  }
  /** UC-03 Subscribe (staff, from the customer profile) */
  static create(req, res) {
    const r = Subscription.subscribe(Number(req.body.customer_id), Number(req.body.plan_id), req.session.user.userId);
    req.session.flash = r.error ? { type: 'danger', text: r.error } : { type: 'success', text: 'Subscription created with status Pending (waiting for installation).' };
    res.redirect('/customers/' + req.body.customer_id);
  }
  /** Activate after installation, suspend, cancel (FR-2.4, FR-2.5) */
  static setStatus(req, res) {
    const s = Subscription.findById(req.params.id);
    if (!s) return res.status(404).render('error', { title: 'Not found', message: 'Subscription not found.' });
    const r = Subscription.setStatus(s.subscription_id, req.body.status, req.session.user.userId, req.body.reason || '');
    req.session.flash = r.error ? { type: 'danger', text: r.error } : { type: 'success', text: `Subscription is now ${req.body.status}.` };
    res.redirect('/customers/' + s.customer_id);
  }
  /** UC-04 Change service plan */
  static changePlan(req, res) {
    const s = Subscription.findById(req.params.id);
    if (!s) return res.status(404).render('error', { title: 'Not found', message: 'Subscription not found.' });
    const r = Subscription.changePlan(s.subscription_id, Number(req.body.plan_id), req.session.user.userId);
    req.session.flash = r.error ? { type: 'danger', text: r.error } : { type: 'success', text: `Plan change saved (effective ${r.effective}).` };
    res.redirect('/customers/' + s.customer_id);
  }
}
module.exports = SubscriptionController;
