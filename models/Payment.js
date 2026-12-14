const Database = require('../config/Database');
const Invoice = require('./Invoice');
const Subscription = require('./Subscription');
const bus = require('../patterns/EventBus');
const { SandboxPaymentGateway } = require('../patterns/PaymentGateway');

class Payment {
  /** The gateway object that payments are DELEGATED to. It can be replaced at runtime. */
  static gateway = new SandboxPaymentGateway();
  static setGateway(g) { Payment.gateway = g; }

  static forInvoice(invoiceId) { return Database.getInstance().all('SELECT * FROM Payment WHERE invoice_id = ? ORDER BY payment_id DESC', invoiceId); }
  static findById(id) { return Database.getInstance().get('SELECT * FROM Payment WHERE payment_id = ?', id); }
  static recent(limit = 50) {
    return Database.getInstance().all(`SELECT pay.*, i.invoice_number, c.full_name AS customer_name FROM Payment pay
      JOIN Invoice i ON i.invoice_id = pay.invoice_id JOIN Subscription s ON s.subscription_id = i.subscription_id
      JOIN Customer c ON c.customer_id = s.customer_id ORDER BY pay.payment_id DESC LIMIT ?`, limit);
  }

  static #checkPayable(invoice) {
    if (!invoice) return 'Invoice not found.';
    if (!['Unpaid', 'Overdue'].includes(invoice.status)) return `This invoice is already ${invoice.status}.`;
    return null;
  }

  /** UC-07 Pay Invoice online. The card charge is delegated to the Payment Gateway (FR-3.4). */
  static payOnline(invoiceId, card, byUserId) {
    const invoice = Invoice.findById(invoiceId);
    const err = Payment.#checkPayable(invoice);
    if (err) return { error: err };
    const result = Payment.gateway.charge(invoice.total, card);       // <-- delegation
    if (!result.approved) {
      Database.getInstance().run(`INSERT INTO Payment (invoice_id, amount, method, status, recorded_by) VALUES (?,?,'Card','Failed',?)`,
        invoiceId, invoice.total, byUserId);
      return { error: `Payment declined: ${result.reason}.` };
    }
    return Payment.#complete(invoice, 'Card', result.transactionRef, byUserId);
  }

  /** Branch payment recorded by the Billing Officer (FR-3.3). */
  static recordBranch(invoiceId, method, byUserId) {
    const invoice = Invoice.findById(invoiceId);
    const err = Payment.#checkPayable(invoice);
    if (err) return { error: err };
    if (!['Cash', 'Card', 'Wallet', 'BankTransfer'].includes(method)) return { error: 'Choose a payment method.' };
    const ref = 'BR-' + Date.now().toString(36).toUpperCase() + Math.floor(Math.random() * 1e4);
    return Payment.#complete(invoice, method, ref, byUserId);
  }

  /** Records the payment, marks the invoice Paid and <<extend>> reactivates a suspended subscription (FR-3.7). */
  static #complete(invoice, method, ref, byUserId) {
    const db = Database.getInstance();
    const r = db.run(`INSERT INTO Payment (invoice_id, amount, method, transaction_ref, status, recorded_by) VALUES (?,?,?,?,'Success',?)`,
      invoice.invoice_id, invoice.total, method, ref, byUserId);
    db.run("UPDATE Invoice SET status = 'Paid' WHERE invoice_id = ?", invoice.invoice_id);
    const paymentId = Number(r.lastInsertRowid);
    bus.publish('payment.received', { customerId: invoice.customer_id, amount: invoice.total, invoiceNumber: invoice.invoice_number,
      ref, byUserId, entity: 'Payment', entityId: paymentId });
    let reactivated = false;
    const sub = Subscription.findById(invoice.subscription_id);
    const stillOverdue = db.get("SELECT COUNT(*) AS n FROM Invoice WHERE subscription_id = ? AND status = 'Overdue'", invoice.subscription_id).n;
    if (sub.status === 'Suspended' && stillOverdue === 0) {
      Subscription.setStatus(sub.subscription_id, 'Active', byUserId, 'all overdue invoices paid');
      reactivated = true;
    }
    return { paymentId, ref, reactivated };
  }
}
module.exports = Payment;
