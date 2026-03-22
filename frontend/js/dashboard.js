n // ============================================================
//  frontend/js/dashboard.js
//  Universal data loader for all role dashboards
//  Reads window.currentUser (injected by page init)
// ============================================================
'use strict';

// ── Bootstrap: inject user info into topbar ───────────────
function bootDashboard(requiredRoles = null) {
  const user = requireAuth(requiredRoles);
  if (!user) return null;

  // Populate common UI elements
  document.querySelectorAll('[data-user-name]').forEach(el => {
    el.textContent = `${user.firstName} ${user.lastName}`;
  });
  document.querySelectorAll('[data-user-id]').forEach(el => {
    el.textContent = user.userId;
  });
  document.querySelectorAll('[data-user-role]').forEach(el => {
    el.textContent = user.role.charAt(0).toUpperCase() + user.role.slice(1);
  });
  document.querySelectorAll('[data-user-email]').forEach(el => {
    el.textContent = user.email;
  });

  return user;
}

// ============================================================
//  ADMIN DASHBOARD
// ============================================================
const AdminDashboard = {
  async init() {
    const user = bootDashboard(['administrator']);
    if (!user) return;
    await Promise.all([
      this.loadStats(),
      this.loadRecentActivity(),
      this.loadUsers(),
    ]);
  },

  async loadStats() {
    try {
      const res  = await apiFetch('/reports/dashboard');
      const data = await res.json();
      if (!data.success) return;
      const s = data.data;
      document.getElementById('stat-users')?.textContent  && (document.getElementById('stat-users').textContent   = s.totalUsers?.toLocaleString());
      document.getElementById('stat-books')?.textContent  && (document.getElementById('stat-books').textContent   = s.totalBooks?.toLocaleString());
      document.getElementById('stat-loans')?.textContent  && (document.getElementById('stat-loans').textContent   = s.activeLoans?.toLocaleString());
      document.getElementById('stat-overdue')?.textContent&& (document.getElementById('stat-overdue').textContent = s.overdueCount?.toLocaleString());
    } catch (err) { console.error('[ADMIN] Stats error:', err); }
  },

  async loadRecentActivity() {
    try {
      const res  = await apiFetch('/audit?limit=10');
      const data = await res.json();
      if (!data.success) return;
      const feed = document.getElementById('activityFeed');
      if (!feed) return;
      feed.innerHTML = data.data.map(log => `
        <div class="feed-item">
          <div class="feed-dot" style="background:${log.method === 'DELETE' ? 'var(--red)' : log.method === 'POST' ? 'var(--green)' : 'var(--blue)'}"></div>
          <div>
            <div class="feed-text">${log.action}</div>
            <div class="feed-meta">${new Date(log.created_at).toLocaleString('en-IN')} · ${log.ip_address}</div>
          </div>
        </div>`).join('');
    } catch (err) { console.error('[ADMIN] Activity error:', err); }
  },

  async loadUsers(page = 1) {
    try {
      const search = document.getElementById('userSearch')?.value || '';
      const role   = document.getElementById('roleFilter')?.value   || '';
      const status = document.getElementById('statusFilter')?.value || '';
      const params = new URLSearchParams({ page, limit: 10, search, role, status });
      const res    = await apiFetch(`/users?${params}`);
      const data   = await res.json();
      if (!data.success) return;

      const tbody = document.getElementById('userTableBody');
      if (!tbody) return;
      tbody.innerHTML = data.data.map(u => `
        <tr>
          <td>
            <div class="user-cell">
              <div class="u-avatar" style="background:${roleColor(u.role_name)}">${u.first_name[0]}${u.last_name[0]}</div>
              <div><div class="u-name">${u.first_name} ${u.last_name}</div><div class="u-email">${u.email}</div></div>
            </div>
          </td>
          <td><span style="font-family:var(--font-m);font-size:.76rem">${u.user_id}</span></td>
          <td><span class="pill ${rolePill(u.role_name)}">${u.role_name}</span></td>
          <td style="font-size:.76rem">${u.department || '—'}</td>
          <td><span class="pill ${u.status === 'active' ? 'p-green' : u.status === 'suspended' ? 'p-red' : 'p-amber'}">${u.status}</span></td>
          <td style="font-size:.74rem">${new Date(u.created_at).toLocaleDateString('en-IN')}</td>
          <td style="text-align:right">
            <button class="btn btn-outline btn-sm btn-icon" onclick="AdminDashboard.editUser('${u.user_id}')">✏️</button>
            <button class="btn btn-danger  btn-sm btn-icon" onclick="AdminDashboard.deactivateUser('${u.user_id}')">🗑</button>
          </td>
        </tr>`).join('');
    } catch (err) { console.error('[ADMIN] Users error:', err); }
  },

  async createUser(formData) {
    const res  = await apiFetch('/users', { method: 'POST', body: formData });
    const data = await res.json();
    if (data.success) { toast('ok', `User ${formData.userId} created!`, '👤'); this.loadUsers(); }
    else { toast('err', data.error, '⚠️'); }
  },

  async editUser(userId) {
    const res  = await apiFetch(`/users/${userId}`);
    const data = await res.json();
    if (data.success) { openEditUserModal(data.data); }
  },

  async deactivateUser(userId) {
    if (!confirm(`Deactivate user ${userId}? They will lose access immediately.`)) return;
    const res  = await apiFetch(`/users/${userId}`, { method: 'DELETE' });
    const data = await res.json();
    if (data.success) { toast('ok', 'User deactivated.', '🗑'); this.loadUsers(); }
    else { toast('err', data.error, '⚠️'); }
  },
};

// ============================================================
//  LIBRARIAN DASHBOARD
// ============================================================
const LibrarianDashboard = {
  async init() {
    const user = bootDashboard(['librarian', 'administrator']);
    if (!user) return;
    await Promise.all([
      this.loadStats(),
      this.loadActiveLoans(),
      this.loadPendingRequests(),
    ]);
  },

  async loadStats() {
    const res = await apiFetch('/reports/dashboard');
    const data = await res.json();
    if (!data.success) return;
    const s = data.data;
    setText('stat-loans',   s.activeLoans);
    setText('stat-overdue', s.overdueCount);
    setText('stat-fines',   `₹${s.pendingFines?.toFixed(2)}`);
  },

  async loadActiveLoans() {
    const res  = await apiFetch('/circulation/active?limit=15');
    const data = await res.json();
    const tbody = document.getElementById('txTableBody');
    if (!tbody || !data.success) return;
    tbody.innerHTML = data.data.map(t => `
      <tr>
        <td style="font-family:var(--font-m);font-size:.74rem">TXN-${t.transaction_id}</td>
        <td><div style="font-weight:600">${t.borrower_name}</div><div style="font-size:.7rem;color:var(--text-muted)">${t.user_id}</div></td>
        <td style="font-size:.8rem">${t.title}</td>
        <td style="font-size:.76rem">${new Date(t.checkout_date).toLocaleDateString('en-IN')}</td>
        <td style="font-size:.76rem;color:${t.days_overdue > 0 ? 'var(--red)' : 'inherit'}">${new Date(t.due_date).toLocaleDateString('en-IN')}</td>
        <td style="font-weight:700;color:${t.current_fine > 0 ? 'var(--red)' : 'var(--green)'}">₹${t.current_fine}</td>
        <td><span class="pill ${t.status === 'overdue' ? 'p-red' : 'p-blue'}">${t.status}</span></td>
      </tr>`).join('');
  },

  async loadPendingRequests() {
    const res  = await apiFetch('/requests?status=pending');
    const data = await res.json();
    const container = document.getElementById('pendingApprovals');
    if (!container || !data.success) return;
    container.innerHTML = data.data.map(r => `
      <div class="approval-item">
        <div class="approval-info">
          <div class="approval-title">${r.title}</div>
          <div class="approval-sub">${r.first_name} ${r.last_name} · ${new Date(r.request_date).toLocaleDateString()}</div>
        </div>
        <div class="approval-actions">
          <button class="btn btn-sm btn-success" onclick="LibrarianDashboard.issueFromRequest(${r.reservation_id}, '${r.user_id}', ${r.book_id})">✓ Issue</button>
          <button class="btn btn-sm btn-danger"  onclick="LibrarianDashboard.cancelRequest(${r.reservation_id})">✕</button>
        </div>
      </div>`).join('');
  },

  async issueBook(userId, bookId) {
    const res  = await apiFetch('/circulation/issue', { method: 'POST', body: { userId, bookId } });
    const data = await res.json();
    if (data.success) { toast('ok', data.message, '📚'); this.loadActiveLoans(); }
    else { toast('err', data.error, '❌'); }
  },

  async returnBook(transactionId) {
    const res  = await apiFetch('/circulation/return', { method: 'POST', body: { transactionId } });
    const data = await res.json();
    if (data.success) { toast(data.data.daysOverdue > 0 ? 'amber' : 'ok', data.message, '📥'); this.loadActiveLoans(); }
    else { toast('err', data.error, '❌'); }
  },
};

// ============================================================
//  STUDENT DASHBOARD
// ============================================================
const StudentDashboard = {
  async init() {
    const user = bootDashboard(); // Allow all authenticated users
    if (!user) return;
    await Promise.all([
      this.loadCurrentBooks(user.userId),
      this.loadNotifications(user.userId),
    ]);
  },

  async loadCurrentBooks(userId) {
    const res  = await apiFetch(`/circulation/history/${userId}`);
    const data = await res.json();
    if (!data.success) return;
    const active = data.data.filter(t => !t.return_date);
    const car = document.getElementById('currentBooksCarousel');
    if (!car) return;
    car.innerHTML = active.map(t => {
      const daysLeft = Math.max(0, Math.floor((new Date(t.due_date) - Date.now()) / 86400000));
      const pct = Math.round(daysLeft / 14 * 100);
      const urgColor = daysLeft <= 2 ? 'var(--red)' : daysLeft <= 5 ? 'var(--amber)' : 'var(--green)';
      return `
        <div class="book-card">
          <div class="book-cover" style="background:#ede9fe;font-size:2.5rem">📖</div>
          <div class="book-info">
            <div class="book-title">${t.title}</div>
            <div class="book-progress-wrap">
              <div class="bp-meta">
                <span style="color:${urgColor};font-weight:700">${daysLeft}d left</span>
                <span>Due ${new Date(t.due_date).toLocaleDateString('en-IN',{day:'numeric',month:'short'})}</span>
              </div>
              <div class="bp-bar"><div class="bp-fill" style="width:${pct}%;background:${urgColor}"></div></div>
            </div>
            <button class="btn btn-outline btn-sm" style="width:100%;margin-top:8px"
              onclick="StudentDashboard.requestRenewal(${t.transaction_id})">🕒 Renew</button>
          </div>
        </div>`;
    }).join('') || '<p style="color:var(--text-muted);font-size:.85rem;padding:16px">No books currently issued.</p>';
  },

  async requestRenewal(transactionId) {
    const res  = await apiFetch('/circulation/renew', { method: 'POST', body: { transactionId } });
    const data = await res.json();
    if (data.success) toast('ok', data.message, '🔄');
    else toast('err', data.error, '⚠️');
  },

  async loadNotifications(userId) {
    const res  = await apiFetch('/notifications');
    const data = await res.json();
    const el   = document.getElementById('dashTimeline');
    if (!el || !data.success) return;
    el.innerHTML = data.data.slice(0,6).map(n => `
      <div class="tline-item">
        <div class="tline-dot ${n.is_read ? '' : 'unread'}">${n.type === 'due_date_warning' ? '⚠️' : n.type === 'fine_accrued' ? '💰' : n.type === 'book_ready' ? '✅' : '🔔'}</div>
        <div class="tline-body">
          <div class="tline-msg">${n.message}</div>
          <div class="tline-ts">${new Date(n.created_at).toLocaleString('en-IN')}${n.is_read ? '' : ' · <span style="color:var(--violet-2);font-weight:700">New</span>'}</div>
        </div>
      </div>`).join('');
  },

  async reserveBook(bookId) {
    const res  = await apiFetch('/requests', { method: 'POST', body: { bookId } });
    const data = await res.json();
    if (data.success) toast('ok', data.message, '📌');
    else toast('err', data.error, '⚠️');
  },

  async searchBooks(query, filters = {}) {
    const params = new URLSearchParams({ search: query, ...filters });
    const res    = await apiFetch(`/books?${params}`);
    const data   = await res.json();
    return data.success ? data.data : [];
  },
};

// ============================================================
//  FACULTY DASHBOARD
// ============================================================
const FacultyDashboard = {
  async init() {
    const user = bootDashboard(['faculty', 'librarian', 'administrator']);
    if (!user) return;
    await Promise.all([
      this.loadMyBooks(user.userId),
      this.loadCourseReserves(),
      this.loadProcurementRequests(),
    ]);
  },

  async loadMyBooks(userId) {
    const res  = await apiFetch(`/circulation/history/${userId}`);
    const data = await res.json();
    if (!data.success) return;
    const active = data.data.filter(t => !t.return_date);
    const grid   = document.getElementById('bookshelfGrid');
    if (!grid) return;
    grid.innerHTML = active.map(t => {
      const daysLeft = Math.max(0, Math.floor((new Date(t.due_date) - Date.now()) / 86400000));
      const pct = Math.round(daysLeft / 180 * 100);
      return `
        <div class="bk-card">
          <div class="bk-spine" style="background:var(--P500)"></div>
          <div class="bk-body">
            <div class="bk-title">${t.title}</div>
            <div style="margin-top:8px">
              <div class="due-bar"><div class="due-fill" style="width:${pct}%;background:${daysLeft < 30 ? 'var(--amber)' : 'var(--P400)'}"></div></div>
              <div class="due-txt"><span>${daysLeft}d left</span><span>Due ${new Date(t.due_date).toLocaleDateString('en-IN')}</span></div>
            </div>
            <button class="btn btn-outline btn-sm" style="width:100%;margin-top:8px"
              onclick="FacultyDashboard.renew(${t.transaction_id})">🔄 Renew</button>
          </div>
        </div>`;
    }).join('');
  },

  async renew(transactionId) {
    const res = await apiFetch('/circulation/renew', { method: 'POST', body: { transactionId } });
    const data = await res.json();
    toast(data.success ? 'ok' : 'err', data.message || data.error, data.success ? '🔄' : '⚠️');
  },

  async loadCourseReserves() {
    const res  = await apiFetch('/reserves');
    const data = await res.json();
    return data.success ? data.data : [];
  },

  async createReserve(payload) {
    const res  = await apiFetch('/reserves', { method: 'POST', body: payload });
    const data = await res.json();
    if (data.success) toast('ok', 'Course reserve created!', '📚');
    else toast('err', data.error, '⚠️');
    return data;
  },

  async submitPurchaseRequest(payload) {
    const res  = await apiFetch('/procurement', { method: 'POST', body: payload });
    const data = await res.json();
    if (data.success) toast('ok', 'Purchase recommendation submitted!', '📬');
    else toast('err', data.error, '⚠️');
    return data;
  },

  async loadProcurementRequests() {
    const res  = await apiFetch('/procurement');
    const data = await res.json();
    return data.success ? data.data : [];
  },
};

// ============================================================
//  SHARED UTILITIES
// ============================================================
function setText(id, val) {
  const el = document.getElementById(id);
  if (el && val !== undefined) el.textContent = val;
}

function roleColor(role) {
  const map = { administrator:'#e63946', librarian:'#f4a261', faculty:'#4b9fe6', student:'#2ecc87' };
  return map[role] || '#888';
}

function rolePill(role) {
  const map = { administrator:'p-red', librarian:'p-amber', faculty:'p-blue', student:'p-green' };
  return map[role] || 'p-ink';
}

function toast(type, msg, icon = 'ℹ️') {
  // Delegates to the page's toast() function (defined per-dashboard HTML)
  if (typeof window.toast === 'function') return window.toast(type, msg, icon);
  console.log(`[TOAST ${type}]`, msg);
}

// ── Auto-detect which dashboard we're on and init ─────────
document.addEventListener('DOMContentLoaded', () => {
  const body = document.body;
  if      (body.dataset.dashboard === 'admin')     AdminDashboard.init();
  else if (body.dataset.dashboard === 'librarian') LibrarianDashboard.init();
  else if (body.dataset.dashboard === 'student')   StudentDashboard.init();
  else if (body.dataset.dashboard === 'faculty')   FacultyDashboard.init();
});

// Expose globally
window.AdminDashboard     = AdminDashboard;
window.LibrarianDashboard = LibrarianDashboard;
window.StudentDashboard   = StudentDashboard;
window.FacultyDashboard   = FacultyDashboard;
