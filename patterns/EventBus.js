/**
 * EventBus — OBSERVER design pattern (Subject).
 * Models publish domain events (e.g. "ticket.statusChanged", "invoice.generated").
 * Observers subscribe to the events they care about and are told automatically.
 * The publisher does not know the concrete observer classes, and observers can be
 * attached or detached at any time.
 */
class EventBus {
  constructor() { this.observers = new Map(); }   // event name -> Set of observers

  subscribe(eventName, observer) {
    if (!this.observers.has(eventName)) this.observers.set(eventName, new Set());
    this.observers.get(eventName).add(observer);
  }

  unsubscribe(eventName, observer) {
    this.observers.get(eventName)?.delete(observer);
  }

  publish(eventName, data) {
    for (const observer of this.observers.get(eventName) || []) {
      observer.update(eventName, data);
    }
  }
}

module.exports = new EventBus();   // one shared bus for the application
