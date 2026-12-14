const Invoice = require('../models/Invoice');
const Payment = require('../models/Payment');
const { currentMonth } = require('../utils/dates');

class BillingController {
  static index(req, res) {
    const filter = { status: req.query.status || '', month: req.query.month || '' };
    res.render('billing/index', { title: 'Billing', invoices: Invoice.list(filter), filter, month: currentMonth(),
      payments: Payment.recent(10), result: null });
  }
  /** UC-10 Generate invoices for a month */
  static generate(req, res) {
    const r = Invoice.generateMonthly(req.body.month, req.session.user.userId);
    req.session.flash = r.error ? { type: 'danger', text: r.error }
      : { type: 'success', text: `Billing run for ${req.body.month}: ${r.created} invoice(s) created, ${r.skipped} skipped (already billed), total ${r.total.toFixed(2)} EGP.` };
    res.redirect('/billing?month=' + encodeURIComponent(req.body.month || ''));
  }
  /** Overdue follow-up (FR-3.6) */
  static overdue(req, res) {
    const r = Invoice.processOverdue(req.session.user.userId);
    req.session.flash = { type: 'info', text: `Overdue check: ${r.overdue} invoice(s) marked overdue (reminders sent), ${r.suspended} subscription(s) suspended.` };
    res.redirect('/billing');
  }
  static show(req, res) {
    const inv = Invoice.findById(req.params.id);
    if (!inv) return res.status(404).render('error', { title: 'Not found', message: 'Invoice not found.' });
    res.render('billing/invoice', { title: inv.invoice_number, inv, payments: Payment.forInvoice(inv.invoice_id), portal: false });
  }
  /** FR-3.3 branch payment */
  static recordPayment(req, res) {
    const r = Payment.recordBranch(Number(req.params.id), req.body.method, req.session.user.userId);
    if (r.error) { req.session.flash = { type: 'danger', text: r.error }; return res.redirect('/billing/invoices/' + req.params.id); }
    req.session.flash = { type: 'success', text: `Payment recorded (receipt ${r.ref}).${r.reactivated ? ' The suspended subscription was reactivated.' : ''}` };
    res.redirect('/billing/receipt/' + r.paymentId);
  }
  static receipt(req, res) {
    const p = Payment.findById(req.params.id);
    if (!p) return res.status(404).render('error', { title: 'Not found', message: 'Receipt not found.' });
    const inv = Invoice.findById(p.invoice_id);
    if (req.session.user.role === 'Customer' && inv.customer_id !== req.session.user.customerId) {
      return res.status(403).render('error', { title: 'Access denied', message: 'This receipt belongs to another customer.' });
    }
    res.render('billing/receipt', { title: 'Receipt ' + p.transaction_ref, p, inv });
  }
}
module.exports = BillingController;
