// ============================================================
//  routes/books.js — Book Management Routes
// ============================================================
'use strict';

const router = require('express').Router();

router.get('/', (req, res) => {
  res.json({ message: 'Books list endpoint' });
});

router.post('/', (req, res) => {
  res.json({ message: 'Create book endpoint' });
});

router.get('/:id', (req, res) => {
  res.json({ message: `Get book ${req.params.id}` });
});

router.put('/:id', (req, res) => {
  res.json({ message: `Update book ${req.params.id}` });
});

router.delete('/:id', (req, res) => {
  res.json({ message: `Delete book ${req.params.id}` });
});

module.exports = router;
