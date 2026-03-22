// ============================================================
//  controllers/reserveController.js — Reservation Management
// ============================================================
'use strict';

const db = require('../config/db');
const logger = require('../config/logger');

async function listReserves(req, res) {
  try {
    res.json({ success: true, data: [], message: 'Reserves list' });
  } catch (err) {
    logger.error('Error listing reserves:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

async function createReserve(req, res) {
  try {
    res.json({ success: true, message: 'Reserve created' });
  } catch (err) {
    logger.error('Error creating reserve:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

module.exports = { listReserves, createReserve };
