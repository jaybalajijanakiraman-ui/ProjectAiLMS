// ============================================================
//  controllers/notificationController.js — User Notifications
// ============================================================
'use strict';

const db = require('../config/db');
const logger = require('../config/logger');

async function getNotifications(req, res) {
  try {
    res.json({ success: true, data: [], message: 'Notifications list' });
  } catch (err) {
    logger.error('Error getting notifications:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

async function markAsRead(req, res) {
  try {
    res.json({ success: true, message: 'Notification marked as read' });
  } catch (err) {
    logger.error('Error marking notification as read:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

module.exports = { getNotifications, markAsRead };
