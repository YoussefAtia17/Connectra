// Every test file runs in its own process with a fresh in-memory database filled with the demo data.
process.env.DB_FILE = ':memory:';
const seed = require('../config/seed');
seed({ quiet: true });
const Database = require('../config/Database');
const db = Database.getInstance();
const ADMIN = 1;
const userId = (username) => db.get('SELECT user_id FROM User WHERE username = ?', username).user_id;
const customerByEmail = (email) => db.get('SELECT * FROM Customer WHERE email = ?', email);
const newCustomer = (over = {}) => ({ national_id: '29901011234999', full_name: 'Test Customer', phone: '01099998888',
  email: 'test.customer@mail.com', area_id: 2, address: '10 Test Street, Heliopolis', ...over });
module.exports = { db, ADMIN, userId, customerByEmail, newCustomer };
