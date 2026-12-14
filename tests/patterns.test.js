const { test } = require('node:test');
const assert = require('node:assert/strict');
require('./helpers');
const Database = require('../config/Database');
const EventBus = require('../patterns/EventBus');
const { luhnValid } = require('../patterns/PaymentGateway');

test('Singleton: getInstance always returns the same Database object and new is blocked', () => {
  assert.equal(Database.getInstance(), Database.getInstance());
  assert.throws(() => new Database());
});
test('Observer: every subscribed observer receives a published event', () => {
  const got = [];
  const a = { update: (e, d) => got.push(['a', e, d.x]) }, b = { update: (e, d) => got.push(['b', e, d.x]) };
  EventBus.subscribe('test.event', a); EventBus.subscribe('test.event', b);
  EventBus.publish('test.event', { x: 1 });
  EventBus.unsubscribe('test.event', b);
  EventBus.publish('test.event', { x: 2 });
  assert.deepEqual(got, [['a', 'test.event', 1], ['b', 'test.event', 1], ['a', 'test.event', 2]]);
});
test('Luhn check accepts the test card and rejects a mistyped one', () => {
  assert.ok(luhnValid('4242424242424242')); assert.ok(!luhnValid('4242424242424241'));
});
