// ============================================================
//  controllers/procurementController.js — Procurement Management
// ============================================================
'use strict';

const db = require('../config/db');
const logger = require('../config/logger');

async function listProcurement(req, res) {
  try {
    res.json({ success: true, data: [], message: 'Procurement list' });
  } catch (err) {
    logger.error('Error listing procurement:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

async function createProcurement(req, res) {
  try {
    res.json({ success: true, message: 'Procurement created' });
  } catch (err) {
    logger.error('Error creating procurement:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

module.exports = { listProcurement, createProcurement };
