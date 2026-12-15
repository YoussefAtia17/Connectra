-- ISP CRM database schema (SQLite). Matches the ERD in the SRS (section 6 / Appendix B).
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS User (
  user_id        INTEGER PRIMARY KEY AUTOINCREMENT,
  username       TEXT    NOT NULL UNIQUE,
  password_hash  TEXT    NOT NULL,
  email          TEXT    NOT NULL UNIQUE,
  role           TEXT    NOT NULL CHECK (role IN ('Customer','Agent','TechSupport','Billing','Manager','Admin')),
  status         TEXT    NOT NULL DEFAULT 'Active' CHECK (status IN ('Active','Locked','Disabled')),
  failed_logins  INTEGER NOT NULL DEFAULT 0,
  locked_until   TEXT,
  created_at     TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
  last_login     TEXT
);

CREATE TABLE IF NOT EXISTS Area (
  area_id        INTEGER PRIMARY KEY AUTOINCREMENT,
  name           TEXT NOT NULL,
  city           TEXT NOT NULL,
  exchange_code  TEXT UNIQUE,
  is_covered     INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS Employee (
  employee_id    INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id        INTEGER NOT NULL UNIQUE REFERENCES User(user_id),
  full_name      TEXT NOT NULL,
  department     TEXT NOT NULL,
  job_title      TEXT NOT NULL,
  phone          TEXT,
  hire_date      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS Customer (
  customer_id    INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id        INTEGER UNIQUE REFERENCES User(user_id),
  area_id        INTEGER NOT NULL REFERENCES Area(area_id),
  national_id    TEXT NOT NULL UNIQUE CHECK (length(national_id) = 14),
  full_name      TEXT NOT NULL,
  phone          TEXT NOT NULL,
  email          TEXT NOT NULL,
  address        TEXT NOT NULL,
  date_of_birth  TEXT,
  registered_at  TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  status         TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active','Inactive'))
);

CREATE TABLE IF NOT EXISTS ServicePlan (
  plan_id        INTEGER PRIMARY KEY AUTOINCREMENT,
  name           TEXT    NOT NULL UNIQUE,
  speed_mbps     INTEGER NOT NULL CHECK (speed_mbps > 0),
  quota_gb       INTEGER,
  monthly_price  REAL    NOT NULL CHECK (monthly_price >= 0),
  description    TEXT,
  is_active      INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS Subscription (
  subscription_id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id     INTEGER NOT NULL REFERENCES Customer(customer_id),
  plan_id         INTEGER NOT NULL REFERENCES ServicePlan(plan_id),
  next_plan_id    INTEGER REFERENCES ServicePlan(plan_id),
  next_plan_month TEXT,            -- YYYY-MM: first billing month of the scheduled plan
  start_date      TEXT NOT NULL,
  end_date        TEXT,
  status          TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending','Active','Suspended','Cancelled')),
  status_changed_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  ip_address      TEXT
);

CREATE TABLE IF NOT EXISTS Invoice (
  invoice_id      INTEGER PRIMARY KEY AUTOINCREMENT,
  subscription_id INTEGER NOT NULL REFERENCES Subscription(subscription_id),
  invoice_number  TEXT NOT NULL UNIQUE,
  billing_month   TEXT NOT NULL,
  issue_date      TEXT NOT NULL,
  due_date        TEXT NOT NULL CHECK (due_date >= issue_date),
  amount          REAL NOT NULL,
  tax             REAL NOT NULL DEFAULT 0,
  total           REAL NOT NULL,
  status          TEXT NOT NULL DEFAULT 'Unpaid' CHECK (status IN ('Unpaid','Paid','Overdue','Cancelled')),
  UNIQUE (subscription_id, billing_month)
);

CREATE TABLE IF NOT EXISTS Payment (
  payment_id      INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_id      INTEGER NOT NULL REFERENCES Invoice(invoice_id),
  amount          REAL NOT NULL CHECK (amount > 0),
  method          TEXT NOT NULL CHECK (method IN ('Cash','Card','Wallet','BankTransfer')),
  transaction_ref TEXT UNIQUE,
  paid_at         TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  status          TEXT NOT NULL CHECK (status IN ('Success','Failed','Refunded')),
  recorded_by     INTEGER REFERENCES User(user_id)
);

CREATE TABLE IF NOT EXISTS ServiceStatus (
  status_id       INTEGER PRIMARY KEY AUTOINCREMENT,
  area_id         INTEGER NOT NULL REFERENCES Area(area_id),
  event_type      TEXT NOT NULL CHECK (event_type IN ('Outage','Maintenance','Degraded')),
  description     TEXT NOT NULL,
  start_time      TEXT NOT NULL,
  end_time        TEXT,
  state           TEXT NOT NULL DEFAULT 'Active' CHECK (state IN ('Active','Resolved'))
);

CREATE TABLE IF NOT EXISTS Ticket (
  ticket_id       INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id     INTEGER NOT NULL REFERENCES Customer(customer_id),
  assigned_to     INTEGER REFERENCES Employee(employee_id),
  outage_id       INTEGER REFERENCES ServiceStatus(status_id),
  type            TEXT NOT NULL CHECK (type IN ('Technical','Billing','Complaint','Inquiry')),
  priority        TEXT NOT NULL DEFAULT 'Medium' CHECK (priority IN ('Low','Medium','High','Critical')),
  subject         TEXT NOT NULL,
  description     TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open','InProgress','Resolved','Closed','Reopened')),
  created_at      TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  resolved_at     TEXT,
  rating          INTEGER CHECK (rating BETWEEN 1 AND 5)
);

CREATE TABLE IF NOT EXISTS TicketComment (
  comment_id      INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_id       INTEGER NOT NULL REFERENCES Ticket(ticket_id) ON DELETE CASCADE,
  author_id       INTEGER NOT NULL REFERENCES User(user_id),
  comment         TEXT NOT NULL,
  created_at      TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS Notification (
  notification_id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id     INTEGER NOT NULL REFERENCES Customer(customer_id),
  channel         TEXT NOT NULL CHECK (channel IN ('SMS','Email','Portal')),
  message         TEXT NOT NULL,
  sent_at         TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  is_read         INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS AuditLog (
  log_id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id         INTEGER REFERENCES User(user_id),
  action          TEXT NOT NULL,
  entity          TEXT,
  entity_id       INTEGER,
  ip_address      TEXT,
  timestamp       TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
