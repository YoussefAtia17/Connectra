const Database = require('../config/Database');
const Ticket = require('../models/Ticket');

class DashboardController {
  /** Staff home page with key numbers for the logged-in role. */
  static index(req, res) {
    if (req.session.user.role === 'Customer') return res.redirect('/portal');
    const db = Database.getInstance();
    const n = (sql, ...p) => db.get(sql, ...p).n;
    const stats = {
      customers: n("SELECT COUNT(*) n FROM Customer WHERE status = 'Active'"),
      active: n("SELECT COUNT(*) n FROM Subscription WHERE status = 'Active'"),
      pending: n("SELECT COUNT(*) n FROM Subscription WHERE status = 'Pending'"),
      suspended: n("SELECT COUNT(*) n FROM Subscription WHERE status = 'Suspended'"),
      openTickets: n("SELECT COUNT(*) n FROM Ticket WHERE status IN ('Open','InProgress','Reopened')"),
      unpaid: n("SELECT COUNT(*) n FROM Invoice WHERE status IN ('Unpaid','Overdue')"),
      overdue: n("SELECT COUNT(*) n FROM Invoice WHERE status = 'Overdue'"),
      outages: n("SELECT COUNT(*) n FROM ServiceStatus WHERE state = 'Active'"),
    };
    const myTickets = req.session.user.employeeId ? Ticket.list({ status: 'active', assignedTo: req.session.user.employeeId }) : [];
    const latestTickets = Ticket.list({ status: 'active' }).slice(0, 6);
    res.render('dashboard', { title: 'Dashboard', stats, myTickets, latestTickets });
  }
}
module.exports = DashboardController;
