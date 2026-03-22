// ============================================================
//  frontend/js/auth.js
//  Handles login, token management, and role-based redirection
// ============================================================
'use strict';

const API_BASE = '/api';

// ── Token helpers ─────────────────────────────────────────
const Auth = {
  setTokens(access, refresh) {
    localStorage.setItem('accessToken',  access);
    localStorage.setItem('refreshToken', refresh);
  },
  getAccess()  { return localStorage.getItem('accessToken'); },
  getRefresh() { return localStorage.getItem('refreshToken'); },
  setUser(user){ localStorage.setItem('currentUser', JSON.stringify(user)); },
  getUser()    { try { return JSON.parse(localStorage.getItem('currentUser')); } catch { return null; } },
  clear() {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('currentUser');
  },
  isLoggedIn() { return !!Auth.getAccess() && !!Auth.getUser(); },
};

// ── Authenticated fetch wrapper with auto-refresh ─────────
async function apiFetch(endpoint, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...options.headers,
  };

  const token = Auth.getAccess();
  if (token) headers['Authorization'] = `Bearer ${token}`;

  let res = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  // Token expired — attempt silent refresh
  if (res.status === 401 && Auth.getRefresh()) {
    const refreshRes = await fetch(`${API_BASE}/auth/refresh`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ refreshToken: Auth.getRefresh() }),
    });

    if (refreshRes.ok) {
      const { accessToken } = await refreshRes.json();
      Auth.setTokens(accessToken, Auth.getRefresh());
      headers['Authorization'] = `Bearer ${accessToken}`;
      res = await fetch(`${API_BASE}${endpoint}`, { ...options, headers });
    } else {
      // Refresh failed — force logout
      Auth.clear();
      window.location.href = '/login.html?reason=session_expired';
      return;
    }
  }

  return res;
}

// ── Login form handler ────────────────────────────────────
async function handleLogin(event) {
  event.preventDefault();

  const userId   = document.getElementById('uid')?.value?.trim();
  const password = document.getElementById('pwd')?.value;
  const loginBtn = document.getElementById('signInBtn');
  const alertEl  = document.getElementById('loginAlrt');
  const alertMsg = document.getElementById('loginAlrtMsg');

  if (!userId || !password) {
    showAlert(alertEl, alertMsg, 'Please enter your User ID and password.');
    return;
  }

  // Loading state
  const origText = loginBtn.innerHTML;
  loginBtn.innerHTML = '<span class="spin"></span>Authenticating…';
  loginBtn.disabled  = true;

  try {
    const res  = await fetch(`${API_BASE}/auth/login`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ userId, password }),
    });

    const data = await res.json();

    if (!res.ok || !data.success) {
      showAlert(alertEl, alertMsg, data.error || 'Login failed. Please try again.');
      loginBtn.innerHTML = origText;
      loginBtn.disabled  = false;
      // Shake form
      document.getElementById('loginForm')?.classList.add('shake');
      setTimeout(() => document.getElementById('loginForm')?.classList.remove('shake'), 500);
      return;
    }

    // Success
    Auth.setTokens(data.data.accessToken, null); // No refresh token in simplified version
    Auth.setUser(data.data.user);

    loginBtn.innerHTML = '✓ Access Granted — Redirecting…';

    // Role-based redirect using the redirectTo from response
    setTimeout(() => {
      window.location.href = data.data.redirectTo || '/index.html';
    }, 800);

  } catch (err) {
    console.error('[AUTH] Network error:', err);
    showAlert(alertEl, alertMsg, 'Network error. Check your connection and try again.');
    loginBtn.innerHTML = origText;
    loginBtn.disabled  = false;
  }
}

// ── Guard: redirect to login if not authenticated ─────────
function requireAuth(allowedRoles = null) {
  if (!Auth.isLoggedIn()) {
    window.location.href = '/index.html?reason=not_authenticated';
    return null;
  }

  const user = Auth.getUser();

  // If specific roles are required, check them
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    window.location.href = '/index.html?reason=insufficient_access';
    return null;
  }

  return user;
}

// ── Logout ────────────────────────────────────────────────
function logout() {
  Auth.clear();
  window.location.href = '/index.html';
}

// ── Alert helper ──────────────────────────────────────────
function showAlert(alertEl, msgEl, message, type = 'err') {
  if (!alertEl) return;
  alertEl.className = `alrt alrt-${type} show`;
  if (msgEl) msgEl.textContent = message;
  // Auto-hide after 6s
  setTimeout(() => alertEl.classList.remove('show'), 6000);
}

// ── OTP flow ──────────────────────────────────────────────
async function sendOtp() {
  const email = document.getElementById('forgotEmail')?.value?.trim();
  const role  = document.getElementById('forgotRole')?.value;
  if (!email) { showAlert(document.getElementById('emailAlrt'), document.getElementById('emailAlrtMsg'), 'Please enter your email.'); return; }

  const res  = await fetch(`${API_BASE}/auth/forgot-password`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, role }),
  });
  const data = await res.json();
  if (data.success) {
    sessionStorage.setItem('resetEmail', email);
    document.querySelector('[data-otp-sent]')?.textContent.replace('{{EMAIL}}', maskEmail(email));
    goTo('view-forgot-otp');
    startTimer(60);
  } else {
    showAlert(document.getElementById('emailAlrt'), document.getElementById('emailAlrtMsg'), data.error);
  }
}

async function verifyOtp() {
  const cells  = [...document.querySelectorAll('.otp-c')];
  const otp    = cells.map(c => c.value.trim()).join('');
  const email  = sessionStorage.getItem('resetEmail');

  if (otp.length < 6) { showAlert(document.getElementById('otpAlrt'), document.getElementById('otpAlrtMsg'), 'Enter all 6 digits.'); return; }

  const res  = await fetch(`${API_BASE}/auth/verify-otp`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, otp }),
  });
  const data = await res.json();
  if (data.success) {
    sessionStorage.setItem('resetToken', data.resetToken);
    goTo('view-forgot-reset');
  } else {
    showAlert(document.getElementById('otpAlrt'), document.getElementById('otpAlrtMsg'), data.error);
    cells.forEach(c => c.style.borderColor = 'var(--error)');
    setTimeout(() => cells.forEach(c => c.style.borderColor = ''), 1500);
  }
}

async function resetPassword() {
  const newPwd  = document.getElementById('newPwd')?.value;
  const cnfPwd  = document.getElementById('cnfPwd')?.value;
  const token   = sessionStorage.getItem('resetToken');

  if (!newPwd || newPwd.length < 8) { showAlert(document.getElementById('rstAlrt'), document.getElementById('rstAlrtMsg'), 'Password must be at least 8 characters.'); return; }
  if (newPwd !== cnfPwd) { showAlert(document.getElementById('rstAlrt'), document.getElementById('rstAlrtMsg'), 'Passwords do not match.'); return; }

  const res  = await fetch(`${API_BASE}/auth/reset-password`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ resetToken: token, newPassword: newPwd }),
  });
  const data = await res.json();
  if (data.success) {
    sessionStorage.removeItem('resetToken');
    sessionStorage.removeItem('resetEmail');
    goTo('view-success');
  } else {
    showAlert(document.getElementById('rstAlrt'), document.getElementById('rstAlrtMsg'), data.error);
  }
}

// ── Countdown timer ───────────────────────────────────────
let timerHandle = null;
function startTimer(secs) {
  clearInterval(timerHandle);
  const btn = document.getElementById('rBtn');
  const tmr = document.getElementById('rTimer');
  if (btn) btn.classList.add('off');
  let rem = secs;
  if (tmr) tmr.textContent = fmt(rem);
  timerHandle = setInterval(() => {
    rem--;
    const t = document.getElementById('rTimer');
    const b = document.getElementById('rBtn');
    if (!t) { clearInterval(timerHandle); return; }
    if (rem <= 0) {
      clearInterval(timerHandle);
      t.textContent = '';
      if (b) b.classList.remove('off');
    } else { t.textContent = fmt(rem); }
  }, 1000);
}
const fmt = s => `${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;

// ── Utilities ─────────────────────────────────────────────
function maskEmail(email) {
  const [u, d] = email.split('@');
  return `${u.slice(0,3)}****${u.length > 6 ? u.slice(-2) : ''}@${d}`;
}

function goTo(viewId) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.getElementById(viewId)?.classList.add('active');
}

// ── Bind login form on page load ──────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('loginForm');
  if (form) form.addEventListener('submit', handleLogin);

  // If already logged in, redirect
  if (Auth.isLoggedIn() && window.location.pathname === '/login.html') {
    const user = Auth.getUser();
    const map  = { administrator:'/admin.html', librarian:'/librarian.html', faculty:'/faculty.html', student:'/student.html' };
    window.location.href = map[user.activeRole] || '/student.html';
  }
});

// Expose globally for inline usage in HTML
window.Auth       = Auth;
window.apiFetch   = apiFetch;
window.requireAuth= requireAuth;
window.logout     = logout;
window.sendOtp    = sendOtp;
window.verifyOtp  = verifyOtp;
window.resetPassword = resetPassword;
window.startTimer = startTimer;
window.goTo       = goTo;
