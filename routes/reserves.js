// ============================================================
//  routes/reserves.js — Book Reservations
// ============================================================
'use strict';

const router = require('express').Router();

router.get('/', (req, res) => {
  res.json({ message: 'Reserves list endpoint' });
});

router.post('/', (req, res) => {
  res.json({ message: 'Create reserve endpoint' });
});

router.get('/:id', (req, res) => {
  res.json({ message: `Get reserve ${req.params.id}` });
});

router.delete('/:id', (req, res) => {
  res.json({ message: `Cancel reserve ${req.params.id}` });
});

module.exports = router;
