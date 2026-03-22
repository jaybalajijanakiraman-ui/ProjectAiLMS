// ============================================================
//  middleware/auth.js — JWT Verification & Hierarchy Guards
// ============================================================
'use strict';

const jwt    = require('jsonwebtoken');
const db     = require('../config/db');
const logger = require('../config/logger');

// ── Role power levels (mirror of DB roles table) ─────────────
const ROLE_LEVELS = {
  administrator: 4,
  librarian:     3,
  faculty:       2,
  student:       1,
};

// ============================================================
//  verifyToken — attaches req.user to every protected route
// ============================================================
async function verifyToken(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, error: 'No authentication token provided.' });
  }

  const token = header.split(' ')[1];
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Pull fresh user + role from DB (catches role/status changes in real time)
    const { rows } = await db.query(
      `SELECT u.user_id, u.first_name, u.last_name, u.email,
              u.status, u.fine_balance,
              r.role_name, r.power_level, r.permissions
       FROM users u
       JOIN roles r ON r.role_id = u.role_id
       WHERE u.user_id = $1`,
      [decoded.userId]
    );

    if (!rows.length) {
      return res.status(401).json({ success: false, error: 'User no longer exists.' });
    }

    const user = rows[0];

    if (user.status === 'suspended') {
      return res.status(403).json({ success: false, error: 'Account suspended. Contact the library.' });
    }
    if (user.status === 'inactive') {
      return res.status(403).json({ success: false, error: 'Account inactive.' });
    }

    // Attach to request
    req.user = {
      userId:      user.user_id,
      firstName:   user.first_name,
      lastName:    user.last_name,
      email:       user.email,
      actualRole:  user.role_name,          // their REAL role in DB
      activeRole:  decoded.activeRole,       // the role they signed in AS (cross-login)
      powerLevel:  user.power_level,        // DB power level
      permissions: user.permissions,
      fineBalance: parseFloat(user.fine_balance),
    };

    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ success: false, error: 'Token expired. Please log in again.' });
    }
    return res.status(401).json({ success: false, error: 'Invalid token.' });
  }
}

// ============================================================
//  requireLevel(minLevel) — hierarchy check
//  Usage: router.get('/admin-only', requireLevel(4), handler)
// ============================================================
function requireLevel(minLevel) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Not authenticated.' });
    }
    if (req.user.powerLevel < minLevel) {
      logger.warn(
        `[AUTH] Access denied — ${req.user.userId} (${req.user.actualRole} L${req.user.powerLevel}) tried to access L${minLevel} endpoint ${req.method} ${req.path}`
      );
      return res.status(403).json({
        success: false,
        error:   `Access denied. Required level: ${minLevel}, your level: ${req.user.powerLevel}.`,
      });
    }
    next();
  };
}

// Convenience wrappers
const requireAdmin     = requireLevel(4);
const requireLibrarian = requireLevel(3);  // Librarian + Admin
const requireFaculty   = requireLevel(2);  // Faculty + Librarian + Admin
const requireStudent   = requireLevel(1);  // All authenticated users

// ============================================================
//  requirePermission(key) — granular permission check
//  Usage: router.delete('/:id', requirePermission('can_delete_users'), handler)
// ============================================================
function requirePermission(key) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ success: false, error: 'Not authenticated.' });
    if (!req.user.permissions[key]) {
      return res.status(403).json({
        success: false,
        error:   `Permission denied: '${key}' is not granted for your role.`,
      });
    }
    next();
  };
}

// ============================================================
//  requireSelfOrLevel(minLevel)
//  Allows users to access their own data; higher levels bypass
//  Usage: router.get('/:userId', requireSelfOrLevel(3), handler)
// ============================================================
function requireSelfOrLevel(minLevel) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ success: false, error: 'Not authenticated.' });
    const targetId = req.params.userId || req.params.id;
    if (req.user.userId === targetId || req.user.powerLevel >= minLevel) {
      return next();
    }
    return res.status(403).json({ success: false, error: 'Access denied.' });
  };
}

// ============================================================
//  auditLogger — middleware to log all state-changing calls
// ============================================================
async function auditLogger(req, res, next) {
  const originalJson = res.json.bind(res);
  res.json = function(body) {
    // Log after response is formed
    if (['POST','PUT','PATCH','DELETE'].includes(req.method)) {
      const sanitizedPayload = { ...req.body };
      delete sanitizedPayload.password;
      delete sanitizedPayload.password_hash;
      delete sanitizedPayload.newPassword;

      db.query(
        `INSERT INTO audit_logs
           (actual_user_id, active_role, target_user_id, action, method, endpoint, payload, ip_address, user_agent, status_code)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          req.user?.userId    || 'anonymous',
          req.user?.activeRole || req.user?.actualRole || 'unknown',
          req.params?.userId  || req.params?.id || null,
          `${req.method} ${req.route?.path || req.path}`,
          req.method,
          req.originalUrl,
          JSON.stringify(sanitizedPayload),
          req.ip,
          req.get('user-agent'),
          res.statusCode,
        ]
      ).catch(err => logger.error('[AUDIT] Failed to write audit log:', err.message));
    }
    return originalJson(body);
  };
  next();
}
function requireRole(allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Not authenticated.' });
    }
    if (!allowedRoles.includes(req.user.actualRole)) {
      logger.warn(
        `[AUTH] Role access denied — ${req.user.userId} (${req.user.actualRole}) tried to access ${req.method} ${req.path} (requires: ${allowedRoles.join(', ')})`
      );
      return res.status(403).json({
        success: false,
        error: `Access denied. Required roles: ${allowedRoles.join(', ')}, your role: ${req.user.actualRole}.`,
      });
    }
    next();
  };
}

module.exports = {
  verifyToken,
  requireLevel,
  requireRole,
  requireAdmin,
  requireLibrarian,
  requireFaculty,
  requireStudent,
  requirePermission,
  requireSelfOrLevel,
  auditLogger,
  ROLE_LEVELS,
};
