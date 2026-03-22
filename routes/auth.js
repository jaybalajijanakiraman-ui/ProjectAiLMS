// ============================================================
//  routes/auth.js — Authentication Routes
// ============================================================
'use strict';
const router = require('express').Router();
const ctrl   = require('../controllers/authController');
const { verifyToken } = require('../middleware/auth');

router.post('/login',            ctrl.login);
router.post('/refresh',          ctrl.refreshToken);
router.post('/forgot-password',  ctrl.forgotPassword);
router.post('/verify-otp',       ctrl.verifyOtp);
router.post('/reset-password',   ctrl.resetPassword);
router.get ('/me',               verifyToken, ctrl.getMe);

module.exports = router;
