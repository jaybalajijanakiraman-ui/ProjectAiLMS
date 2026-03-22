// ============================================================
//  controllers/circulationController.js
//  Issue · Return · Fine Calculator · Renewals · Reservations
// ============================================================
'use strict';

const db     = require('../config/db');
const logger = require('../config/logger');

// ── Helper: get setting from DB ───────────────────────────────
async function getSetting(key) {
  const { rows } = await db.query('SELECT value FROM settings WHERE key = $1', [key]);
  return rows[0]?.value || null;
}

// ── Helper: determine loan period based on role ────────────────
async function getLoanDays(roleNname) {
  const key = roleNname === 'faculty' || roleNname === 'administrator'
    ? 'loan_days_faculty'
    : 'loan_days_student';
  return parseInt(await getSetting(key) || '14');
}

// ── Helper: get fine rate based on role ────────────────────────
async function getFineRate(roleName) {
  const key = roleName === 'faculty' || roleName === 'administrator'
    ? 'fine_per_day_faculty'
    : 'fine_per_day_student';
  return parseFloat(await getSetting(key) || '2.00');
}

// ============================================================
//  POST /api/circulation/issue
//  Issue a book to a user (Librarian / Admin)
//  Body: { userId, bookId, librarianId? }
// ============================================================
async function issueBook(req, res) {
  const { userId, bookId } = req.body;
  if (!userId || !bookId) {
    return res.status(400).json({ success: false, error: 'userId and bookId are required.' });
  }

  try {
    const result = await db.withTransaction(async (client) => {

      // 1. Check user exists and is active
      const { rows: uRows } = await client.query(
        `SELECT u.user_id, u.status, u.fine_balance,
                r.role_name, r.power_level
         FROM users u JOIN roles r ON r.role_id = u.role_id
         WHERE u.user_id = $1`, [userId]
      );
      if (!uRows.length) throw { status: 404, error: 'Borrower not found.' };
      const user = uRows[0];
      if (user.status !== 'active') throw { status: 403, error: `User account is ${user.status}.` };

      // 2. Check book availability
      const { rows: bRows } = await client.query(
        'SELECT book_id, title, available_copies, status FROM books WHERE book_id = $1 FOR UPDATE', [bookId]
      );
      if (!bRows.length) throw { status: 404, error: 'Book not found.' };
      const book = bRows[0];
      if (book.available_copies <= 0 || book.status !== 'available') {
        throw { status: 409, error: 'No copies available for this book.' };
      }

      // 3. Check borrowing limits
      const maxKey = ['faculty','administrator'].includes(user.role_name)
        ? 'max_books_faculty' : 'max_books_student';
      const maxBooks = parseInt(await getSetting(maxKey) || '3');
      const { rows: countRows } = await client.query(
        "SELECT COUNT(*) FROM transactions WHERE user_id = $1 AND status IN ('borrowed','overdue')", [userId]
      );
      if (parseInt(countRows[0].count) >= maxBooks) {
        throw { status: 409, error: `Borrowing limit reached (${maxBooks} books max for ${user.role_name}).` };
      }

      // 4. Check unpaid fine balance (block students with fines > threshold)
      if (user.role_name === 'student' && parseFloat(user.fine_balance) > 0) {
        throw { status: 403, error: `Cannot issue books. Outstanding fine: ₹${user.fine_balance}. Pay fine first.` };
      }

      // 5. Check faculty block (30+ days overdue policy)
      if (user.role_name === 'faculty') {
        const blockDays = parseInt(await getSetting('faculty_block_days') || '30');
        const { rows: overdueRows } = await client.query(
          `SELECT COUNT(*) FROM transactions
           WHERE user_id = $1 AND status = 'overdue'
             AND EXTRACT(DAY FROM NOW() - due_date)::INT > $2`,
          [userId, blockDays]
        );
        if (parseInt(overdueRows[0].count) > 0) {
          throw { status: 403, error: `Faculty account blocked: has book overdue by more than ${blockDays} days.` };
        }
      }

      // 6. Calculate due date per role
      const loanDays = await getLoanDays(user.role_name);
      const dueDate  = new Date(Date.now() + loanDays * 24 * 60 * 60 * 1000);
      const fineRate = await getFineRate(user.role_name);

      // 7. Insert transaction
      const { rows: txRows } = await client.query(
        `INSERT INTO transactions
           (book_id, user_id, librarian_out_id, due_date, fine_per_day, status)
         VALUES ($1, $2, $3, $4, $5, 'borrowed')
         RETURNING transaction_id, checkout_date, due_date`,
        [bookId, userId, req.user.userId, dueDate, fineRate]
      );

      // 8. Decrement available copies
      await client.query(
        'UPDATE books SET available_copies = available_copies - 1, updated_at = NOW() WHERE book_id = $1',
        [bookId]
      );

      // 9. Notify user
      await client.query(
        `INSERT INTO notifications (user_id, type, title, message)
         VALUES ($1, 'system', 'Book Issued', $2)`,
        [userId, `"${book.title}" issued. Due date: ${dueDate.toDateString()}. ${user.role_name === 'faculty' ? '180-day faculty period.' : 'Return within 14 days.'}`]
      );

      return { transaction: txRows[0], book, dueDate, loanDays };
    });

    logger.info(`[CIRC] Issued book ${bookId} to ${userId} by ${req.user.userId}`);
    return res.status(201).json({
      success: true,
      message: `Book issued successfully. Due: ${result.dueDate.toDateString()} (${result.loanDays} days).`,
      data: {
        transactionId: result.transaction.transaction_id,
        bookTitle:     result.book.title,
        checkoutDate:  result.transaction.checkout_date,
        dueDate:       result.transaction.due_date,
      },
    });

  } catch (err) {
    if (err.status) return res.status(err.status).json({ success: false, error: err.error });
    logger.error('[CIRC] Issue error:', err);
    return res.status(500).json({ success: false, error: 'Internal error during book issue.' });
  }
}

// ============================================================
//  POST /api/circulation/return
//  Accept a book return & calculate fine
//  Body: { transactionId, bookId?, userId? }
// ============================================================
async function returnBook(req, res) {
  const { transactionId } = req.body;
  if (!transactionId) {
    return res.status(400).json({ success: false, error: 'transactionId is required.' });
  }

  try {
    const result = await db.withTransaction(async (client) => {

      // Lock the transaction row
      const { rows: txRows } = await client.query(
        `SELECT t.*, b.title AS book_title, u.fine_balance,
                r.role_name
         FROM transactions t
         JOIN books b ON b.book_id = t.book_id
         JOIN users u ON u.user_id = t.user_id
         JOIN roles r ON r.role_id = u.role_id
         WHERE t.transaction_id = $1
           AND t.return_date IS NULL
         FOR UPDATE`,
        [transactionId]
      );

      if (!txRows.length) {
        throw { status: 404, error: 'Active transaction not found.' };
      }

      const tx = txRows[0];
      const now = new Date();

      // ── Fine calculation ─────────────────────────────────
      const dueDate     = new Date(tx.due_date);
      const daysOverdue = Math.max(0, Math.floor((now - dueDate) / (1000 * 60 * 60 * 24)));
      const fineAmount  = parseFloat((daysOverdue * parseFloat(tx.fine_per_day)).toFixed(2));
      const newBalance  = parseFloat((parseFloat(tx.fine_balance) + fineAmount).toFixed(2));

      // ── Mark returned ─────────────────────────────────────
      const status = daysOverdue > 0 ? 'overdue' : 'returned';
      await client.query(
        `UPDATE transactions
         SET return_date = NOW(), status = 'returned',
             fine_accrued = $1, librarian_in_id = $2
         WHERE transaction_id = $3`,
        [fineAmount, req.user.userId, transactionId]
      );

      // ── Increment available copies ─────────────────────────
      await client.query(
        `UPDATE books
         SET available_copies = available_copies + 1,
             status = CASE WHEN available_copies + 1 > 0 THEN 'available' ELSE status END,
             updated_at = NOW()
         WHERE book_id = $1`,
        [tx.book_id]
      );

      // ── Update user fine balance ────────────────────────────
      if (fineAmount > 0) {
        await client.query(
          'UPDATE users SET fine_balance = fine_balance + $1 WHERE user_id = $2',
          [fineAmount, tx.user_id]
        );
        await client.query(
          `INSERT INTO notifications (user_id, type, title, message)
           VALUES ($1, 'fine_accrued', 'Fine Applied', $2)`,
          [tx.user_id, `Fine of ₹${fineAmount} applied for "${tx.book_title}" (${daysOverdue} days overdue).`]
        );
      }

      // ── Check if next reservation exists → notify ──────────
      const { rows: nextResvRows } = await client.query(
        `SELECT r.reservation_id, r.user_id
         FROM reservations r
         WHERE r.book_id = $1 AND r.status = 'pending'
         ORDER BY r.request_date ASC LIMIT 1`,
        [tx.book_id]
      );
      if (nextResvRows.length) {
        await client.query(
          `UPDATE reservations SET status = 'ready_for_pickup', notified_at = NOW()
           WHERE reservation_id = $1`,
          [nextResvRows[0].reservation_id]
        );
        await client.query(
          `INSERT INTO notifications (user_id, type, title, message, action_url)
           VALUES ($1, 'book_ready', 'Book Ready for Pickup!', $2, '/student.html#reservations')`,
          [nextResvRows[0].user_id, `"${tx.book_title}" is now available. Please pick it up within 24 hours.`]
        );
      }

      return { tx, daysOverdue, fineAmount, isOverdue: daysOverdue > 0 };
    });

    logger.info(`[CIRC] Returned txn ${transactionId} — fine ₹${result.fineAmount} — by ${req.user.userId}`);
    return res.json({
      success: true,
      message: result.isOverdue
        ? `Book returned ${result.daysOverdue} days late. Fine of ₹${result.fineAmount} applied.`
        : 'Book returned on time. No fine.',
      data: {
        daysOverdue: result.daysOverdue,
        fineApplied: result.fineAmount,
        returnDate:  new Date().toISOString(),
        bookTitle:   result.tx.book_title,
      },
    });

  } catch (err) {
    if (err.status) return res.status(err.status).json({ success: false, error: err.error });
    logger.error('[CIRC] Return error:', err);
    return res.status(500).json({ success: false, error: 'Internal error during book return.' });
  }
}

// ============================================================
//  POST /api/circulation/renew
//  Renew a loan (extend due date)
// ============================================================
async function renewBook(req, res) {
  const { transactionId } = req.body;
  if (!transactionId) return res.status(400).json({ success: false, error: 'transactionId required.' });

  const maxRenewals = parseInt(await getSetting('max_renewals') || '2');

  const { rows: txRows } = await db.query(
    `SELECT t.*, r.role_name, b.title AS book_title
     FROM transactions t
     JOIN users u ON u.user_id = t.user_id
     JOIN roles r ON r.role_id = u.role_id
     JOIN books b ON b.book_id = t.book_id
     WHERE t.transaction_id = $1 AND t.return_date IS NULL`,
    [transactionId]
  );
  if (!txRows.length) return res.status(404).json({ success: false, error: 'Active transaction not found.' });

  const tx = txRows[0];
  if (tx.renewal_count >= maxRenewals) {
    return res.status(409).json({ success: false, error: `Maximum renewals (${maxRenewals}) reached.` });
  }

  // Check no pending reservations for this book
  const { rows: resRows } = await db.query(
    "SELECT COUNT(*) FROM reservations WHERE book_id=$1 AND status='pending'", [tx.book_id]
  );
  if (parseInt(resRows[0].count) > 0) {
    return res.status(409).json({ success: false, error: 'Cannot renew: another student has reserved this book.' });
  }

  const loanDays = await getLoanDays(tx.role_name);
  const newDue   = new Date(Date.now() + loanDays * 24 * 60 * 60 * 1000);

  await db.query(
    `UPDATE transactions
     SET due_date = $1, renewal_count = renewal_count + 1, status = 'borrowed', updated_at = NOW()
     WHERE transaction_id = $2`,
    [newDue, transactionId]
  );

  logger.info(`[CIRC] Renewed txn ${transactionId} → new due ${newDue.toDateString()}`);
  return res.json({
    success: true,
    message: `"${tx.book_title}" renewed. New due date: ${newDue.toDateString()}.`,
    data: { newDueDate: newDue, renewalCount: tx.renewal_count + 1 },
  });
}

// ============================================================
//  POST /api/circulation/fine/pay — record fine payment
// ============================================================
async function payFine(req, res) {
  const { transactionId, amount, method = 'cash' } = req.body;
  if (!transactionId || !amount) {
    return res.status(400).json({ success: false, error: 'transactionId and amount required.' });
  }

  await db.withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT t.user_id, t.fine_accrued, t.fine_paid, t.fine_waived
       FROM transactions t WHERE t.transaction_id = $1 FOR UPDATE`, [transactionId]
    );
    if (!rows.length) throw { status: 404, error: 'Transaction not found.' };

    const tx       = rows[0];
    const remaining = parseFloat(tx.fine_accrued) - parseFloat(tx.fine_paid) - parseFloat(tx.fine_waived);
    const paying    = Math.min(parseFloat(amount), remaining);

    await client.query(
      'UPDATE transactions SET fine_paid = fine_paid + $1 WHERE transaction_id = $2',
      [paying, transactionId]
    );
    await client.query(
      'UPDATE users SET fine_balance = GREATEST(0, fine_balance - $1) WHERE user_id = $2',
      [paying, tx.user_id]
    );
  });

  return res.json({ success: true, message: `Fine payment of ₹${amount} recorded.` });
}

// ============================================================
//  POST /api/circulation/fine/waive — waive fine (Librarian+)
// ============================================================
async function waiveFine(req, res) {
  const { transactionId, reason } = req.body;
  if (!transactionId || !reason) {
    return res.status(400).json({ success: false, error: 'transactionId and reason required.' });
  }

  await db.withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT t.user_id, t.fine_accrued, t.fine_paid, t.fine_waived
       FROM transactions t WHERE t.transaction_id = $1 FOR UPDATE`, [transactionId]
    );
    if (!rows.length) throw { status: 404, error: 'Transaction not found.' };

    const tx         = rows[0];
    const remaining  = parseFloat(tx.fine_accrued) - parseFloat(tx.fine_paid) - parseFloat(tx.fine_waived);

    await client.query(
      'UPDATE transactions SET fine_waived = fine_accrued - fine_paid, waive_reason = $1 WHERE transaction_id = $2',
      [reason, transactionId]
    );
    await client.query(
      'UPDATE users SET fine_balance = GREATEST(0, fine_balance - $1) WHERE user_id = $2',
      [remaining, tx.user_id]
    );
    await client.query(
      `INSERT INTO notifications (user_id, type, title, message)
       VALUES ($1, 'system', 'Fine Waived', $2)`,
      [tx.user_id, `Your fine of ₹${remaining} has been waived. Reason: ${reason}.`]
    );
  });

  logger.info(`[CIRC] Fine waived for txn ${transactionId} by ${req.user.userId}. Reason: ${reason}`);
  return res.json({ success: true, message: 'Fine waived successfully.' });
}

// ============================================================
//  GET /api/circulation/active — list all active loans
// ============================================================
async function listActiveLoans(req, res) {
  const { userId, overdue, page = 1, limit = 20 } = req.query;
  const offset = (page - 1) * limit;
  const params = [];
  let where = "WHERE v.return_date IS NULL";
  if (userId) { params.push(userId); where += ` AND v.user_id = $${params.length}`; }
  if (overdue === 'true') where += ' AND v.days_overdue > 0';

  const { rows } = await db.query(
    `SELECT *, COUNT(*) OVER() AS total_count FROM v_active_loans ${where}
     ORDER BY due_date ASC LIMIT $${params.length+1} OFFSET $${params.length+2}`,
    [...params, limit, offset]
  );
  return res.json({ success: true, data: rows, total: rows[0]?.total_count || 0 });
}

// ============================================================
//  GET /api/circulation/history/:userId
// ============================================================
async function getUserHistory(req, res) {
  const { rows } = await db.query(
    `SELECT t.*, b.title, b.isbn
     FROM transactions t JOIN books b ON b.book_id = t.book_id
     WHERE t.user_id = $1
     ORDER BY t.checkout_date DESC LIMIT 50`,
    [req.params.userId]
  );
  return res.json({ success: true, data: rows });
}

module.exports = { issueBook, returnBook, renewBook, payFine, waiveFine, listActiveLoans, getUserHistory };
