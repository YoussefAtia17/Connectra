/**
 * Concrete OBSERVERS. Each one implements update(eventName, data).
 *  - NotificationObserver: sends SMS / e-mail / portal messages to customers.
 *  - AuditLogObserver:     writes important actions to the audit log.
 */
const Notification = require('../models/Notification');
const AuditLog = require('../models/AuditLog');
const bus = require('./EventBus');

class NotificationObserver {
  update(eventName, d) {
    const messages = {
      'customer.registered':  () => [d.customerId, 'SMS', `Welcome to Connectra! Your portal username is ${d.username} and temporary password is ${d.tempPassword}.`],
      'subscription.created': () => [d.customerId, 'SMS', `Your subscription to ${d.planName} was created (status: Pending installation).`],
      'subscription.changed': () => [d.customerId, 'Portal', `Your subscription is now ${d.status}${d.reason ? ' (' + d.reason + ')' : ''}.`],
      'invoice.generated':    () => [d.customerId, 'Email', `Invoice ${d.invoiceNumber} for ${d.month}: ${d.total.toFixed(2)} EGP, due ${d.dueDate}.`],
      'invoice.overdue':      () => [d.customerId, 'SMS', `Reminder: invoice ${d.invoiceNumber} is overdue. Please pay to avoid suspension.`],
      'payment.received':     () => [d.customerId, 'Email', `Payment of ${d.amount.toFixed(2)} EGP received for invoice ${d.invoiceNumber}. Receipt: ${d.ref}.`],
      'ticket.opened':        () => [d.customerId, 'SMS', `Ticket #${d.ticketId} "${d.subject}" was opened. We will contact you soon.`],
      'ticket.statusChanged': () => [d.customerId, 'SMS', `Ticket #${d.ticketId} status changed to ${d.status}.`],
      'outage.started':       () => [d.customerId, 'SMS', `Service alert in your area: ${d.description}.`],
      'outage.resolved':      () => [d.customerId, 'SMS', `The service problem in your area has been fixed. Thank you for your patience.`],
    };
    if (messages[eventName]) Notification.send(...messages[eventName]());
  }
}

class AuditLogObserver {
  update(eventName, d) {
    if (d && d.byUserId !== undefined) {
      AuditLog.record(d.byUserId, eventName.toUpperCase().replace('.', '_'), d.entity || null, d.entityId || null);
    }
  }
}

/** Attach the observers to the events (called once at start-up). */
function registerObservers() {
  const notifier = new NotificationObserver();
  const auditor = new AuditLogObserver();
  const events = ['customer.registered', 'subscription.created', 'subscription.changed', 'invoice.generated',
    'invoice.overdue', 'payment.received', 'ticket.opened', 'ticket.statusChanged', 'outage.started', 'outage.resolved'];
  for (const e of events) { bus.subscribe(e, notifier); bus.subscribe(e, auditor); }
}

module.exports = { NotificationObserver, AuditLogObserver, registerObservers };
