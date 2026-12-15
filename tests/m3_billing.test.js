const { test } = require('node:test');
const assert = require('node:assert/strict');
const { db, ADMIN, userId, newCustomer } = require('./helpers');
const Customer = require('../models/Customer');
const { currentMonth, nextMonth } = require('../utils/dates');
const Invoice = require('../models/Invoice');
const Payment = require('../models/Payment');
const Subscription = require('../models/Subscription');
const { PaymentGateway } = require('../patterns/PaymentGateway');

const GOOD = { number: '4242 4242 4242 4242', expiry: '12/29', cvv: '123' };
const DECLINED = { number: '4000 0000 0000 0002', expiry: '12/29', cvv: '123' };

test('TC-18 monthly billing creates one invoice per active subscription with 14% VAT', () => {
  const active = db.get("SELECT COUNT(*) n FROM Subscription WHERE status = 'Active'").n;
  const r = Invoice.generateMonthly('2027-01', userId('billing'), '2027-01-01');
  assert.equal(r.created, active);
  const inv = db.get("SELECT i.*, p.monthly_price FROM Invoice i JOIN Subscription s USING (subscription_id) JOIN ServicePlan p USING (plan_id) WHERE billing_month = '2027-01' LIMIT 1");
  assert.equal(inv.total, Math.round(inv.monthly_price * 1.14 * 100) / 100);
  assert.equal(inv.due_date, '2027-01-16');
});
test('TC-19 running the billing again for the same month creates no duplicates', () => {
  const r = Invoice.generateMonthly('2027-01', userId('billing'), '2027-01-01');
  assert.equal(r.created, 0); assert.ok(r.skipped > 0);
});
test('TC-20 online payment with an approved card marks the invoice Paid', () => {
  const inv = Invoice.list({ status: 'Unpaid' })[0];
  const r = Payment.payOnline(inv.invoice_id, GOOD, ADMIN);
  assert.ok(r.paymentId); assert.match(r.ref, /^TXN-/);
  assert.equal(Invoice.findById(inv.invoice_id).status, 'Paid');
});
test('TC-21 online payment with a declined card keeps the invoice unpaid', () => {
  const inv = Invoice.list({ status: 'Unpaid' })[0];
  const r = Payment.payOnline(inv.invoice_id, DECLINED, ADMIN);
  assert.match(r.error, /declined/);
  assert.equal(Invoice.findById(inv.invoice_id).status, 'Unpaid');
  assert.match(Payment.payOnline(inv.invoice_id, { ...GOOD, number: '1234' }, ADMIN).error, /Invalid card/);
});
test('TC-22 overdue check marks late invoices Overdue and suspends after the 7-day grace period', () => {
  // December invoices are due 2026-12-16: on 12-18 they are overdue, after 12-23 (7-day grace) the line is suspended
  const r1 = Invoice.processOverdue(userId('billing'), '2026-12-18');
  assert.ok(r1.overdue > 0); assert.equal(r1.suspended, 0);
  const r2 = Invoice.processOverdue(userId('billing'), '2026-12-24');
  assert.ok(r2.suspended > 0);
});
test('TC-23 paying all overdue invoices reactivates a suspended subscription', () => {
  const s = Subscription.current(4);                 // Nour
  assert.equal(s.status, 'Suspended');
  let last;
  for (const inv of Invoice.forCustomer(4).filter(i => ['Overdue', 'Unpaid'].includes(i.status)).reverse()) {
    last = Payment.payOnline(inv.invoice_id, GOOD, ADMIN);
  }
  assert.equal(last.reactivated, true);
  assert.equal(Subscription.current(4).status, 'Active');
});
test('TC-24 branch cash payment recorded by the billing officer', () => {
  const inv = Invoice.list({ status: 'Overdue' })[0] || Invoice.list({ status: 'Unpaid' })[0];
  const r = Payment.recordBranch(inv.invoice_id, 'Cash', userId('billing'));
  assert.ok(r.paymentId);
  assert.equal(Invoice.findById(inv.invoice_id).status, 'Paid');
  assert.match(Payment.recordBranch(inv.invoice_id, 'Cash', userId('billing')).error, /already Paid/);
});
test('Delegation: the payment gateway can be replaced at runtime', () => {
  class AlwaysDecline extends PaymentGateway { charge() { return { approved: false, reason: 'Gateway offline' }; } }
  const old = Payment.gateway;
  Payment.setGateway(new AlwaysDecline());
  const inv = Invoice.list({ status: 'Unpaid' })[0] || Invoice.list({ status: 'Overdue' })[0];
  assert.match(Payment.payOnline(inv.invoice_id, GOOD, ADMIN).error, /Gateway offline/);
  Payment.setGateway(old);
});
test('TC-17 a plan change is billed on the old plan this month and on the new plan next month', () => {
  const c = Customer.register(newCustomer({ national_id: '29901011230017', email: 'plan.change@mail.com', phone: '01099990017' }), ADMIN);
  const subId = Subscription.subscribe(c.customerId, 2, ADMIN).subscriptionId;      // Home 70 = 400 EGP
  Subscription.setStatus(subId, 'Active', ADMIN);
  assert.equal(Subscription.changePlan(subId, 4, ADMIN).effective, 'next month');     // Super 200 = 900 EGP
  const amountFor = m => db.get('SELECT amount FROM Invoice WHERE subscription_id = ? AND billing_month = ?', subId, m).amount;
  const thisMonth = currentMonth(), next = nextMonth(thisMonth);
  Invoice.generateMonthly(thisMonth, userId('billing'));
  assert.equal(amountFor(thisMonth), 400);
  Invoice.generateMonthly(next, userId('billing'));
  assert.equal(amountFor(next), 900);
});
