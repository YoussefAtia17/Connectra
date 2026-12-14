const ServicePlan = require('../models/ServicePlan');

class PlanController {
  static index(req, res) { res.render('plans/index', { title: 'Service plans', plans: ServicePlan.all() }); }
  static newForm(req, res) { res.render('plans/form', { title: 'New plan', p: {}, errors: {} }); }
  static editForm(req, res) {
    const p = ServicePlan.findById(req.params.id);
    if (!p) return res.status(404).render('error', { title: 'Not found', message: 'Plan not found.' });
    res.render('plans/form', { title: 'Edit plan', p, errors: {} });
  }
  /** UC-11 Manage service plans (create / edit) */
  static save(req, res) {
    const id = req.params.id ? Number(req.params.id) : null;
    const r = ServicePlan.save(req.body, req.session.user.userId, id);
    if (r.errors) return res.status(400).render('plans/form', { title: id ? 'Edit plan' : 'New plan', p: { ...req.body, plan_id: id }, errors: r.errors });
    req.session.flash = { type: 'success', text: 'Plan saved.' };
    res.redirect('/plans');
  }
  static toggle(req, res) {
    const p = ServicePlan.findById(req.params.id);
    if (p) ServicePlan.setActive(p.plan_id, !p.is_active, req.session.user.userId);
    req.session.flash = { type: 'success', text: p && p.is_active ? 'Plan retired. Existing subscriptions keep it.' : 'Plan activated.' };
    res.redirect('/plans');
  }
}
module.exports = PlanController;
