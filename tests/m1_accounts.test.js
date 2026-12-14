const { test } = require('node:test');
const assert = require('node:assert/strict');
const { db, ADMIN, userId, newCustomer } = require('./helpers');
const User = require('../models/User');
const Customer = require('../models/Customer');

test('TC-01 login with valid credentials succeeds', () => {
  const r = User.authenticate('agent', 'Crm@2026');
  assert.ok(r.user); assert.equal(r.user.role, 'Agent');
});
test('TC-02 login with a wrong password is refused and shows attempts left', () => {
  const r = User.authenticate('manager', 'wrong-pass');
  assert.match(r.error, /Invalid username or password\. 4 attempt/);
});
test('TC-03 account is locked after 5 failed logins', () => {
  for (let i = 0; i < 4; i++) User.authenticate('tech2', 'bad');
  const fifth = User.authenticate('tech2', 'bad');
  assert.match(fifth.error, /locked for 15 minutes/);
  const correct = User.authenticate('tech2', 'Crm@2026');      // even the right password is refused now
  assert.match(correct.error, /locked/);
});
test('TC-05 register a customer with valid data creates the customer and the portal login', () => {
  const r = Customer.register(newCustomer(), userId('agent'));
  assert.ok(r.customerId); assert.ok(r.tempPassword);
  const c = Customer.findById(r.customerId);
  assert.equal(c.username, 'test.customer@mail.com');
  assert.ok(User.authenticate('test.customer@mail.com', r.tempPassword).user);
});
test('TC-06 register with an invalid national ID / phone shows validation errors', () => {
  const r = Customer.register(newCustomer({ national_id: '123456789012', phone: '0123', email: 'x' }), ADMIN);
  assert.ok(r.errors.national_id); assert.ok(r.errors.phone); assert.ok(r.errors.email);
});
test('TC-07 register with an existing national ID returns the existing account', () => {
  const r = Customer.register(newCustomer({ national_id: '29801011234567', email: 'other@mail.com' }), ADMIN);
  assert.equal(r.existingId, 1);
});
test('TC-08 search customers by phone, national ID and name', () => {
  assert.equal(Customer.search('01012345678')[0].full_name, 'Ahmed Ali Mahmoud');
  assert.equal(Customer.search('29903151234568')[0].full_name, 'Sara Mohamed Kamal');
  assert.ok(Customer.search('Khaled').length >= 1);
});
test('TC-09 updating a customer with an invalid phone is refused', () => {
  const r = Customer.update(2, { phone: '12345' }, ADMIN, { self: true });
  assert.ok(r.errors.phone);
  assert.ok(Customer.update(2, { phone: '01198765432', email: 'sara.new@mail.com' }, ADMIN, { self: true }).ok);
  assert.equal(Customer.findById(2).phone, '01198765432');
});
test('TC-10 deactivating a customer disables the portal login but keeps history', () => {
  Customer.setStatus(9, 'Inactive', ADMIN);
  assert.equal(Customer.findById(9).status, 'Inactive');
  assert.match(User.authenticate('mariam.essam@mail.com', 'Crm@2026').error, /disabled/);
  assert.ok(db.get('SELECT COUNT(*) n FROM Invoice i JOIN Subscription s USING (subscription_id) WHERE s.customer_id = 9').n > 0);
});
test('Admin creates a staff user with a role; duplicate username is refused', () => {
  const r = User.createStaff({ full_name: 'New Agent', username: 'agent3', email: 'agent3@connectra.eg', role: 'Agent', password: 'Start1234' }, ADMIN);
  assert.ok(r.userId);
  const dup = User.createStaff({ full_name: 'Dup', username: 'agent3', email: 'agent4@connectra.eg', role: 'Agent', password: 'Start1234' }, ADMIN);
  assert.ok(dup.errors.username);
});
