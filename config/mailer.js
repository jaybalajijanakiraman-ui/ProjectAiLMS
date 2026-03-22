// ============================================================
//  config/mailer.js — Nodemailer Configuration
// ============================================================
'use strict';

const logger = require('./logger');

/**
 * Stub mailer for development (logs emails instead of sending)
 */
const mailer = {
  sendOtp: async (email, otp) => {
    logger.info(`[MAIL] OTP for ${email}: ${otp}`);
    return { success: true, message: 'OTP sent (logged)' };
  },

  sendPasswordReset: async (email, resetLink) => {
    logger.info(`[MAIL] Password reset link for ${email}: ${resetLink}`);
    return { success: true, message: 'Reset link sent (logged)' };
  },

  sendNotification: async (email, subject, body) => {
    logger.info(`[MAIL] ${subject} to ${email}: ${body}`);
    return { success: true, message: 'Notification sent (logged)' };
  },
};

module.exports = mailer;
