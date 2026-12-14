const User = require('../models/User');
const AuditLog = require('../models/AuditLog');

class AdminController {
  /** UC-12 Manage users & roles */
  static users(req, res) { res.render('admin/users', { title: 'Users & roles', users: User.staffList(), errors: {}, f: {} }); }
  static createUser(req, res) {
    const r = User.createStaff(req.body, req.session.user.userId);
    if (r.errors) return res.status(400).render('admin/users', { title: 'Users & roles', users: User.staffList(), errors: r.errors, f: req.body });
    req.session.flash = { type: 'success', text: `User ${req.body.username} created. The employee must change the password after the first login.` };
    res.redirect('/admin/users');
  }
  static setStatus(req, res) {
    if (Number(req.params.id) === req.session.user.userId) {
      req.session.flash = { type: 'danger', text: 'You cannot lock your own account.' }; return res.redirect('/admin/users');
    }
    User.setStatus(Number(req.params.id), req.body.status === 'Active' ? 'Active' : 'Locked', req.session.user.userId);
    req.session.flash = { type: 'success', text: 'User status updated.' };
    res.redirect('/admin/users');
  }
  static resetPassword(req, res) {
    const r = User.changePassword(Number(req.params.id), req.body.password, req.session.user.userId);
    req.session.flash = r.error ? { type: 'danger', text: r.error } : { type: 'success', text: 'Password reset.' };
    res.redirect('/admin/users');
  }
  static audit(req, res) { res.render('admin/audit', { title: 'Audit log', logs: AuditLog.recent(200) }); }
}
module.exports = AdminController;
