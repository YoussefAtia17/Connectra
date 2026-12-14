/**
 * Creates a fresh database with demo data.  Run:  npm run seed
 * Demo password for every account:  Crm@2026
 */
const fs = require('node:fs');
const path = require('node:path');
const file = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'isp_crm.db');
if (file !== ':memory:' && fs.existsSync(file)) fs.rmSync(file);

const Database = require('./Database');
const { registerObservers } = require('../patterns/observers');
const User = require('../models/User');
const Customer = require('../models/Customer');
const ServicePlan = require('../models/ServicePlan');
const Subscription = require('../models/Subscription');
const Invoice = require('../models/Invoice');
const Payment = require('../models/Payment');
const Ticket = require('../models/Ticket');
const ServiceStatus = require('../models/ServiceStatus');
const { today, addDays } = require('../utils/dates');

function seed({ quiet = false } = {}) {
  registerObservers();
  const db = Database.getInstance();
  const PW = 'Crm@2026';

  // ---- Areas (one area is not covered yet) ----
  const areas = [
    ['Nasr City', 'Cairo', 'CAI-NSR', 1], ['Heliopolis', 'Cairo', 'CAI-HEL', 1], ['Maadi', 'Cairo', 'CAI-MAA', 1],
    ['Dokki', 'Giza', 'GIZ-DOK', 1], ['Smouha', 'Alexandria', 'ALX-SMH', 1], ['New Capital R7', 'New Capital', 'NAC-R07', 0],
  ];
  for (const a of areas) db.run('INSERT INTO Area (name, city, exchange_code, is_covered) VALUES (?,?,?,?)', ...a);

  // ---- Service plans ----
  const plans = [
    ['Home Basic 30', 30, 140, 250, 'Entry plan for light browsing and social media'],
    ['Home 70', 70, 250, 400, 'Streaming and online classes for a small family'],
    ['Home 100', 100, 400, 550, 'Most popular plan for families'],
    ['Super 200', 200, null, 900, 'Unlimited quota for heavy users and gamers'],
    ['Business 500', 500, null, 2200, 'Business plan with static IP and priority support'],
  ];
  for (const p of plans) db.run('INSERT INTO ServicePlan (name, speed_mbps, quota_gb, monthly_price, description) VALUES (?,?,?,?,?)', ...p);
  db.run("INSERT INTO ServicePlan (name, speed_mbps, quota_gb, monthly_price, description, is_active) VALUES ('Legacy 16', 16, 100, 180, 'Old ADSL plan (retired)', 0)");

  // ---- Staff (Admin is created directly, the rest through the model) ----
  const adminId = User.create({ username: 'admin', email: 'admin@connectra.eg', password: PW, role: 'Admin' });
  db.run("INSERT INTO Employee (user_id, full_name, department, job_title, hire_date) VALUES (?, 'Omar Hassan', 'IT', 'System Administrator', '2022-01-10')", adminId);
  const staff = [
    ['Mona Adel', 'agent', 'agent@connectra.eg', 'Agent', '01001234501'],
    ['Karim Fathy', 'agent2', 'agent2@connectra.eg', 'Agent', '01001234502'],
    ['Youssef Samir', 'tech', 'tech@connectra.eg', 'TechSupport', '01001234503'],
    ['Hana Mostafa', 'tech2', 'tech2@connectra.eg', 'TechSupport', '01001234504'],
    ['Ahmed Nabil', 'billing', 'billing@connectra.eg', 'Billing', '01001234505'],
    ['Salma Ibrahim', 'manager', 'manager@connectra.eg', 'Manager', '01001234506'],
  ];
  const ids = {};
  for (const [full_name, username, email, role, phone] of staff) {
    ids[username] = User.createStaff({ full_name, username, email, role, phone, password: PW }, adminId).userId;
  }
  const agent = ids.agent, tech = ids.tech, billing = ids.billing;
  const empId = (userId) => db.get('SELECT employee_id FROM Employee WHERE user_id = ?', userId).employee_id;

  // ---- Customers: [national_id, name, phone, email, area, address, plan, registered] ----
  const customers = [
    ['29801011234567', 'Ahmed Ali Mahmoud', '01012345678', 'ahmed.ali@mail.com', 1, '12 Abbas El Akkad St, Nasr City', 3, '2026-07-05'],
    ['29903151234568', 'Sara Mohamed Kamal', '01112345679', 'sara.kamal@mail.com', 2, '5 Baghdad St, Heliopolis', 2, '2026-07-20'],
    ['30005201234569', 'Mahmoud Tarek Saleh', '01212345670', 'mahmoud.tarek@mail.com', 3, '9 Road 9, Maadi', 4, '2026-08-02'],
    ['29707071234561', 'Nour El Din Fawzy', '01512345671', 'nour.fawzy@mail.com', 4, '33 Tahrir St, Dokki', 1, '2026-08-15'],
    ['30110101234562', 'Laila Hossam Eldin', '01012345672', 'laila.hossam@mail.com', 5, '14 Victor Emmanuel Sq, Smouha', 3, '2026-08-28'],
    ['29512121234563', 'Khaled Mostafa Amin', '01112345673', 'khaled.amin@mail.com', 1, '7 Makram Ebeid St, Nasr City', 5, '2026-09-03'],
    ['29606061234564', 'Rania Sherif Adel', '01212345674', 'rania.sherif@mail.com', 2, '21 Merghany St, Heliopolis', 3, '2026-09-18'],
    ['30202021234565', 'Hassan Wael Gamal', '01512345675', 'hassan.wael@mail.com', 1, '40 Mostafa El Nahas St, Nasr City', 2, '2026-10-01'],
    ['29408081234566', 'Mariam Essam Fouad', '01012345676', 'mariam.essam@mail.com', 3, '3 Street 77, Maadi', 1, '2026-10-12'],
    ['30309091234560', 'Omar Khaled Zaki', '01112345677', 'omar.zaki@mail.com', 4, '18 Mossadak St, Dokki', 4, '2026-11-04'],
    ['29811111234579', 'Yasmin Adham Reda', '01212345680', 'yasmin.reda@mail.com', 5, '6 Fawzy Moaz St, Smouha', 2, '2026-11-20'],
    ['30001011234580', 'Tamer Hany Lotfy', '01512345681', 'tamer.lotfy@mail.com', 1, '55 Youssef Abbas St, Nasr City', 3, '2026-12-08'],
  ];
  const custIds = [];
  for (const [national_id, full_name, phone, email, area_id, address, plan, reg] of customers) {
    const r = Customer.register({ national_id, full_name, phone, email, area_id, address }, agent);
    const cid = r.customerId; custIds.push(cid);
    db.run('UPDATE Customer SET registered_at = ? WHERE customer_id = ?', reg + ' 10:00:00', cid);
    db.run('UPDATE User SET password_hash = ? WHERE user_id = (SELECT user_id FROM Customer WHERE customer_id = ?)', User.hashPassword(PW), cid);
    const s = Subscription.subscribe(cid, plan, agent);
    db.run('UPDATE Subscription SET start_date = ? WHERE subscription_id = ?', reg, s.subscriptionId);
    if (reg < '2026-12-05') Subscription.setStatus(s.subscriptionId, 'Active', tech, 'installation completed');
  }

  // ---- Billing history: Oct, Nov, Dec 2026 ----
  for (const [month, issue] of [['2026-10', '2026-10-01'], ['2026-11', '2026-11-01'], ['2026-12', '2026-12-01']]) {
    Invoice.generateMonthly(month, billing, issue);
  }
  // A customer is billed only from the month of registration
  db.run(`DELETE FROM Invoice WHERE invoice_id IN (SELECT i.invoice_id FROM Invoice i
    JOIN Subscription s ON s.subscription_id = i.subscription_id JOIN Customer c ON c.customer_id = s.customer_id
    WHERE i.billing_month < substr(c.registered_at, 1, 7))`);
  db.run(`DELETE FROM Notification WHERE message LIKE 'Invoice INV-%'
    AND substr(message, 9, 16) NOT IN (SELECT invoice_number FROM Invoice)`);
  // Pay everything except: customer 4 (Nour) leaves Nov + Dec unpaid -> will be suspended; customer 2 leaves Dec unpaid.
  const unpaid = (inv) => (inv.customer_id === custIds[3] && inv.billing_month >= '2026-11') ||
                          (inv.billing_month === '2026-12' && [custIds[1], custIds[6], custIds[9]].includes(inv.customer_id));
  let k = 0;
  for (const inv of Invoice.list()) {
    if (unpaid(inv)) continue;
    if (k++ % 2) Payment.recordBranch(inv.invoice_id, 'Cash', billing);
    else Payment.payOnline(inv.invoice_id, { number: '4242424242424242', expiry: '12/29', cvv: '123' },
      db.get('SELECT user_id FROM Customer WHERE customer_id = ?', inv.customer_id).user_id);
  }
  Invoice.processOverdue(billing, today());

  // ---- Service events: one resolved outage in the past, one active outage now ----
  const past = ServiceStatus.record({ area_id: 3, event_type: 'Outage', description: 'Fiber cut near Maadi exchange' }, tech).statusId;
  db.run("UPDATE ServiceStatus SET start_time = '2026-11-10 08:00:00' WHERE status_id = ?", past);
  ServiceStatus.resolve(past, tech);
  db.run("UPDATE ServiceStatus SET end_time = '2026-11-10 14:30:00' WHERE status_id = ?", past);
  const mt = ServiceStatus.record({ area_id: 5, event_type: 'Maintenance', description: 'Planned equipment upgrade, 2-4 AM' }, tech).statusId;
  db.run("UPDATE ServiceStatus SET start_time = '2026-11-22 02:00:00' WHERE status_id = ?", mt);
  ServiceStatus.resolve(mt, tech);
  db.run("UPDATE ServiceStatus SET end_time = '2026-11-22 04:00:00' WHERE status_id = ?", mt);

  // ---- Tickets ----
  const T = (cust, type, priority, subject, description, created) => {
    const r = Ticket.open({ customer_id: cust, type, priority, subject, description }, agent);
    db.run('UPDATE Ticket SET created_at = ? WHERE ticket_id = ?', created, r.ticketId);
    return r.ticketId;
  };
  const resolveT = (id, who, note, resolvedAt, rating) => {
    db.run('UPDATE Ticket SET assigned_to = ? WHERE ticket_id = ?', empId(who), id);
    Ticket.changeStatus(id, 'InProgress', who);
    Ticket.changeStatus(id, 'Resolved', who, note);
    db.run('UPDATE Ticket SET resolved_at = ? WHERE ticket_id = ?', resolvedAt, id);
    if (rating) Ticket.rateAndClose(id, rating, who);
  };
  resolveT(T(custIds[0], 'Technical', 'High', 'Internet disconnects every evening', 'The connection drops several times every evening between 8 and 11 PM.', '2026-10-05 19:20:00'), tech, 'Router firmware updated and line re-synced.', '2026-10-06 11:00:00', 5);
  resolveT(T(custIds[1], 'Billing', 'Medium', 'Invoice amount looks wrong', 'My October invoice is higher than the plan price I agreed.', '2026-10-09 10:00:00'), agent, 'Explained that the 14% VAT is added to the plan price.', '2026-10-09 15:00:00', 4);
  resolveT(T(custIds[2], 'Technical', 'Critical', 'No internet at all', 'Since this morning there is no internet, the DSL light is off.', '2026-11-10 09:00:00'), ids.tech2, 'Caused by the fiber cut in Maadi, service restored.', '2026-11-10 15:00:00', 3);
  resolveT(T(custIds[4], 'Complaint', 'Medium', 'Technician was late', 'The installation technician came 3 hours late without calling.', '2026-11-12 13:00:00'), agent, 'Apologized and added a note to the installation team.', '2026-11-13 10:00:00', 4);
  resolveT(T(custIds[6], 'Inquiry', 'Low', 'How to change Wi-Fi password', 'I want to change the Wi-Fi password of my router.', '2026-11-25 18:00:00'), ids.agent2, 'Sent the steps by e-mail.', '2026-11-25 19:00:00', 5);
  resolveT(T(custIds[5], 'Technical', 'High', 'Static IP not working', 'The static IP of our business plan does not respond from outside.', '2026-12-02 09:30:00'), tech, 'Firewall rule fixed on the CPE.', '2026-12-03 16:00:00', null);
  const t7 = T(custIds[7], 'Technical', 'Medium', 'Slow speed at night', 'Speed test shows 10 Mbps only at night instead of 70.', '2026-12-10 22:00:00');
  db.run('UPDATE Ticket SET assigned_to = ? WHERE ticket_id = ?', empId(tech), t7); Ticket.changeStatus(t7, 'InProgress', tech);
  Ticket.addComment(t7, tech, 'Checking line noise with the NMS, will update tomorrow.');
  T(custIds[3], 'Billing', 'Medium', 'Service suspended', 'My internet was stopped, I want to know how much I need to pay.', '2026-12-13 12:00:00');
  T(custIds[10], 'Complaint', 'Low', 'Call center waiting time', 'I waited 25 minutes on the hotline before someone answered.', '2026-12-14 09:15:00');

  // Active outage in Nasr City (area 1) + a technical ticket linked to it
  ServiceStatus.record({ area_id: 1, event_type: 'Outage', description: 'Power failure at Nasr City exchange, estimated fix 6 PM' }, tech);
  T(custIds[11], 'Technical', 'High', 'No connection since noon', 'The internet stopped working at noon today.', '2026-12-14 12:30:00');

  db.run("UPDATE Notification SET message = 'Welcome to Connectra! Your portal account is ready. Username: your e-mail.' WHERE message LIKE 'Welcome%'");
  if (!quiet) console.log(`Seed complete: ${custIds.length} customers, ${staff.length + 1} staff, password for all accounts: ${PW}`);
}

if (require.main === module) seed();
module.exports = seed;
