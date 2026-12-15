/**
 * Database — SINGLETON design pattern.
 * Only one connection object to the SQLite database may exist in the whole application.
 * The constructor is private (guarded), and every model gets the connection through
 * Database.getInstance().
 */
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

class Database {
  static #instance = null;          // the only instance (static)
  static #creating = false;         // guard that makes the constructor "private"

  constructor(file) {
    if (!Database.#creating) {
      throw new Error('Database is a Singleton: use Database.getInstance()');
    }
    this.connection = new DatabaseSync(file);
    this.connection.exec('PRAGMA foreign_keys = ON;');
    const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    this.connection.exec(schema);
    // Older databases: add the column used for scheduled plan changes
    const cols = this.connection.prepare('PRAGMA table_info(Subscription)').all().map(c => c.name);
    if (!cols.includes('next_plan_month')) this.connection.exec('ALTER TABLE Subscription ADD COLUMN next_plan_month TEXT');
  }

  /** Returns the single Database object, creating it on the first call. */
  static getInstance() {
    if (!Database.#instance) {
      const file = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'isp_crm.db');
      if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
      Database.#creating = true;
      try { Database.#instance = new Database(file); }
      finally { Database.#creating = false; }
    }
    return Database.#instance;
  }

  /** Closes the connection (used by tests). */
  static reset() {
    if (Database.#instance) Database.#instance.connection.close();
    Database.#instance = null;
  }

  // Small helpers used by the models
  all(sql, ...params) { return this.connection.prepare(sql).all(...params); }
  get(sql, ...params) { return this.connection.prepare(sql).get(...params); }
  run(sql, ...params) { return this.connection.prepare(sql).run(...params); }
  transaction(fn) {
    this.connection.exec('BEGIN');
    try { const r = fn(); this.connection.exec('COMMIT'); return r; }
    catch (e) { this.connection.exec('ROLLBACK'); throw e; }
  }
}

module.exports = Database;
