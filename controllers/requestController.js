// ============================================================
//  controllers/requestController.js — Request Management
// ============================================================
'use strict';

const db = require('../config/db');
const logger = require('../config/logger');

async function listRequests(req, res) {
  try {
    res.json({ success: true, data: [], message: 'Requests list' });
  } catch (err) {
    logger.error('Error listing requests:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

async function createRequest(req, res) {
  try {
    res.json({ success: true, message: 'Request created' });
  } catch (err) {
    logger.error('Error creating request:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

module.exports = { listRequests, createRequest };
