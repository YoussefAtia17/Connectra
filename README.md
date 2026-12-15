# Connectra — ISP Customer Relationship Management System

Software Engineering course project, Phase 2. A web application for a home-internet provider:
customers, service plans and subscriptions, monthly billing and payments, support tickets,
service status (outages) and reports.

## Team

| # | Name | Student ID |
|---|---|---|
| 1 | Youssef Atia Ramadan | 692400339 |
| 2 | Ammar Hossam | 692400217 |
| 3 | Omar Mahmoud Fahmy | 692400106 |
| 4 | Yousef Mahmoud Shawky | 692400203 |
| 5 | Alfarouk Salah Eldin | 692400061 |

Software Engineering course project, Phase 2 (December 2026).

## Documents

- `docs/Connectra_SRS_v2.0.pdf`: Software Requirements Specification (IEEE template)
- `docs/Test_Cases.pdf`: 45 test cases and the manual run script
- `docs/Connectra_Test_Run.mp4`: silent video of the manual test run (login → every role → `npm test`)
- `docs/diagrams/`: all UML diagrams (`.drawio` source + `.png` exported from draw.io)
- `docs/Connectra_Poster.pdf`: project poster
- `docs/jira/Connectra_Jira_import.csv`: Jira export (103 work items: 8 epics, requirement stories, tasks, 45 test tasks, 5 sprints)
- Jira board (space CON): https://youssefatiav.atlassian.net/jira/software/c/projects/CON/list (sign-in needed; ask the team for access)

## Run it

Needs Node.js 22.5 or newer (uses the built-in `node:sqlite`).

```bash
npm install      # once
npm run seed     # (re)create the demo database in data/isp_crm.db
npm start        # http://localhost:3000
npm test         # 45 automated test cases (node:test)
```

## Demo accounts

All demo accounts use the password `Crm@2026` (demo data only).

| Role | Username |
|---|---|
| System Administrator | `admin` |
| Customer Service Agent | `agent` |
| Technical Support | `tech` |
| Billing Officer | `billing` |
| Manager | `manager` |
| Customer (portal) | `ahmed.ali@mail.com` |

Sandbox payment cards: `4242 4242 4242 4242` = approved, `4000 0000 0000 0002` = declined
(any future expiry date, any 3-digit CVV).

## Architecture

Client–Server, with the server organised as **MVC** over a **repository** data layer.

```
routes/index.js      URL → controller, role checks (middleware/auth.js)
controllers/         one controller per module: read request, call model, render view
models/              business rules + SQL (Customer, Subscription, Invoice, Payment, Ticket, ...)
views/               EJS templates + Bootstrap 5 (responsive)
config/Database.js   Singleton database connection (node:sqlite)
patterns/            EventBus + observers (Observer), PaymentGateway (Delegation), NetworkMonitor (Adapter)
tests/               node:test test cases TC-01 … TC-45
```

## Design patterns

* **Singleton** — `Database.getInstance()`; `new Database()` throws.
* **Observer** — models publish events (`payment.received`, `ticket.statusChanged`, …) on `EventBus`;
  `NotificationObserver` sends notifications and `AuditLogObserver` writes the audit log.
* **Delegation** — `Payment` delegates card charging to a `PaymentGateway`
  (`SandboxPaymentGateway` now), replaceable with `Payment.setGateway()`.

## Modules

| Module | Main screens |
|---|---|
| M1 Accounts & Customers | Login, customers, customer profile, users, audit log |
| M2 Plans & Subscriptions | Plans, subscriptions, change plan |
| M3 Billing & Payments | Billing run, overdue check, invoices, online payment, receipts |
| M4 Support Tickets | Tickets, assign, status flow, comments, rating |
| M5 Status & Reports | Service status board, outages, line check, reports + CSV export |
