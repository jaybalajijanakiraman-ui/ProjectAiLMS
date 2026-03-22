// ============================================================
//  routes/notifications.js — User Notifications
// ============================================================
'use strict';

const router = require('express').Router();

router.get('/', (req, res) => {
  res.json({ message: 'Notifications list endpoint' });
});

router.get('/:id', (req, res) => {
  res.json({ message: `Get notification ${req.params.id}` });
});

router.put('/:id/read', (req, res) => {
  res.json({ message: `Mark notification ${req.params.id} as read` });
});

router.delete('/:id', (req, res) => {
  res.json({ message: `Delete notification ${req.params.id}` });
});

module.exports = router;
