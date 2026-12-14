const Database = require('../config/Database');
class Notification {
  /** "Sends" a notification. SMS / e-mail providers are simulated: the message is stored and shown in the portal. */
  static send(customerId, channel, message) {
    Database.getInstance().run('INSERT INTO Notification (customer_id, channel, message) VALUES (?,?,?)', customerId, channel, message);
  }
  static forCustomer(customerId) {
    return Database.getInstance().all('SELECT * FROM Notification WHERE customer_id = ? ORDER BY notification_id DESC', customerId);
  }
  static unreadCount(customerId) {
    return Database.getInstance().get('SELECT COUNT(*) AS n FROM Notification WHERE customer_id = ? AND is_read = 0', customerId).n;
  }
  static markAllRead(customerId) {
    Database.getInstance().run('UPDATE Notification SET is_read = 1 WHERE customer_id = ?', customerId);
  }
}
module.exports = Notification;
