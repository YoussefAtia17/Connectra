const { test } = require('node:test');
const assert = require('node:assert/strict');
const { db, ADMIN, userId, newCustomer } = require('./helpers');
const ServicePlan = require('../models/ServicePlan');
const Customer = require('../models/Customer');
const Subscription = require('../models/Subscription');
const { currentMonth, nextMonth } = require('../utils/dates');

test('TC-11 admin creates a new service plan', () => {
  const r = ServicePlan.save({ name: 'Student 50', speed_mbps: '50', quota_gb: '200', monthly_price: '300' }, ADMIN);
  assert.ok(r.planId);
  assert.ok(ServicePlan.active().some(p => p.name === 'Student 50'));
});
test('TC-12 a duplicate plan name or a negative price is refused', () => {
  const r = ServicePlan.save({ name: 'home 100', speed_mbps: '10', quota_gb: '', monthly_price: '-5' }, ADMIN);
  assert.ok(r.errors.name); assert.ok(r.errors.monthly_price);
});
test('TC-13 subscribe a customer in a covered area creates a Pending subscription', () => {
  const c = Customer.register(newCustomer(), userId('agent'));
  const r = Subscription.subscribe(c.customerId, 2, userId('agent'));
  assert.ok(r.subscriptionId);
  assert.equal(Subscription.findById(r.subscriptionId).status, 'Pending');
});
test('TC-14 subscribing in an area that is not covered is refused', () => {
  const c = Customer.register(newCustomer({ national_id: '29901011234777', email: 'cap@mail.com', area_id: 6 }), ADMIN);
  const r = Subscription.subscribe(c.customerId, 2, ADMIN);
  assert.match(r.error, /not available/);
});
test('TC-15 activating a pending subscription assigns an IP address', () => {
  const s = Subscription.current(12);                 // Tamer: pending installation in the seed
  assert.equal(s.status, 'Pending');
  assert.ok(Subscription.setStatus(s.subscription_id, 'Active', userId('tech')).ok);
  const after = Subscription.findById(s.subscription_id);
  assert.equal(after.status, 'Active'); assert.ok(after.ip_address);
});
test('TC-16 changing plan is blocked while an invoice is overdue', () => {
  // Sara's December invoice (due 2026-12-16) becomes overdue on 2026-12-18; she is still Active (7-day grace)
  require('../models/Invoice').processOverdue(ADMIN, '2026-12-18');
  const s = Subscription.current(2);
  assert.equal(s.status, 'Active');
  const r = Subscription.changePlan(s.subscription_id, 3, ADMIN);
  assert.match(r.error, /overdue/);
});
test('TC-17 plan change on an active subscription applies from the next billing month', () => {
  const s = Subscription.current(1);                  // Ahmed: Home 100, active
  const r = Subscription.changePlan(s.subscription_id, 4, ADMIN);
  assert.equal(r.effective, 'next month');
  const after = Subscription.findById(s.subscription_id);
  assert.equal(after.plan_name, 'Home 100'); assert.equal(after.next_plan_name, 'Super 200');
  const thisMonth = currentMonth();
  Subscription.applyScheduledChanges(thisMonth);      // billing this month: still the old plan
  assert.equal(Subscription.findById(s.subscription_id).plan_name, 'Home 100');
  Subscription.applyScheduledChanges(nextMonth(thisMonth)); // next month's billing: new plan
  assert.equal(Subscription.findById(s.subscription_id).plan_name, 'Super 200');
});
test('Invalid state change (Cancelled -> Active) is refused', () => {
  const s = Subscription.current(11);
  Subscription.setStatus(s.subscription_id, 'Cancelled', ADMIN);
  assert.match(Subscription.setStatus(s.subscription_id, 'Active', ADMIN).error, /Cannot change/);
});
