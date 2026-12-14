/**
 * Adapter to the external Network Monitoring System (NMS).
 * In release 1.0 the NMS is simulated: the line state is derived from the
 * subscription status and from active outages in the customer's area.
 */
class NetworkMonitor {
  checkLine(subscription, activeOutage) {
    if (!subscription) return { state: 'No line', detail: 'Customer has no subscription' };
    if (subscription.status === 'Suspended') return { state: 'Blocked', detail: 'Line blocked: subscription suspended' };
    if (subscription.status !== 'Active') return { state: 'Not provisioned', detail: `Subscription is ${subscription.status}` };
    if (activeOutage) return { state: 'Down', detail: `Area ${activeOutage.event_type.toLowerCase()}: ${activeOutage.description}` };
    const sync = Math.round(subscription.speed_mbps * (0.9 + (subscription.subscription_id % 10) / 100));
    return { state: 'Online', detail: `Synced at ${sync} Mbps, IP ${subscription.ip_address || 'dynamic'}` };
  }
}
module.exports = new NetworkMonitor();
