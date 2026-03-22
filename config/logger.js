// ============================================================
//  config/logger.js — Winston Logger Configuration
// ============================================================
'use strict';

const fs = require('fs');
const path = require('path');

// Ensure logs directory exists
const logsDir = path.join(__dirname, '../logs');
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true });
}

/**
 * Simple logger with file and console output
 */
const logger = {
  info: (msg, data = '') => {
    const timestamp = new Date().toISOString();
    const log = `[${timestamp}] INFO: ${msg} ${data}`;
    console.log(log);
    fs.appendFileSync(path.join(logsDir, 'app.log'), log + '\n');
  },

  error: (msg, data = '') => {
    const timestamp = new Date().toISOString();
    const log = `[${timestamp}] ERROR: ${msg} ${data}`;
    console.error(log);
    fs.appendFileSync(path.join(logsDir, 'error.log'), log + '\n');
  },

  warn: (msg, data = '') => {
    const timestamp = new Date().toISOString();
    const log = `[${timestamp}] WARN: ${msg} ${data}`;
    console.warn(log);
    fs.appendFileSync(path.join(logsDir, 'app.log'), log + '\n');
  },

  debug: (msg, data = '') => {
    if (process.env.NODE_ENV === 'development') {
      const timestamp = new Date().toISOString();
      console.log(`[${timestamp}] DEBUG: ${msg} ${data}`);
    }
  },

  http: (msg) => {
    fs.appendFileSync(path.join(logsDir, 'http.log'), msg + '\n');
  },
};

module.exports = logger;
