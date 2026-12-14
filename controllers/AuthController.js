const User = require('../models/User');
const Customer = require('../models/Customer');
const Employee = require('../models/Employee');
const AuditLog = require('../models/AuditLog');

class AuthController {
  static showLogin(req, res) {
    if (req.session.user) return res.redirect('/');
    res.render('auth/login', { title: 'Login', username: '', error: null });
  }

  /** UC-01 Login */
  static login(req, res) {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).render('auth/login', { title: 'Login', username: username || '', error: 'Enter username and password.' });
    const result = User.authenticate(username, password, req.ip);
    if (result.error) return res.status(401).render('auth/login', { title: 'Login', username, error: result.error });
    const u = result.user;
    const sessionUser = { userId: u.user_id, username: u.username, role: u.role };
    if (u.role === 'Customer') {
      const c = Customer.findByUserId(u.user_id);
      sessionUser.customerId = c.customer_id; sessionUser.name = c.full_name;
    } else {
      const e = Employee.findByUserId(u.user_id);
      sessionUser.employeeId = e?.employee_id; sessionUser.name = e?.full_name || u.username;
    }
    req.session.regenerate(() => {
      req.session.user = sessionUser;
      res.redirect(u.role === 'Customer' ? '/portal' : '/');
    });
  }

  static logout(req, res) {
    if (req.session.user) AuditLog.record(req.session.user.userId, 'LOGOUT', 'User', req.session.user.userId);
    req.session.destroy(() => res.redirect('/login'));
  }

  static showPassword(req, res) { res.render('auth/password', { title: 'Change password', error: null }); }
  static changePassword(req, res) {
    const { current, password, confirm } = req.body;
    const u = User.findById(req.session.user.userId);
    if (!User.verifyPassword(current || '', u.password_hash)) return res.render('auth/password', { title: 'Change password', error: 'Current password is wrong.' });
    if (password !== confirm) return res.render('auth/password', { title: 'Change password', error: 'The new passwords do not match.' });
    const r = User.changePassword(u.user_id, password, u.user_id);
    if (r.error) return res.render('auth/password', { title: 'Change password', error: r.error });
    req.session.flash = { type: 'success', text: 'Password changed successfully.' };
    res.redirect(u.role === 'Customer' ? '/portal' : '/');
  }
}
module.exports = AuthController;
