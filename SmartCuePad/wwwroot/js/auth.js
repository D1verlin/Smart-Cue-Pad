// ─────────────────────────────────────────────────────────────
//  Smart Cue Pad — Auth Module (plain script, loads before app.js)
//  Manages session in localStorage, renders header UI,
//  handles login / register / logout.
// ─────────────────────────────────────────────────────────────

/* global AuthState */
const AuthState = (() => {
  const KEY = 'scp_session';
  let _s = null;

  function load() {
    try { _s = JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { _s = null; }
    return _s;
  }
  function save(data) {
    _s = data;
    data ? localStorage.setItem(KEY, JSON.stringify(data)) : localStorage.removeItem(KEY);
  }
  function get()        { return _s; }
  function getUserId()  { return _s?.userId ?? null; }
  function isLoggedIn() { return !!_s; }

  return { load, save, get, getUserId, isLoggedIn };
})();

window.AuthState = AuthState;

// ── Helpers ────────────────────────────────────────────────────
function _initials(name, login) {
  const s = name || login || '?';
  return s.slice(0, 2).toUpperCase();
}

// ── Render header auth zone ────────────────────────────────────
function renderAuthHeader() {
  const el = document.getElementById('header-auth');
  if (!el) return;

  const sess = AuthState.get();

  if (!sess) {
    el.innerHTML = `
      <button class="btn-auth-login"    id="open-login-btn">Войти</button>
      <button class="btn-auth-register" id="open-register-btn">Регистрация</button>`;
    document.getElementById('open-login-btn')?.addEventListener('click', openLoginModal);
    document.getElementById('open-register-btn')?.addEventListener('click', openRegisterModal);
    return;
  }

  const ini = _initials(sess.name, sess.login);
  el.innerHTML = `
    <div class="user-menu-wrap" id="user-menu-wrap">
      <div class="user-menu-trigger" id="user-menu-trigger"
           role="button" tabindex="0" aria-haspopup="true" aria-label="Меню пользователя">
        <div class="header-avatar">${ini}</div>
        <span class="user-menu-name">${sess.name || sess.login}</span>
        <span class="user-menu-chevron">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="6 9 12 15 18 9"/>
          </svg>
        </span>
      </div>
      <div class="user-dropdown" id="user-dropdown" role="menu">
        <div class="user-dropdown-header">
          <div class="user-dropdown-login">${sess.login}</div>
          <div class="user-dropdown-name">${sess.name || 'Пользователь'}</div>
        </div>
        <a href="/profile.html" class="dropdown-item" role="menuitem">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
            <circle cx="12" cy="7" r="4"/>
          </svg>
          Мой профиль
        </a>
        ${sess.isAdmin ? `<a href="/admin.html" class="dropdown-item" role="menuitem">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/>
            <rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>
          </svg>
          Панель управления
        </a>` : ''}
        <button class="dropdown-item danger" id="logout-main-btn" role="menuitem">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
            <polyline points="16 17 21 12 16 7"/>
            <line x1="21" y1="12" x2="9" y2="12"/>
          </svg>
          Выйти
        </button>
      </div>
    </div>`;

  const trigger = document.getElementById('user-menu-trigger');
  const wrap    = document.getElementById('user-menu-wrap');

  trigger?.addEventListener('click', e => { e.stopPropagation(); wrap.classList.toggle('open'); });
  trigger?.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); wrap.classList.toggle('open'); } });
  document.addEventListener('click', () => wrap?.classList.remove('open'));

  document.getElementById('logout-main-btn')?.addEventListener('click', doLogout);
}

// ── Modal helpers ──────────────────────────────────────────────
function openLoginModal() {
  document.getElementById('register-modal')?.classList.remove('open');
  const m = document.getElementById('login-modal');
  m?.classList.add('open');
  document.getElementById('login-error')?.classList.remove('show');
  document.getElementById('login-form')?.reset();
  setTimeout(() => document.getElementById('login-login')?.focus(), 80);
}

function closeLoginModal() {
  document.getElementById('login-modal')?.classList.remove('open');
}

function openRegisterModal() {
  document.getElementById('login-modal')?.classList.remove('open');
  const m = document.getElementById('register-modal');
  m?.classList.add('open');
  document.getElementById('register-error')?.classList.remove('show');
  document.getElementById('register-form')?.reset();
  setTimeout(() => document.getElementById('reg-login')?.focus(), 80);
}

function closeRegisterModal() {
  document.getElementById('register-modal')?.classList.remove('open');
}

// ── Login ──────────────────────────────────────────────────────
async function doLogin(e) {
  e.preventDefault();
  const login  = document.getElementById('login-login').value.trim();
  const pass   = document.getElementById('login-pass').value;
  const errEl  = document.getElementById('login-error');
  const btn    = document.getElementById('login-submit-btn');

  errEl.classList.remove('show');
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Входим…';

  try {
    const res  = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login, password: pass }),
    });
    const data = await res.json();

    if (!res.ok) {
      errEl.textContent = data.message || 'Неверный логин или пароль';
      errEl.classList.add('show');
      return;
    }

    AuthState.save({ userId: data.userId, name: data.name, login, isAdmin: data.isAdmin });
    closeLoginModal();
    renderAuthHeader();
    window._scpToast?.('Добро пожаловать, ' + (data.name || login) + '!', 'success');
  } catch {
    errEl.textContent = 'Ошибка соединения с сервером';
    errEl.classList.add('show');
  } finally {
    btn.disabled = false;
    btn.innerHTML = 'Войти';
  }
}

// ── Register ───────────────────────────────────────────────────
async function doRegister(e) {
  e.preventDefault();
  const login  = document.getElementById('reg-login').value.trim();
  const name   = document.getElementById('reg-name').value.trim()  || null;
  const email  = document.getElementById('reg-email').value.trim() || null;
  const pass   = document.getElementById('reg-pass').value;
  const errEl  = document.getElementById('register-error');
  const btn    = document.getElementById('register-submit-btn');

  errEl.classList.remove('show');
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Создаём…';

  try {
    const res  = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login, password: pass, name, email }),
    });
    const data = await res.json();

    if (!res.ok) {
      errEl.textContent = data.message || 'Ошибка регистрации';
      errEl.classList.add('show');
      return;
    }

    AuthState.save({ userId: data.userId, name: name || data.name, login, isAdmin: false });
    closeRegisterModal();
    renderAuthHeader();
    window._scpToast?.('Аккаунт создан! Добро пожаловать 🎉', 'success');
  } catch {
    errEl.textContent = 'Ошибка соединения с сервером';
    errEl.classList.add('show');
  } finally {
    btn.disabled = false;
    btn.innerHTML = 'Создать аккаунт';
  }
}

// ── Logout ─────────────────────────────────────────────────────
function doLogout() {
  AuthState.save(null);
  renderAuthHeader();
  window._scpToast?.('Вы вышли из аккаунта', 'info');
}

// ── Bootstrap ──────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  AuthState.load();
  renderAuthHeader();

  // Overlay click closes modal
  ['login-modal', 'register-modal'].forEach(id => {
    document.getElementById(id)?.addEventListener('click', e => {
      if (e.target === e.currentTarget)
        e.currentTarget.classList.remove('open');
    });
  });

  // Escape key
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { closeLoginModal(); closeRegisterModal(); }
  });

  // Forms
  document.getElementById('login-form')?.addEventListener('submit', doLogin);
  document.getElementById('register-form')?.addEventListener('submit', doRegister);

  // Modal close buttons
  document.getElementById('login-modal-close')?.addEventListener('click', closeLoginModal);
  document.getElementById('register-modal-close')?.addEventListener('click', closeRegisterModal);

  // Switch links
  document.getElementById('switch-to-register')?.addEventListener('click', openRegisterModal);
  document.getElementById('switch-to-login')?.addEventListener('click', openLoginModal);
});
