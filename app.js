/**
 * ISP CRM — application entry point.
 * Architecture: Client-Server, with the server organised as MVC
 * (models/ = Model, views/ = View, controllers/ = Controller) over one shared database (Repository).
 */
const express = require('express');
const session = require('express-session');
const path = require('node:path');
const crypto = require('node:crypto');
const Database = require('./config/Database');
const { registerObservers } = require('./patterns/observers');
const Notification = require('./models/Notification');
const { ROLE_NAMES } = require('./middleware/auth');

function createApp() {
  Database.getInstance();          // open (or create) the single database connection
  registerObservers();             // attach the Observer objects to the event bus

  const app = express();
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, 'views'));
  app.use(express.urlencoded({ extended: false }));
  app.use('/static', express.static(path.join(__dirname, 'public')));
  app.use('/vendor/bootstrap', express.static(path.join(__dirname, 'node_modules/bootstrap/dist')));
  app.use('/vendor/icons', express.static(path.join(__dirname, 'node_modules/bootstrap-icons/font')));
  app.use(session({
    secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
    resave: false, saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', maxAge: 30 * 60 * 1000 },   // 30 minutes idle timeout
    rolling: true,
  }));

  // Values available in every view
  app.use((req, res, next) => {
    res.locals.user = req.session.user || null;
    res.locals.roleName = req.session.user ? ROLE_NAMES[req.session.user.role] : '';
    res.locals.flash = req.session.flash || null; delete req.session.flash;
    res.locals.path = req.path;
    res.locals.unread = req.session.user?.customerId ? Notification.unreadCount(req.session.user.customerId) : 0;
    res.locals.money = (v) => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    res.locals.badge = (s) => ({ Active: 'success', Paid: 'success', Normal: 'success', Resolved: 'success', Closed: 'secondary', Success: 'success',
      Pending: 'warning', Unpaid: 'warning', InProgress: 'info', Open: 'primary', Reopened: 'primary', Maintenance: 'info', Degraded: 'warning',
      Suspended: 'danger', Overdue: 'danger', Outage: 'danger', Failed: 'danger', Locked: 'danger', Disabled: 'secondary',
      Cancelled: 'secondary', Inactive: 'secondary', Critical: 'danger', High: 'warning', Medium: 'info', Low: 'secondary' }[s] || 'secondary');
    res.locals.isInvalid = (errors, f) => (errors && errors[f] ? ' is-invalid' : '');
    res.locals.fieldError = (errors, f) => (errors && errors[f] ? `<div class="invalid-feedback">${String(errors[f]).replace(/</g, '&lt;')}</div>` : '');
    next();
  });

  app.use(require('./routes'));

  app.use((req, res) => res.status(404).render('error', { title: 'Page not found', message: 'The page you requested does not exist.' }));
  app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).render('error', { title: 'Something went wrong', message: 'An unexpected error happened. Please try again.' });
  });
  return app;
}

if (require.main === module) {
  const port = process.env.PORT || 3000;
  createApp().listen(port, () => console.log(`ISP CRM running on http://localhost:${port}`));
}
module.exports = createApp;
