const { test } = require('node:test');
const assert = require('node:assert/strict');
const { db, ADMIN, userId } = require('./helpers');
const Ticket = require('../models/Ticket');
const Employee = require('../models/Employee');

let id;
test('TC-25 customer opens a ticket; it starts Open and the customer is notified', () => {
  const before = db.get('SELECT COUNT(*) n FROM Notification WHERE customer_id = 2').n;
  const r = Ticket.open({ customer_id: 2, type: 'Billing', priority: 'Medium', subject: 'Wrong amount', description: 'Invoice total looks wrong' }, userId('sara.kamal@mail.com'));
  id = r.ticketId; assert.ok(id);
  assert.equal(Ticket.findById(id).status, 'Open');
  assert.ok(db.get('SELECT COUNT(*) n FROM Notification WHERE customer_id = 2').n > before);
});
test('TC-26 opening a ticket without subject/description shows validation errors', () => {
  const r = Ticket.open({ customer_id: 2, type: '', subject: '', description: '' }, ADMIN);
  assert.ok(r.errors.type); assert.ok(r.errors.subject); assert.ok(r.errors.description);
});
test('TC-27 a technical ticket from an area with an active outage is linked to the outage', () => {
  const r = Ticket.open({ customer_id: 1, type: 'Technical', priority: 'High', subject: 'No internet', description: 'Router red light' }, ADMIN);
  const t = Ticket.findById(r.ticketId);
  assert.ok(t.outage_id); assert.equal(r.outage.event_type, 'Outage');
});
test('TC-28 assigning a ticket to a technician moves it to In progress', () => {
  const tech = Employee.findByUserId(userId('tech'));
  assert.ok(Ticket.assign(id, tech.employee_id, userId('agent')).ok);
  const t = Ticket.findById(id);
  assert.equal(t.assigned_to, tech.employee_id); assert.equal(t.status, 'InProgress');
});
test('TC-29 resolving without a resolution note is refused; with a note it succeeds', () => {
  assert.match(Ticket.changeStatus(id, 'Resolved', userId('tech'), '').error, /note/i);
  assert.ok(Ticket.changeStatus(id, 'Resolved', userId('tech'), 'Invoice corrected').ok);
  assert.equal(Ticket.findById(id).status, 'Resolved');
});
test('TC-30 an invalid transition (Resolved -> Open) is refused', () => {
  assert.match(Ticket.changeStatus(id, 'Open', ADMIN).error, /Cannot/);
});
test('TC-31 customer reopens a resolved ticket, then rates and closes it', () => {
  const cust = userId('sara.kamal@mail.com');
  assert.ok(Ticket.changeStatus(id, 'Reopened', cust, 'Still wrong').ok);
  assert.equal(Ticket.findById(id).status, 'Reopened');
  Ticket.changeStatus(id, 'InProgress', userId('tech'));
  Ticket.changeStatus(id, 'Resolved', userId('tech'), 'Refund issued');
  assert.ok(Ticket.rateAndClose(id, 5, cust).ok);
  const t = Ticket.findById(id); assert.equal(t.status, 'Closed'); assert.equal(t.rating, 5);
});
test('A rating outside 1..5 is refused', () => {
  const t = Ticket.list({ status: 'Resolved' })[0] || Ticket.list({})[0];
  assert.ok(Ticket.rateAndClose(t.ticket_id, 9, ADMIN).error);
});
