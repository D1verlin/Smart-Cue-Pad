// ─────────────────────────────────────────────────────────────
//  Smart Cue Pad — Admin Panel JavaScript
// ─────────────────────────────────────────────────────────────

const API = '';   // same-origin

// ── State ─────────────────────────────────────────────────────
let currentAdmin = null;   // { userId, name, isAdmin }
let allUsers     = [];
let allHistory   = [];

// ══════════════════════════════════════════════════════════════
//  UTILS
// ══════════════════════════════════════════════════════════════
function $(sel, ctx = document) { return ctx.querySelector(sel); }
function $$(sel, ctx = document) { return [...ctx.querySelectorAll(sel)]; }

function showToast(msg, type = 'info') {
  const stack = $('#toast-stack');
  const icons = {
    success: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>`,
    error:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`,
    info:    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`,
  };
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `${icons[type] ?? icons.info}<span>${msg}</span>`;
  stack.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

function fmtDate(str) {
  if (!str) return '—';
  return str.replace('T', ' ').substring(0, 16);
}

function initials(name, login) {
  const src = name || login || '?';
  return src.slice(0, 2).toUpperCase();
}

// ══════════════════════════════════════════════════════════════
//  AUTH
// ══════════════════════════════════════════════════════════════
async function doLogin(e) {
  e.preventDefault();
  const login    = $('#login-input').value.trim();
  const password = $('#pass-input').value;
  const errEl    = $('#login-error');
  const btn      = $('#login-btn');

  errEl.classList.remove('show');
  btn.disabled = true;
  btn.textContent = 'Входим…';

  try {
    const res = await fetch(`${API}/api/auth/admin-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login, password })
    });

    if (res.status === 401 || res.status === 403) {
      const data = await res.json().catch(() => ({}));
      errEl.textContent = data.message || 'Неверный логин или пароль';
      errEl.classList.add('show');
      return;
    }
    if (!res.ok) throw new Error('Ошибка сервера');

    const data = await res.json();
    if (!data.success) {
      errEl.textContent = data.message || 'Ошибка';
      errEl.classList.add('show');
      return;
    }

    currentAdmin = { userId: data.userId, name: data.name, isAdmin: data.isAdmin };
    sessionStorage.setItem('admin_session', JSON.stringify(currentAdmin));
    showAdminPanel();

  } catch (err) {
    errEl.textContent = 'Не удалось подключиться к серверу';
    errEl.classList.add('show');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Войти';
  }
}

function doLogout() {
  sessionStorage.removeItem('admin_session');
  currentAdmin = null;
  $('#admin-panel').style.display = 'none';
  $('#login-screen').style.display = 'flex';
  $('#login-input').value = '';
  $('#pass-input').value  = '';
}

// ══════════════════════════════════════════════════════════════
//  PANEL INIT
// ══════════════════════════════════════════════════════════════
function showAdminPanel() {
  $('#login-screen').style.display = 'none';
  $('#admin-panel').style.display = 'block';

  const name = currentAdmin?.name || 'Администратор';
  $('#sidebar-user-name').textContent   = name;
  $('#sidebar-user-avatar').textContent = initials(name, '');

  switchTab('stats');
  loadStats();
}

// ══════════════════════════════════════════════════════════════
//  TABS
// ══════════════════════════════════════════════════════════════
function switchTab(tab) {
  $$('.nav-item').forEach(el => el.classList.remove('active'));
  $$('.tab-panel').forEach(el => el.classList.remove('active'));

  $(`[data-tab="${tab}"]`).classList.add('active');
  $(`#tab-${tab}`).classList.add('active');

  const titles = {
    stats:   { h: 'Статистика',   sub: 'Общая сводка по системе' },
    users:   { h: 'Пользователи', sub: 'Управление учётными записями' },
    history: { h: 'История',      sub: 'Записи о проанализированных треках' },
  };
  const t = titles[tab] ?? {};
  $('#header-title').textContent = t.h ?? '';
  $('#header-sub').textContent   = t.sub ?? '';

  if (tab === 'users')   loadUsers();
  if (tab === 'history') loadHistory();
}

// ══════════════════════════════════════════════════════════════
//  БЛОК: СТАТИСТИКА
// ══════════════════════════════════════════════════════════════
async function loadStats() {
  try {
    const [uRes, hRes] = await Promise.all([
      fetch(`${API}/api/users/count`),
      fetch(`${API}/api/history/count`)
    ]);
    const uData = await uRes.json();
    const hData = await hRes.json();

    $('#stat-users').textContent   = uData.count ?? '—';
    $('#stat-tracks').textContent  = hData.count ?? '—';

    // Recent history for activity feed
    const hAll = await fetch(`${API}/api/history`).then(r => r.json());
    const recent = hAll.slice(0, 5);
    renderActivity(recent);

  } catch (err) {
    console.error('loadStats:', err);
  }
}

function renderActivity(items) {
  const el = $('#activity-list');
  if (!items.length) {
    el.innerHTML = `<div class="empty-state"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg><p>Нет записей</p></div>`;
    return;
  }
  el.innerHTML = items.map(h => `
    <tr>
      <td><div class="avatar" style="display:inline-flex">${initials(h.userName, h.userLogin)}</div></td>
      <td style="padding-left:8px">${h.userLogin ?? '—'}</td>
      <td style="max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${h.bmpName}</td>
      <td><span class="badge badge-purple">${h.cuePointsCount} точек</span></td>
      <td style="color:var(--text-2)">${h.date}</td>
    </tr>
  `).join('');
}

// ══════════════════════════════════════════════════════════════
//  БЛОК: ПОЛЬЗОВАТЕЛИ
// ══════════════════════════════════════════════════════════════
async function loadUsers() {
  const tbody = $('#users-tbody');
  tbody.innerHTML = `<tr><td colspan="7" style="padding:24px;text-align:center"><div class="spinner"></div></td></tr>`;

  try {
    const res = await fetch(`${API}/api/users`);
    allUsers = await res.json();
    renderUsers(allUsers);
  } catch {
    showToast('Ошибка загрузки пользователей', 'error');
  }
}

function renderUsers(users) {
  const tbody = $('#users-tbody');
  if (!users.length) {
    tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="9" cy="7" r="4"/><path d="M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2"/></svg>
      <p>Пользователей нет</p></div></td></tr>`;
    return;
  }
  tbody.innerHTML = users.map(u => `
    <tr>
      <td>
        <div style="display:flex;align-items:center;gap:10px">
          <div class="avatar">${initials(u.name, u.login)}</div>
          <div>
            <div style="font-weight:600">${u.login}</div>
            <div style="font-size:11px;color:var(--text-2)">${u.name ?? ''}</div>
          </div>
        </div>
      </td>
      <td style="color:var(--text-2)">${u.email || '—'}</td>
      <td>${u.isAdmin ? '<span class="badge-role">Admin</span>' : '<span class="badge-role" style="background:var(--bg3);color:var(--t2)">User</span>'}</td>
      <td style="color:var(--text-2)">${u.createdAt}</td>
      <td>
        <div style="display:flex;gap:6px">
          <button class="btn btn-ghost btn-sm" onclick="openEditUser(${u.id})" title="Редактировать">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="13" height="13"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            Изменить
          </button>
          <button class="btn btn-danger btn-sm" onclick="deleteUser(${u.id},'${u.login}')" title="Удалить">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="13" height="13"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
          </button>
        </div>
      </td>
    </tr>
  `).join('');
}

function filterUsers(q) {
  const lq = q.toLowerCase();
  renderUsers(allUsers.filter(u =>
    u.login.toLowerCase().includes(lq) ||
    (u.name  ?? '').toLowerCase().includes(lq) ||
    (u.email ?? '').toLowerCase().includes(lq)
  ));
}

// ── Создание пользователя ─────────────────────────────────────
function openCreateUser() {
  $('#user-modal-title-text').textContent = 'Новый пользователь';
  $('#user-form').reset();
  $('#user-id').value = '';
  $('#user-pass-row').style.display = 'block';
  $('#user-modal').classList.add('open');
}

function openEditUser(id) {
  const u = allUsers.find(x => x.id === id);
  if (!u) return;
  $('#user-modal-title-text').textContent = 'Редактировать пользователя';
  $('#user-id').value    = u.id;
  $('#user-login').value = u.login;
  $('#user-name').value  = u.name   || '';
  $('#user-email').value  = u.email  || '';
  $('#user-is-admin').checked = !!u.isAdmin;
  $('#user-pass-row').style.display = 'none';  // пароль не меняем через PUT
  $('#user-modal').classList.add('open');
}

function closeUserModal() { $('#user-modal').classList.remove('open'); }

async function saveUser(e) {
  e.preventDefault();
  const id    = $('#user-id').value;
  const login = $('#user-login').value.trim();
  const pass  = $('#user-password').value;
  const name   = $('#user-name').value.trim()   || null;
  const email  = $('#user-email').value.trim()  || null;
  const isAdm  = $('#user-is-admin').checked;

  let url, method, body;

  try {
    if (!id) {
      url = '/api/users';
      method = 'POST';
      body = { login, password: pass, name, email, isAdmin: isAdm };
    } else {
      url = `/api/users/${id}`;
      method = 'PUT';
      body = { name, email, avatarPath: null };
    }

    const res = await fetch(`${API}${url}`, {
      method: method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });

    if (res.status === 409) { showToast('Логин уже занят', 'error'); return; }
    if (!res.ok) throw new Error();
    showToast(id ? 'Данные обновлены' : 'Пользователь создан', 'success');

    closeUserModal();
    loadUsers();
    loadStats();
  } catch {
    showToast('Ошибка при сохранении', 'error');
  }
}

async function deleteUser(id, login) {
  if (!confirm(`Удалить пользователя «${login}»? Будет удалена вся его история.`)) return;
  try {
    const res = await fetch(`${API}/api/users/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error();
    showToast('Пользователь удалён', 'success');
    loadUsers();
    loadStats();
  } catch {
    showToast('Ошибка при удалении', 'error');
  }
}

// ══════════════════════════════════════════════════════════════
//  БЛОК: ИСТОРИЯ
// ══════════════════════════════════════════════════════════════
async function loadHistory() {
  const tbody = $('#history-tbody');
  tbody.innerHTML = `<tr><td colspan="6" style="padding:24px;text-align:center"><div class="spinner"></div></td></tr>`;

  try {
    const res = await fetch(`${API}/api/history`);
    allHistory = await res.json();
    renderHistory(allHistory);
  } catch {
    showToast('Ошибка загрузки истории', 'error');
  }
}

function renderHistory(items) {
  const tbody = $('#history-tbody');
  if (!items.length) {
    tbody.innerHTML = `<tr><td colspan="6"><div class="empty-state">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 20H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h7"/><path d="M15 4h4v4"/><path d="M19 4l-7 7"/></svg>
      <p>История пуста</p></div></td></tr>`;
    return;
  }
  tbody.innerHTML = items.map(h => `
    <tr>
      <td style="font-weight:600;max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${h.bmpName}</td>
      <td>
        <div style="display:flex;align-items:center;gap:8px">
          <div class="avatar" style="width:24px;height:24px;font-size:10px">${initials(h.userName, h.userLogin)}</div>
          <span>${h.userLogin ?? '—'}</span>
        </div>
      </td>
      <td><span class="badge badge-blue">${h.cuePointsCount}</span></td>
      <td>${h.analysis ? `<span class="badge badge-green">${h.analysis.bmp.toFixed(1)} BPM</span>` : '—'}</td>
      <td>${h.analysis ? formatDuration(h.analysis.duration) : '—'}</td>
      <td style="color:var(--text-2)">${h.date}</td>
      <td>
        <div style="display:flex;gap:6px">
          ${h.analysis?.xmlFilePath ? `<a href="${h.analysis.xmlFilePath}" download class="btn btn-ghost btn-sm" title="Скачать XML"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="13" height="13"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg></a>` : ''}
          ${h.analysis?.audioFilePath ? `<a href="/?historyId=${h.id}" class="btn btn-ghost btn-sm" title="Открыть в редакторе"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="13" height="13"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></a>` : ''}
          <button class="btn btn-danger btn-sm" onclick="deleteHistory(${h.id})" title="Удалить">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="13" height="13"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
          </button>
        </div>
      </td>
    </tr>
  `).join('');
}

function filterHistory(q) {
  const lq = q.toLowerCase();
  renderHistory(allHistory.filter(h =>
    h.bmpName.toLowerCase().includes(lq) ||
    (h.userLogin ?? '').toLowerCase().includes(lq)
  ));
}

function formatDuration(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

async function deleteHistory(id) {
  if (!confirm('Удалить эту запись из истории?')) return;
  try {
    const res = await fetch(`${API}/api/history/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error();
    showToast('Запись удалена', 'success');
    loadHistory();
    loadStats();
  } catch {
    showToast('Ошибка при удалении', 'error');
  }
}

// ══════════════════════════════════════════════════════════════
//  BOOTSTRAP
// ══════════════════════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', () => {
  // Check session
  const saved = sessionStorage.getItem('admin_session');
  if (saved) {
    try {
      currentAdmin = JSON.parse(saved);
      showAdminPanel();
    } catch { sessionStorage.removeItem('admin_session'); }
  }

  // Login form
  $('#login-form').addEventListener('submit', doLogin);

  // Logout
  $('#logout-btn').addEventListener('click', doLogout);

  // Nav tabs
  $$('.nav-item[data-tab]').forEach(btn =>
    btn.addEventListener('click', () => switchTab(btn.dataset.tab))
  );

  // User modal
  $('#btn-create-user').addEventListener('click', openCreateUser);
  $('#user-modal-close').addEventListener('click', closeUserModal);
  $('#user-modal-cancel').addEventListener('click', closeUserModal);
  $('#user-form').addEventListener('submit', saveUser);
  $('#user-modal').addEventListener('click', e => {
    if (e.target === e.currentTarget) closeUserModal();
  });

  // Search users
  $('#search-users').addEventListener('input', e => filterUsers(e.target.value));

  // Search history
  $('#search-history').addEventListener('input', e => filterHistory(e.target.value));

  // Refresh buttons
  $('#btn-refresh-users').addEventListener('click', loadUsers);
  $('#btn-refresh-history').addEventListener('click', loadHistory);
});
