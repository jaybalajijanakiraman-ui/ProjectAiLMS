// ============================================================
//  config/db.js — SQLite Database Connection
// ============================================================
'use strict';

const sqlite3 = require('sqlite3').verbose();
const logger = require('./logger');

// Use DATABASE_URL or default SQLite file
const dbPath = process.env.DATABASE_URL || './vemu_db.sqlite';

const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    logger.error('Failed to connect to SQLite database:', err.message);
    process.exit(-1);
  }
  logger.info('✅ SQLite database connected');
});

// Enable foreign keys
db.run('PRAGMA foreign_keys = ON');

/**
 * Execute a query with optional parameters
 */
function query(text, params = []) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    
    // For SELECT queries, use get or all
    if (text.trim().toUpperCase().startsWith('SELECT')) {
      db.all(text, params, (err, rows) => {
        const duration = Date.now() - start;
        if (duration > 1000) {
          logger.warn(`Slow query (${duration}ms):`, text.substring(0, 100));
        }
        if (err) {
          logger.error('Database error:', err.message);
          reject(err);
        } else {
          resolve({ rows });
        }
      });
    } else {
      // For INSERT, UPDATE, DELETE
      db.run(text, params, function(err) {
        const duration = Date.now() - start;
        if (duration > 1000) {
          logger.warn(`Slow query (${duration}ms):`, text.substring(0, 100));
        }
        if (err) {
          logger.error('Database error:', err.message);
          reject(err);
        } else {
          resolve({ 
            rowCount: this.changes,
            lastID: this.lastID 
          });
        }
      });
    }
  });
}

/**
 * Get a client from the pool (for transactions) - simplified for SQLite
 */
async function getClient() {
  return db;
}

module.exports = { query, getClient };
