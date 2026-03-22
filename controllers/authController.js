// ============================================================
//  controllers/authController.js
//  Hierarchical Login · JWT Issue · OTP Password Reset
// ============================================================
'use strict';

const bcrypt   = require('bcrypt');
const jwt      = require('jsonwebtoken');
const crypto   = require('crypto');
const db       = require('../config/db');
const logger   = require('../config/logger');
const mailer   = require('../config/mailer');  // nodemailer wrapper

// In-memory OTP store (use Redis in production)
const otpStore = new Map();  // key: email → { otp, expiry, userId }

// ============================================================
//  POST /api/auth/login
//  Body: { userId, password }
// ============================================================
async function login(req, res) {
  const { userId, password } = req.body;

  if (!userId || !password) {
    return res.status(400).json({
      success: false,
      error: 'userId and password are required.',
    });
  }

  try {
    // 1. Find user
    const { rows } = await db.query(
      `SELECT u.user_id, u.first_name, u.last_name, u.email,
              u.password_hash, u.status,
              r.role_name
       FROM users u
       JOIN roles r ON r.role_id = u.role_id
       WHERE LOWER(u.user_id) = LOWER($1) OR LOWER(u.email) = LOWER($1)`,
      [userId]
    );

    if (!rows.length) {
      // Timing-safe: still run bcrypt to prevent timing attacks
      await bcrypt.compare(password, '$2b$12$invalidhashplaceholderXXXXXXXXXXXXXXXXXXXXXXXXX');
      return res.status(401).json({ success: false, error: 'Invalid credentials.' });
    }

    const user = rows[0];

    // 2. Verify password
    const passwordMatch = await bcrypt.compare(password, user.password_hash);
    if (!passwordMatch) {
      return res.status(401).json({ success: false, error: 'Invalid credentials.' });
    }

    // 3. Check account status
    if (user.status === 'suspended') {
      return res.status(401).json({ success: false, error: 'Account suspended.' });
    }
    if (user.status === 'inactive') {
      return res.status(401).json({ success: false, error: 'Account inactive.' });
    }

    // 4. Determine redirect URL based on role
    const roleRedirects = {
      administrator: '/admin.html',
      librarian: '/librarian.html',
      faculty: '/librarian.html', // Faculty uses librarian dashboard for now
      student: '/index.html'      // Students use main dashboard
    };

    const redirectTo = roleRedirects[user.role_name] || '/index.html';

    // 5. Issue JWT with user_id and role
    const payload = {
      userId: user.user_id,
      role: user.role_name,
    };

    const accessToken = jwt.sign(payload, process.env.JWT_SECRET, {
      expiresIn: process.env.JWT_EXPIRY || '24h',
    });

    logger.info(`[AUTH] Login successful: ${user.user_id} (${user.role_name}) → ${redirectTo}`);

    res.json({
      success: true,
      message: 'Login successful.',
      data: {
        user: {
          userId: user.user_id,
          firstName: user.first_name,
          lastName: user.last_name,
          email: user.email,
          role: user.role_name,
        },
        accessToken,
        redirectTo,
      },
    });
  } catch (err) {
    logger.error('Login error:', err.message);
    res.status(500).json({ success: false, error: 'Internal server error.' });
  }
}

// ============================================================
//  POST /api/auth/refresh
//  Body: { refreshToken }
// ============================================================
async function refreshToken(req, res) {
  const { refreshToken: token } = req.body;
  if (!token) return res.status(400).json({ success: false, error: 'Refresh token required.' });

  try {
    const decoded = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
    const { rows } = await db.query(
      `SELECT u.user_id, r.role_name, r.power_level
       FROM users u JOIN roles r ON r.role_id = u.role_id
       WHERE u.user_id = $1 AND u.status = 'active'`,
      [decoded.userId]
    );

    if (!rows.length) {
      return res.status(401).json({ success: false, error: 'User not found or inactive.' });
    }

    const user = rows[0];
    const newAccess = jwt.sign(
      { userId: user.user_id, actualRole: user.role_name, activeRole: user.role_name, powerLevel: user.power_level },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRY || '24h' }
    );

    return res.json({ success: true, accessToken: newAccess });
  } catch (err) {
    return res.status(401).json({ success: false, error: 'Invalid or expired refresh token.' });
  }
}

// ============================================================
//  POST /api/auth/forgot-password
//  Step 1: Generate & email OTP
//  Body: { email, role }
// ============================================================
async function forgotPassword(req, res) {
  const { email, role } = req.body;
  if (!email) return res.status(400).json({ success: false, error: 'Email is required.' });

  try {
    const { rows } = await db.query(
      `SELECT u.user_id, u.first_name, r.role_name
       FROM users u JOIN roles r ON r.role_id = u.role_id
       WHERE LOWER(u.email) = LOWER($1) AND u.status = 'active'`,
      [email]
    );

    // Always return success to prevent email enumeration
    if (!rows.length) {
      return res.json({ success: true, message: 'If the email exists, an OTP has been sent.' });
    }

    const user = rows[0];
    const otp  = crypto.randomInt(100000, 999999).toString();
    const expiry = Date.now() + (10 * 60 * 1000);  // 10 minutes

    otpStore.set(email.toLowerCase(), { otp, expiry, userId: user.user_id });

    // Send email
    await mailer.sendOtp({
      to:   email,
      name: user.first_name,
      otp,
    });

    logger.info(`[AUTH] OTP sent to ${email} (${user.user_id})`);
    return res.json({ success: true, message: 'OTP sent to your college email.' });

  } catch (err) {
    logger.error('[AUTH] Forgot password error:', err);
    return res.status(500).json({ success: false, error: 'Failed to send OTP. Try again.' });
  }
}

// ============================================================
//  POST /api/auth/verify-otp
//  Step 2: Validate OTP
//  Body: { email, otp }
// ============================================================
async function verifyOtp(req, res) {
  const { email, otp } = req.body;
  if (!email || !otp) {
    return res.status(400).json({ success: false, error: 'Email and OTP required.' });
  }

  const record = otpStore.get(email.toLowerCase());

  if (!record) {
    return res.status(400).json({ success: false, error: 'No OTP request found for this email. Request a new one.' });
  }

  if (Date.now() > record.expiry) {
    otpStore.delete(email.toLowerCase());
    return res.status(400).json({ success: false, error: 'OTP has expired. Request a new one.' });
  }

  if (record.otp !== String(otp)) {
    return res.status(400).json({ success: false, error: 'Incorrect OTP. Please check and try again.' });
  }

  // Issue a short-lived reset token
  const resetToken = jwt.sign(
    { userId: record.userId, purpose: 'password_reset' },
    process.env.JWT_SECRET,
    { expiresIn: '10m' }
  );

  otpStore.delete(email.toLowerCase());

  return res.json({ success: true, resetToken, message: 'OTP verified. Proceed to set new password.' });
}

// ============================================================
//  POST /api/auth/reset-password
//  Step 3: Set new password
//  Body: { resetToken, newPassword }
// ============================================================
async function resetPassword(req, res) {
  const { resetToken, newPassword } = req.body;
  if (!resetToken || !newPassword) {
    return res.status(400).json({ success: false, error: 'Reset token and new password are required.' });
  }

  if (newPassword.length < 8) {
    return res.status(400).json({ success: false, error: 'Password must be at least 8 characters.' });
  }

  try {
    const decoded = jwt.verify(resetToken, process.env.JWT_SECRET);
    if (decoded.purpose !== 'password_reset') {
      return res.status(400).json({ success: false, error: 'Invalid reset token.' });
    }

    const hash = await bcrypt.hash(newPassword, 12);

    await db.query(
      'UPDATE users SET password_hash = $1, updated_at = NOW() WHERE user_id = $2',
      [hash, decoded.userId]
    );

    logger.info(`[AUTH] Password reset for user ${decoded.userId}`);
    return res.json({ success: true, message: 'Password updated successfully. You can now log in.' });

  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(400).json({ success: false, error: 'Reset token expired. Start the process again.' });
    }
    logger.error('[AUTH] Reset password error:', err);
    return res.status(500).json({ success: false, error: 'Failed to reset password.' });
  }
}

// ============================================================
//  GET /api/auth/me — get current user profile
// ============================================================
async function getMe(req, res) {
  const { rows } = await db.query(
    `SELECT u.user_id, u.first_name, u.last_name, u.email, u.department,
            u.phone, u.status, u.fine_balance, u.created_at,
            r.role_name, r.power_level, r.permissions
     FROM users u JOIN roles r ON r.role_id = u.role_id
     WHERE u.user_id = $1`,
    [req.user.userId]
  );
  if (!rows.length) return res.status(404).json({ success: false, error: 'User not found.' });

  const u = rows[0];
  return res.json({
    success: true,
    user: {
      userId:      u.user_id,
      firstName:   u.first_name,
      lastName:    u.last_name,
      email:       u.email,
      department:  u.department,
      phone:       u.phone,
      actualRole:  u.role_name,
      activeRole:  req.user.activeRole,
      powerLevel:  u.power_level,
      permissions: u.permissions,
      fineBalance: parseFloat(u.fine_balance),
      status:      u.status,
      memberSince: u.created_at,
    },
  });
}

module.exports = { login, refreshToken, forgotPassword, verifyOtp, resetPassword, getMe };
