// ============================================================
//  routes/circulation.js — Circulation (Checkout/Checkin)
// ============================================================
'use strict';

const router = require('express').Router();

router.get('/', (req, res) => {
  res.json({ message: 'Circulation list endpoint' });
});

router.post('/checkout', (req, res) => {
  res.json({ message: 'Checkout endpoint' });
});

router.post('/checkin', (req, res) => {
  res.json({ message: 'Checkin endpoint' });
});

router.get('/:id', (req, res) => {
  res.json({ message: `Get circulation ${req.params.id}` });
});

module.exports = router;
