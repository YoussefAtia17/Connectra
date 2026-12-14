/** Access control middleware (RBAC, NFR-2). */
const ROLE_NAMES = { Customer: 'Customer', Agent: 'Customer Service Agent', TechSupport: 'Technical Support', Billing: 'Billing Officer', Manager: 'Manager', Admin: 'System Administrator' };

function requireLogin(req, res, next) {
  if (!req.session.user) { req.session.flash = { type: 'warning', text: 'Please log in first.' }; return res.redirect('/login'); }
  next();
}
/** Allows only the listed roles. */
function allow(...roles) {
  return (req, res, next) => {
    if (!req.session.user) return res.redirect('/login');
    if (!roles.includes(req.session.user.role)) {
      return res.status(403).render('error', { title: 'Access denied', message: 'Your role is not allowed to open this page.' });
    }
    next();
  };
}
module.exports = { requireLogin, allow, ROLE_NAMES };
