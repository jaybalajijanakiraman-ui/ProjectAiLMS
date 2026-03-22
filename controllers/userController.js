// ============================================================
//  controllers/userController.js — User Management Logic
// ============================================================
'use strict';

const db = require('../config/db');
const logger = require('../config/logger');

async function listUsers(req, res) {
  try {
    res.json({ success: true, data: [], message: 'Users list' });
  } catch (err) {
    logger.error('Error listing users:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

async function createUser(req, res) {
  try {
    res.json({ success: true, message: 'User created' });
  } catch (err) {
    logger.error('Error creating user:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

async function getUser(req, res) {
  try {
    res.json({ success: true, data: {}, message: `User ${req.params.id}` });
  } catch (err) {
    logger.error('Error getting user:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

async function updateUser(req, res) {
  try {
    res.json({ success: true, message: `User ${req.params.id} updated` });
  } catch (err) {
    logger.error('Error updating user:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

async function assignRole(req, res) {
  try {
    res.json({ success: true, message: `Role assigned to user ${req.params.id}` });
  } catch (err) {
    logger.error('Error assigning role:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

async function changePassword(req, res) {
  try {
    res.json({ success: true, message: 'Password changed' });
  } catch (err) {
    logger.error('Error changing password:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

async function deleteUser(req, res) {
  try {
    const userId = req.params.id;

    // Strict safeguard: Block deletion of Super Administrator
    if (userId === 'ADM-001') {
      logger.warn(`[SECURITY] Attempted deletion of Super Admin account: ${req.user.userId}`);
      return res.status(403).json({
        success: false,
        error: 'Deletion of Super Administrator account is not allowed.'
      });
    }

    // Check if user exists
    const { rows } = await db.query('SELECT user_id FROM users WHERE user_id = $1', [userId]);
    if (!rows.length) {
      return res.status(404).json({ success: false, error: 'User not found.' });
    }

    // Delete the user
    await db.query('DELETE FROM users WHERE user_id = $1', [userId]);

    logger.info(`[USER] User deleted: ${userId} by ${req.user.userId}`);
    res.json({ success: true, message: `User ${userId} deleted successfully.` });
  } catch (err) {
    logger.error('Error deleting user:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

module.exports = { listUsers, createUser, getUser, updateUser, assignRole, changePassword, deleteUser };
