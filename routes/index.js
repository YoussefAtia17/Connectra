/** URL -> Controller mapping, with role-based access control on every route. */
const router = require('express').Router();
const { requireLogin, allow } = require('../middleware/auth');
const Auth = require('../controllers/AuthController');
const Dashboard = require('../controllers/DashboardController');
const Customers = require('../controllers/CustomerController');
const Plans = require('../controllers/PlanController');
const Subs = require('../controllers/SubscriptionController');
const Billing = require('../controllers/BillingController');
const Tickets = require('../controllers/TicketController');
const Status = require('../controllers/StatusController');
const Reports = require('../controllers/ReportController');
const Admin = require('../controllers/AdminController');
const Portal = require('../controllers/PortalController');

const STAFF = ['Agent', 'TechSupport', 'Billing', 'Manager', 'Admin'];

// Authentication (UC-01)
router.get('/login', Auth.showLogin);
router.post('/login', Auth.login);
router.post('/logout', Auth.logout);
router.get('/password', requireLogin, Auth.showPassword);
router.post('/password', requireLogin, Auth.changePassword);

router.get('/', requireLogin, Dashboard.index);

// M1 Customer accounts (UC-02, UC-08)
router.get('/customers', allow(...STAFF), Customers.index);
router.get('/customers/new', allow('Agent', 'Admin'), Customers.newForm);
router.post('/customers', allow('Agent', 'Admin'), Customers.create);
router.get('/customers/:id', allow(...STAFF), Customers.show);
router.get('/customers/:id/edit', allow('Agent', 'Admin'), Customers.editForm);
router.post('/customers/:id', allow('Agent', 'Admin'), Customers.update);
router.post('/customers/:id/status', allow('Agent', 'Admin'), Customers.setStatus);

// M2 Plans & subscriptions (UC-03, UC-04, UC-11)
router.get('/plans', allow(...STAFF), Plans.index);
router.get('/plans/new', allow('Admin'), Plans.newForm);
router.post('/plans', allow('Admin'), Plans.save);
router.get('/plans/:id/edit', allow('Admin'), Plans.editForm);
router.post('/plans/:id', allow('Admin'), Plans.save);
router.post('/plans/:id/toggle', allow('Admin'), Plans.toggle);
router.get('/subscriptions', allow(...STAFF), Subs.index);
router.post('/subscriptions', allow('Agent', 'Admin'), Subs.create);
router.post('/subscriptions/:id/status', allow('Agent', 'TechSupport', 'Billing', 'Admin'), Subs.setStatus);
router.post('/subscriptions/:id/plan', allow('Agent', 'Admin'), Subs.changePlan);

// M3 Billing (UC-07 branch, UC-10)
router.get('/billing', allow('Billing', 'Agent', 'Manager', 'Admin'), Billing.index);
router.post('/billing/generate', allow('Billing', 'Admin'), Billing.generate);
router.post('/billing/overdue', allow('Billing', 'Admin'), Billing.overdue);
router.get('/billing/invoices/:id', allow('Billing', 'Agent', 'Manager', 'Admin'), Billing.show);
router.post('/billing/invoices/:id/pay', allow('Billing', 'Admin'), Billing.recordPayment);
router.get('/billing/receipt/:id', requireLogin, Billing.receipt);

// M4 Tickets (UC-05, UC-09)
router.get('/tickets', allow(...STAFF), Tickets.index);
router.get('/tickets/new', allow('Agent', 'TechSupport', 'Admin'), Tickets.newForm);
router.post('/tickets', allow('Agent', 'TechSupport', 'Admin'), Tickets.create);
router.get('/tickets/:id', allow(...STAFF), Tickets.show);
router.post('/tickets/:id/assign', allow('Agent', 'TechSupport', 'Admin'), Tickets.assign);
router.post('/tickets/:id/status', allow('Agent', 'TechSupport', 'Admin'), Tickets.setStatus);
router.post('/tickets/:id/comment', allow(...STAFF), Tickets.comment);

// M5 Service status (UC-06)
router.get('/status', allow(...STAFF), Status.index);
router.post('/status', allow('TechSupport', 'Admin'), Status.record);
router.post('/status/:id/resolve', allow('TechSupport', 'Admin'), Status.resolve);

// M6 Reports (UC-13)
router.get('/reports', allow('Manager', 'Admin'), Reports.index);
router.get('/reports/export', allow('Manager', 'Admin'), Reports.exportCsv);

// Administration (UC-12)
router.get('/admin/users', allow('Admin'), Admin.users);
router.post('/admin/users', allow('Admin'), Admin.createUser);
router.post('/admin/users/:id/status', allow('Admin'), Admin.setStatus);
router.post('/admin/users/:id/password', allow('Admin'), Admin.resetPassword);
router.get('/admin/audit', allow('Admin', 'Manager'), Admin.audit);

// Customer self-service portal
const C = allow('Customer');
router.get('/portal', C, Portal.home);
router.get('/portal/plan', C, Portal.plan);
router.post('/portal/plan/subscribe', C, Portal.subscribe);
router.post('/portal/plan/change', C, Portal.changePlan);
router.get('/portal/invoices', C, Portal.invoices);
router.get('/portal/invoices/:id', C, Portal.invoice);
router.get('/portal/invoices/:id/pay', C, Portal.payForm);
router.post('/portal/invoices/:id/pay', C, Portal.pay);
router.get('/portal/tickets', C, Portal.tickets);
router.get('/portal/tickets/new', C, Portal.newTicket);
router.post('/portal/tickets', C, Portal.createTicket);
router.get('/portal/tickets/:id', C, Portal.ticket);
router.post('/portal/tickets/:id/comment', C, Portal.ticketComment);
router.post('/portal/tickets/:id/feedback', C, Portal.ticketFeedback);
router.get('/portal/status', C, Portal.status);
router.get('/portal/notifications', C, Portal.notifications);
router.get('/portal/profile', C, Portal.profile);
router.post('/portal/profile', C, Portal.updateProfile);

module.exports = router;
