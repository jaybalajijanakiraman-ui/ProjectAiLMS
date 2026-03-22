-- ============================================================
--  VEMU LIBRARY MANAGEMENT SYSTEM — DATABASE SCHEMA
--  Engine: SQLite 3+
--  Run: sqlite3 vemu_db.sqlite < schema.sql
-- ============================================================

-- Drop tables if they exist (for clean install)
DROP TABLE IF EXISTS transactions;
DROP TABLE IF EXISTS reservations;
DROP TABLE IF EXISTS books;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS roles;

-- ============================================================
--  1. ROLES & HIERARCHY
-- ============================================================
CREATE TABLE roles (
  role_id     INTEGER PRIMARY KEY AUTOINCREMENT,
  role_name   TEXT NOT NULL UNIQUE,           -- 'administrator','librarian','faculty','student'
  power_level INTEGER NOT NULL CHECK (power_level BETWEEN 1 AND 4),
  permissions TEXT NOT NULL DEFAULT '{}',     -- JSON string: {"can_add_books":true, ...}
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO roles (role_name, power_level, permissions) VALUES
  ('administrator', 4, '{"can_create_users":true,"can_delete_users":true,"can_manage_roles":true,"can_backup":true,"can_waive_fines":true,"can_issue_books":true,"can_manage_books":true,"can_view_all_reports":true}'),
  ('librarian',     3, '{"can_create_users":false,"can_delete_users":false,"can_manage_roles":false,"can_backup":false,"can_waive_fines":true,"can_issue_books":true,"can_manage_books":true,"can_view_all_reports":true}'),
  ('faculty',       2, '{"can_create_users":false,"can_delete_users":false,"can_manage_roles":false,"can_backup":false,"can_waive_fines":false,"can_issue_books":false,"can_manage_books":false,"can_request_books":true,"can_create_reserves":true,"can_request_purchase":true}'),
  ('student',       1, '{"can_create_users":false,"can_delete_users":false,"can_manage_roles":false,"can_backup":false,"can_waive_fines":false,"can_issue_books":false,"can_manage_books":false,"can_request_books":true}');

-- ============================================================
--  2. USERS
-- ============================================================
CREATE TABLE users (
  user_id        TEXT PRIMARY KEY,             -- 'ADM-001'
  first_name     TEXT NOT NULL,
  last_name      TEXT NOT NULL,
  email          TEXT NOT NULL UNIQUE,
  password_hash  TEXT NOT NULL,
  role_id        INTEGER NOT NULL REFERENCES roles(role_id) ON UPDATE CASCADE,
  department     TEXT,
  phone          TEXT,
  status         TEXT NOT NULL DEFAULT 'active'
                   CHECK (status IN ('active','inactive','suspended')),
  fine_balance   REAL NOT NULL DEFAULT 0.00,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_users_email    ON users(email);
CREATE INDEX idx_users_role_id  ON users(role_id);
CREATE INDEX idx_users_status   ON users(status);

-- Seed SUPER ADMINISTRATOR (password: Admin@123)
INSERT INTO users (user_id, first_name, last_name, email, password_hash, role_id, department) VALUES
  ('ADM-001', 'Super', 'Admin', 'admin@vemu.ac.in', '$2b$12$wEUFTpIFuwJteVIRbbh8HeQW84z8svr/PoCuqD1lBmPc5f47aIrky', 1, 'Administration');

-- ============================================================
--  3. BOOK CATALOG
-- ============================================================
CREATE TABLE publishers (
  publisher_id  INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL UNIQUE,
  country       TEXT
);

CREATE TABLE authors (
  author_id   INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name   TEXT NOT NULL,
  bio         TEXT
);

CREATE TABLE categories (
  category_id   INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL UNIQUE,
  parent_id     INTEGER REFERENCES categories(category_id)
);

CREATE TABLE books (
  book_id           INTEGER PRIMARY KEY AUTOINCREMENT,
  title             TEXT NOT NULL,
  subtitle          TEXT,
  isbn              TEXT UNIQUE,
  doi               TEXT,
  publisher_id      INTEGER REFERENCES publishers(publisher_id),
  category_id       INTEGER REFERENCES categories(category_id),
  publication_year  INTEGER,
  edition           TEXT,
  language          TEXT DEFAULT 'English',
  total_copies      INTEGER NOT NULL DEFAULT 1,
  available_copies  INTEGER NOT NULL DEFAULT 1,
  location_code     TEXT,                        -- 'A-2-S-3'
  resource_type     TEXT NOT NULL DEFAULT 'textbook'
                      CHECK (resource_type IN ('textbook','journal','reference','thesis','ebook')),
  condition_notes   TEXT,
  cover_url         TEXT,
  synopsis          TEXT,
  citations         INTEGER DEFAULT 0,
  status            TEXT NOT NULL DEFAULT 'available'
                      CHECK (status IN ('available','issued','reserved','lost','damaged','discarded')),
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_books_isbn        ON books(isbn);
CREATE INDEX idx_books_title       ON books(title);
CREATE INDEX idx_books_category    ON books(category_id);
CREATE INDEX idx_books_status      ON books(status);

-- Book ↔ Author many-to-many
CREATE TABLE book_authors (
  book_id    INTEGER NOT NULL REFERENCES books(book_id) ON DELETE CASCADE,
  author_id  INTEGER NOT NULL REFERENCES authors(author_id) ON DELETE CASCADE,
  PRIMARY KEY (book_id, author_id)
);

-- Seed categories
INSERT INTO categories (name) VALUES
  ('Computer Science'),('Electronics'),('Mathematics'),
  ('Management'),('Physics'),('Mechanical'),('General Fiction'),
  ('Reference'),('Journals');

-- ============================================================
--  4. TRANSACTIONS (CIRCULATION LOG)
-- ============================================================
CREATE TABLE transactions (
  transaction_id    INTEGER PRIMARY KEY AUTOINCREMENT,
  book_id           INTEGER NOT NULL REFERENCES books(book_id),
  user_id           TEXT NOT NULL REFERENCES users(user_id),
  librarian_out_id  TEXT REFERENCES users(user_id),   -- who issued
  librarian_in_id   TEXT REFERENCES users(user_id),   -- who accepted return
  checkout_date     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  due_date          DATETIME NOT NULL,
  return_date       DATETIME,                               -- NULL = not returned
  status            TEXT NOT NULL DEFAULT 'borrowed'
                      CHECK (status IN ('borrowed','returned','overdue','lost','renewed')),
  fine_per_day      REAL NOT NULL DEFAULT 2.00,       -- ₹2/day
  fine_accrued      REAL NOT NULL DEFAULT 0.00,
  fine_paid         REAL NOT NULL DEFAULT 0.00,
  fine_waived       REAL NOT NULL DEFAULT 0.00,
  waive_reason      TEXT,
  renewal_count     INTEGER NOT NULL DEFAULT 0,
  notes             TEXT,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_tx_book_id     ON transactions(book_id);
CREATE INDEX idx_tx_user_id     ON transactions(user_id);
CREATE INDEX idx_tx_status      ON transactions(status);
CREATE INDEX idx_tx_due_date    ON transactions(due_date);

-- ============================================================
--  5. RESERVATIONS QUEUE
-- ============================================================
CREATE TABLE reservations (
  reservation_id  INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id         TEXT NOT NULL REFERENCES users(user_id),
  book_id         INTEGER NOT NULL REFERENCES books(book_id),
  request_date    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  queue_position  INTEGER,
  status          TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','ready_for_pickup','fulfilled','cancelled','expired')),
  expiry_date     DATETIME,
  notified_at     DATETIME,
  fulfilled_at    DATETIME
);

CREATE INDEX idx_res_user_id  ON reservations(user_id);
CREATE INDEX idx_res_book_id  ON reservations(book_id);
CREATE INDEX idx_res_status   ON reservations(status);

-- ============================================================
--  6. BOOK REVIEWS
-- ============================================================
CREATE TABLE book_reviews (
  review_id    INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      TEXT NOT NULL REFERENCES users(user_id),
  book_id      INTEGER NOT NULL REFERENCES books(book_id),
  rating       INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  review_text  TEXT,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (user_id, book_id)
);

-- ============================================================
--  7. COURSE RESERVES (Faculty Feature)
-- ============================================================
CREATE TABLE course_reserves (
  list_id      INTEGER PRIMARY KEY AUTOINCREMENT,
  faculty_id   TEXT NOT NULL REFERENCES users(user_id),
  course_name  TEXT NOT NULL,
  course_code  TEXT,
  semester     TEXT,
  visibility   TEXT NOT NULL DEFAULT 'department'
                 CHECK (visibility IN ('public','department','class')),
  notes        TEXT,
  is_published INTEGER NOT NULL DEFAULT 0, -- SQLite uses 0/1 for boolean
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE course_reserve_books (
  list_id    INTEGER NOT NULL REFERENCES course_reserves(list_id) ON DELETE CASCADE,
  book_id    INTEGER NOT NULL REFERENCES books(book_id) ON DELETE CASCADE,
  sort_order INTEGER DEFAULT 0,
  added_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (list_id, book_id)
);

-- ============================================================
--  8. PURCHASE REQUESTS
-- ============================================================
CREATE TABLE purchase_requests (
  request_id      INTEGER PRIMARY KEY AUTOINCREMENT,
  requester_id    TEXT NOT NULL REFERENCES users(user_id),
  title           TEXT NOT NULL,
  author          TEXT,
  isbn            TEXT,
  doi             TEXT,
  publisher       TEXT,
  publication_year INTEGER,
  edition         TEXT,
  copies_needed   INTEGER NOT NULL DEFAULT 1,
  department      TEXT,
  reason          TEXT NOT NULL,
  student_impact  TEXT NOT NULL DEFAULT 'low'
                    CHECK (student_impact IN ('low','medium','high')),
  estimated_cost  REAL,
  status          TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','librarian_review','admin_approval','ordered','received','rejected')),
  librarian_note  TEXT,
  admin_note      TEXT,
  reviewed_by     TEXT REFERENCES users(user_id),
  reviewed_at     DATETIME,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
--  9. BULK ISSUE REQUESTS
-- ============================================================
CREATE TABLE bulk_issue_requests (
  bulk_id       INTEGER PRIMARY KEY AUTOINCREMENT,
  faculty_id    TEXT NOT NULL REFERENCES users(user_id),
  book_id       INTEGER NOT NULL REFERENCES books(book_id),
  copies_needed INTEGER NOT NULL,
  location      TEXT NOT NULL,
  semester      TEXT,
  class_ids     TEXT, -- JSON array of class codes
  notes         TEXT,
  status        TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending','approved','in_progress','completed','rejected')),
  librarian_id  TEXT REFERENCES users(user_id),
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
--  10. NOTIFICATIONS
-- ============================================================
CREATE TABLE notifications (
  notification_id  INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id          TEXT NOT NULL REFERENCES users(user_id),
  type             TEXT NOT NULL
                     CHECK (type IN ('due_date_warning','fine_accrued','book_ready','new_acquisition','system','purchase_update','bulk_update')),
  title            TEXT NOT NULL,
  message          TEXT NOT NULL,
  is_read          INTEGER NOT NULL DEFAULT 0, -- SQLite uses 0/1 for boolean
  action_url       TEXT,
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_notif_user_id ON notifications(user_id);
CREATE INDEX idx_notif_is_read ON notifications(is_read);

-- ============================================================
--  11. AUDIT LOG
-- ============================================================
CREATE TABLE audit_logs (
  log_id          INTEGER PRIMARY KEY AUTOINCREMENT,
  actual_user_id  TEXT NOT NULL REFERENCES users(user_id),
  active_role     TEXT NOT NULL,
  target_user_id  TEXT REFERENCES users(user_id),    -- for cross-role logins
  action          TEXT NOT NULL,                     -- 'POST /api/users'
  method          TEXT NOT NULL,                     -- GET, POST, PUT, DELETE
  endpoint        TEXT NOT NULL,
  payload         TEXT,                              -- JSON string (sanitized, no passwords)
  ip_address      TEXT,
  user_agent      TEXT,
  status_code     INTEGER,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_audit_user     ON audit_logs(actual_user_id);
CREATE INDEX idx_audit_ts       ON audit_logs(created_at DESC);
CREATE INDEX idx_audit_action   ON audit_logs(action);

-- ============================================================
--  12. SYSTEM SETTINGS
-- ============================================================
CREATE TABLE settings (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,
  description TEXT,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_by  TEXT REFERENCES users(user_id)
);

INSERT INTO settings (key, value, description) VALUES
  ('fine_per_day_student',  '2.00',  '₹ Fine per overdue day for students'),
  ('fine_per_day_faculty',  '0.00',  '₹ Fine per overdue day for faculty (exemption)'),
  ('loan_days_student',     '14',    'Default loan period in days for students'),
  ('loan_days_faculty',     '180',   'Default loan period in days for faculty'),
  ('max_books_student',     '3',     'Max books a student can borrow simultaneously'),
  ('max_books_faculty',     '5',     'Max books a faculty can borrow simultaneously'),
  ('max_renewals',          '2',     'Max renewal count per transaction'),
  ('faculty_block_days',    '30',    'Days after which overdue faculty account is blocked'),
  ('otp_expiry_minutes',    '10',    'OTP validity in minutes for password reset'),
  ('jwt_expiry_hours',      '24',    'JWT token validity in hours');

-- ============================================================
--  13. BACKUP LOG
-- ============================================================
CREATE TABLE backup_logs (
  backup_id    INTEGER PRIMARY KEY AUTOINCREMENT,
  triggered_by TEXT REFERENCES users(user_id),
  type         TEXT NOT NULL DEFAULT 'manual'
                 CHECK (type IN ('manual','scheduled')),
  file_path    TEXT,
  size_bytes   INTEGER,
  status       TEXT NOT NULL DEFAULT 'success'
                 CHECK (status IN ('success','failed','in_progress')),
  started_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at DATETIME
);

-- ============================================================
--  14. VIEWS (Convenience Queries)
-- ============================================================

-- Active loans with user & book info
CREATE OR REPLACE VIEW v_active_loans AS
SELECT
  t.transaction_id,
  t.user_id,
  u.first_name || ' ' || u.last_name AS borrower_name,
  r.role_name,
  t.book_id,
  b.title,
  b.isbn,
  t.checkout_date,
  t.due_date,
  t.renewal_count,
  t.fine_per_day,
  GREATEST(0, EXTRACT(DAY FROM (NOW() - t.due_date))::INT) AS days_overdue,
  GREATEST(0, EXTRACT(DAY FROM (NOW() - t.due_date))::INT) * t.fine_per_day AS current_fine,
  t.status
FROM transactions t
JOIN users u ON u.user_id = t.user_id
JOIN roles r ON r.role_id = u.role_id
JOIN books b ON b.book_id = t.book_id
WHERE t.return_date IS NULL;

-- Overdue summary per user
CREATE OR REPLACE VIEW v_overdue_summary AS
SELECT
  user_id,
  COUNT(*)                                            AS overdue_count,
  SUM(GREATEST(0, EXTRACT(DAY FROM (NOW() - due_date))::INT) * fine_per_day - fine_paid - fine_waived)
                                                      AS total_fine_due
FROM transactions
WHERE return_date IS NULL
  AND due_date < NOW()
GROUP BY user_id;

-- Book availability snapshot
CREATE OR REPLACE VIEW v_book_availability AS
SELECT
  b.book_id, b.title, b.isbn, b.total_copies,
  b.available_copies,
  COUNT(r.reservation_id) AS queue_length,
  b.status, b.location_code,
  ROUND(AVG(br.rating)::NUMERIC, 1) AS avg_rating
FROM books b
LEFT JOIN reservations r ON r.book_id = b.book_id AND r.status = 'pending'
LEFT JOIN book_reviews br ON br.book_id = b.book_id
GROUP BY b.book_id;

-- ============================================================
--  15. NIGHTLY CRON HELPER FUNCTIONS
-- ============================================================

-- Mark transactions as overdue (called by pg_cron or app cron)
CREATE OR REPLACE FUNCTION run_nightly_overdue_check()
RETURNS INT LANGUAGE plpgsql AS $$
DECLARE
  v_count INT := 0;
BEGIN
  UPDATE transactions
  SET status = 'overdue',
      fine_accrued = GREATEST(0, EXTRACT(DAY FROM (NOW() - due_date))::INT) * fine_per_day
  WHERE return_date IS NULL
    AND due_date < NOW()
    AND status != 'overdue';
  GET DIAGNOSTICS v_count = ROW_COUNT;

  -- Insert due-date warning notifications (2 days before due)
  INSERT INTO notifications (user_id, type, title, message)
  SELECT t.user_id,
         'due_date_warning',
         'Book Due Soon',
         'Your book "' || b.title || '" is due in 2 days on ' || TO_CHAR(t.due_date,'DD Mon YYYY') || '.'
  FROM transactions t
  JOIN books b ON b.book_id = t.book_id
  WHERE t.return_date IS NULL
    AND t.due_date::DATE = CURRENT_DATE + INTERVAL '2 days'
    AND NOT EXISTS (
      SELECT 1 FROM notifications n
      WHERE n.user_id = t.user_id AND n.type = 'due_date_warning'
        AND n.message LIKE '%' || b.title || '%'
        AND n.created_at::DATE = CURRENT_DATE
    );

  RETURN v_count;
END;
$$;

-- ============================================================
--  DONE
-- ============================================================
COMMENT ON DATABASE CURRENT_DATABASE() IS 'Vemu Institute of Technology — Library Management System v1.0';
