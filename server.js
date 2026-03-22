// ============================================================
//  server.js — Vemu Library Management System
//  Node.js 20+ / Express 5
// ============================================================
'use strict';

// Load environment variables
require('dotenv').config();

const express       = require('express');
const cors          = require('cors');
const helmet        = require('helmet');
const morgan        = require('morgan');
const rateLimit     = require('express-rate-limit');
const path          = require('path');
const cron          = require('node-cron');

const db            = require('./config/db');
const logger        = require('./config/logger');
const errorHandler  = require('./middleware/errorHandler');

// ── Route imports ─────────────────────────────────────────
const authRoutes         = require('./routes/auth');
const userRoutes         = require('./routes/users');
const bookRoutes         = require('./routes/books');
const circulationRoutes  = require('./routes/circulation');
const requestRoutes      = require('./routes/requests');
const reserveRoutes      = require('./routes/reserves');
const procurementRoutes  = require('./routes/procurement');
const reportRoutes       = require('./routes/reports');
const systemRoutes       = require('./routes/system');
const notificationRoutes = require('./routes/notifications');
const auditRoutes        = require('./routes/audit');

const app = express();

// ── Allowed origins ────────────────────────────────────────
const ALLOWED_ORIGINS = (process.env.CORS_ORIGINS || 'http://localhost:3000').split(',');

// ============================================================
//  GLOBAL MIDDLEWARE
// ============================================================
app.use(helmet({
  crossOriginEmbedderPolicy: false,
  contentSecurityPolicy: false,   // fine-tune per deployment
}));

app.use(cors({
  origin: (origin, cb) => {
    if (!origin || ALLOWED_ORIGINS.includes(origin)) return cb(null, true);
    cb(new Error(`CORS blocked: ${origin}`));
  },
  credentials: true,
  methods: ['GET','POST','PUT','PATCH','DELETE','OPTIONS'],
  allowedHeaders: ['Content-Type','Authorization'],
}));

app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(morgan('combined', { stream: { write: msg => logger.http(msg.trim()) } }));

// ── Rate limiting ──────────────────────────────────────────
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,   // 15 min
  max: 500,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many requests — slow down.' },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,                     // stricter for login attempts
  message: { success: false, error: 'Too many login attempts. Try again in 15 minutes.' },
});

app.use('/api', globalLimiter);
app.use('/api/auth', authLimiter);

// ── Static frontend ────────────────────────────────────────
app.use(express.static(path.join(__dirname, 'frontend')));

// ============================================================
//  API ROUTES
// ============================================================
const API = '/api';

app.use(`${API}/auth`,          authRoutes);
app.use(`${API}/users`,         userRoutes);
app.use(`${API}/books`,         bookRoutes);
app.use(`${API}/circulation`,   circulationRoutes);
app.use(`${API}/requests`,      requestRoutes);
app.use(`${API}/reserves`,      reserveRoutes);
app.use(`${API}/procurement`,   procurementRoutes);
app.use(`${API}/reports`,       reportRoutes);
app.use(`${API}/system`,        systemRoutes);
app.use(`${API}/notifications`, notificationRoutes);
app.use(`${API}/audit`,         auditRoutes);

// ── Health check ───────────────────────────────────────────
app.get('/health', async (req, res) => {
  try {
    await db.query('SELECT 1');
    res.json({ status: 'ok', db: 'connected', timestamp: new Date().toISOString() });
  } catch (err) {
    res.status(503).json({ status: 'error', db: 'disconnected', error: err.message });
  }
});

// ── API 404 ────────────────────────────────────────────────
app.all(`${API}/*`, (req, res) => {
  res.status(404).json({ success: false, error: `Endpoint ${req.method} ${req.path} not found.` });
});

// ── SPA fallback (serve frontend for any non-API route) ────
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'frontend', 'index.html'));
});

// ── Global error handler ───────────────────────────────────
app.use(errorHandler);

// ============================================================
//  NIGHTLY CRON JOBS
// ============================================================

// Every day at midnight — mark overdue, send due-date warnings
cron.schedule('0 0 * * *', async () => {
  logger.info('[CRON] Running nightly overdue check…');
  try {
    const { rows } = await db.query('SELECT run_nightly_overdue_check()');
    logger.info(`[CRON] Overdue check complete. Updated: ${rows[0].run_nightly_overdue_check} rows.`);
  } catch (err) {
    logger.error('[CRON] Overdue check failed:', err.message);
  }
}, { timezone: 'Asia/Kolkata' });

// Every day at 2 AM — automated DB backup trigger
cron.schedule('0 2 * * *', async () => {
  logger.info('[CRON] Triggering scheduled backup…');
  try {
    const { exec } = require('child_process');
    const ts   = new Date().toISOString().replace(/[:.]/g, '-');
    const file = `backups/backup_${ts}.sql`;
    const dbPath = process.env.DATABASE_URL || './vemu_db.sqlite';
    const cmd  = `sqlite3 "${dbPath}" .dump > "${file}"`;
    exec(cmd, async (err) => {
      if (err) {
        logger.error('[CRON] Backup failed:', err.message);
        await db.query(
          `INSERT INTO backup_logs (type, status) VALUES ('scheduled', 'failed')`
        );
      } else {
        logger.info(`[CRON] Backup saved to ${file}`);
        await db.query(
          `INSERT INTO backup_logs (type, file_path, status, completed_at)
           VALUES ('scheduled', ?, 'success', datetime('now'))`,
          [file]
        );
      }
    });
  } catch (err) {
    logger.error('[CRON] Backup cron error:', err.message);
  }
}, { timezone: 'Asia/Kolkata' });

// ============================================================
//  START SERVER
// ============================================================
const PORT = parseInt(process.env.PORT || '4000', 10);

async function start() {
  try {
    await db.query('SELECT 1');
    logger.info('✅ PostgreSQL connected');

    app.listen(PORT, () => {
      logger.info(`🚀 Vemu Library API running on http://localhost:${PORT}`);
      logger.info(`📚 Environment: ${process.env.NODE_ENV || 'development'}`);
    });
  } catch (err) {
    logger.error('❌ Failed to start server:', err.message);
    process.exit(1);
  }
}

start();

module.exports = app;  // for testing
