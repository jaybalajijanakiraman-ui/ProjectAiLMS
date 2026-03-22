// ============================================================
//  routes/users.js — User Management Routes
// ============================================================
'use strict';

const router = require('express').Router();
const userCtrl = require('../controllers/userController');
const { verifyToken, requireRole, requireSelfOrLevel, auditLogger } = require('../middleware/auth');

// Apply auth middleware to all user routes
router.use(verifyToken, auditLogger);

// User endpoints with strict role enforcement
router.get('/',             requireRole(['administrator']), userCtrl.listUsers);
router.post('/',            requireRole(['administrator']), userCtrl.createUser);
router.get('/:id',          requireSelfOrLevel(3),          userCtrl.getUser);
router.put('/:id',          requireRole(['administrator']), userCtrl.updateUser);
router.put('/:id/role',     requireRole(['administrator']), userCtrl.assignRole);
router.put('/:id/password', requireSelfOrLevel(4),          userCtrl.changePassword);
router.delete('/:id',       requireRole(['administrator']), userCtrl.deleteUser);

module.exports = router;
