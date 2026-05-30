// ─────────────────────────────────────────────────────────────
//  Smart Cue Pad — Profile Page Logic
// ─────────────────────────────────────────────────────────────

/* Depends on auth.js (loads first) */

// ── Helpers ────────────────────────────────────────────────────
function el(id) { return document.getElementById(id); }

function fmtDur(sec) {
  if (!sec) return '—';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function initials(name, login) {
  const s = name || login || '?';
  return s.slice(0, 2).toUpperCase();
}

function showMsg(elId, msg, type) {
  const e = el(elId);
  if (!e) return;
  e.textContent = msg;
  e.className = type === 'success' ? 'auth-success show' : 'auth-error show';
  if (type === 'success') setTimeout(() => e.classList.remove('show'), 4000);
}

// ── Load user data ─────────────────────────────────────────────
async function loadProfile(userId) {
  try {
    const res  = await fetch(`/api/users/${userId}`);
    if (!res.ok) throw new Error();
    const user = await res.json();
    renderProfile(user);
    return user;
  } catch {
    console.error('Failed to load profile');
  }
}

function renderProfile(user) {
  const ini = initials(user.name, user.login);

  el('prof-avatar').textContent = ini;
  el('prof-name').textContent   = user.name  || user.login;
  el('prof-login').textContent  = '@' + user.login;
  el('vw-login').textContent    = user.login;
  el('vw-name').textContent     = user.name   || '—';
  el('vw-email').textContent    = user.email  || '—';
  el('vw-created').textContent  = user.createdAt || '—';

  // Pre-fill edit form
  el('edit-name').value   = user.name   || '';
  el('edit-email').value  = user.email  || '';
}

// ── Edit profile toggle ────────────────────────────────────────
let editMode = false;

function toggleEdit() {
  editMode = !editMode;
  el('profile-view').style.display = editMode ? 'none' : 'block';
  el('profile-edit').style.display = editMode ? 'block' : 'none';
  el('toggle-edit-btn').innerHTML = editMode
    ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="12" height="12"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg> Отмена`
    : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="12" height="12"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg> Редактировать`;
  if (editMode) el('edit-name')?.focus();
}

// ── Save profile ───────────────────────────────────────────────
async function saveProfile(e) {
  e.preventDefault();
  const sess = window.AuthState?.get();
  if (!sess) return;

  const name   = el('edit-name').value.trim()   || null;
  const email  = el('edit-email').value.trim()  || null;
  const btn    = el('save-profile-btn');

  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Сохраняем…';

  try {
    const res = await fetch(`/api/users/${sess.userId}`, {
      method:  'PUT',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ name, email, avatarPath: null }),
    });

    if (!res.ok) throw new Error();
    const updated = await res.json();

    // Update session name
    window.AuthState.save({ ...sess, name: updated.name || name || sess.login });
    renderProfile({ ...updated, login: sess.login });
    renderAuthHeader();
    toggleEdit();
    showMsg('edit-success', 'Профиль обновлён!', 'success');
    lucide.createIcons();
  } catch {
    showMsg('edit-error', 'Ошибка при сохранении', 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = 'Сохранить';
  }
}

// ── Change password ────────────────────────────────────────────
async function changePassword(e) {
  e.preventDefault();
  const sess = window.AuthState?.get();
  if (!sess) return;

  const cur  = el('cur-pass').value;
  const np   = el('new-pass').value;
  const np2  = el('new-pass2').value;
  const btn  = el('change-pass-btn');

  el('pass-error').classList.remove('show');
  el('pass-success').classList.remove('show');

  if (np !== np2) { showMsg('pass-error', 'Новые пароли не совпадают', 'error'); return; }
  if (np.length < 6) { showMsg('pass-error', 'Пароль должен быть не менее 6 символов', 'error'); return; }

  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Изменяем…';

  try {
    const res = await fetch(`/api/users/${sess.userId}/password`, {
      method:  'PUT',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ currentPassword: cur, newPassword: np }),
    });
    const data = await res.json();

    if (!res.ok) { showMsg('pass-error', data.error || 'Ошибка', 'error'); return; }
    showMsg('pass-success', 'Пароль успешно изменён!', 'success');
    el('change-pass-form').reset();
  } catch {
    showMsg('pass-error', 'Ошибка соединения', 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = 'Изменить пароль';
  }
}

// ── Load history ───────────────────────────────────────────────
async function loadHistory(userId) {
  const tbody = el('history-tbody');
  tbody.innerHTML = `<tr><td colspan="5"><div class="profile-empty">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" width="28" height="28"><circle cx="12" cy="12" r="10"/></svg>
    <p>Загрузка…</p></div></td></tr>`;

  try {
    const res   = await fetch(`/api/history/user/${userId}`);
    const items = await res.json();

    if (!items.length) {
      tbody.innerHTML = `<tr><td colspan="5"><div class="profile-empty">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
        </svg>
        <p>История пуста — загрузите и проанализируйте трек на главной странице</p>
      </div></td></tr>`;
      return;
    }

    tbody.innerHTML = items.map(h => `
      <tr>
        <td style="font-weight:600;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
          ${h.bmpName}
        </td>
        <td>${h.analysis ? `<span class="badge-bpm">${h.analysis.bmp.toFixed(1)}</span>` : '—'}</td>
        <td><span class="badge-cues">${h.cuePointsCount}</span></td>
        <td style="color:var(--t2)">${h.analysis ? fmtDur(h.analysis.duration) : '—'}</td>
        <td style="color:var(--t2)">${h.date}</td>
        <td>
          <div style="display:flex;gap:8px;justify-content:flex-end">
            ${h.analysis?.xmlFilePath ? `<a href="${h.analysis.xmlFilePath}" download class="btn btn-sm btn-ghost" title="Скачать XML"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg> XML</a>` : ''}
            ${h.analysis?.audioFilePath ? `<a href="/?historyId=${h.id}" class="btn btn-sm btn-primary" title="Открыть в редакторе"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg> В редактор</a>` : ''}
          </div>
        </td>
      </tr>
    `).join('');
  } catch {
    tbody.innerHTML = `<tr><td colspan="6"><div class="profile-empty"><p>Ошибка загрузки</p></div></td></tr>`;
  }
}

// ── Toast bridge ───────────────────────────────────────────────
window._scpToast = function(msg, type = 'info') {
  const stack = el('toast-stack');
  if (!stack) return;
  const icons = {
    success: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14"><polyline points="20 6 9 17 4 12"/></svg>`,
    error:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`,
    info:    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`,
  };
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.innerHTML = `${icons[type] || ''}<span>${msg}</span>`;
  stack.appendChild(t);
  setTimeout(() => { t.style.animation = 'tout .25s ease forwards'; t.addEventListener('animationend', () => t.remove()); }, 3500);
};

// ── Init ───────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  // auth.js инициализировался первым, AuthState уже загружен
  const sess = window.AuthState?.get();

  if (!sess) {
    el('auth-gate').style.display    = 'block';
    el('profile-content').style.display = 'none';
    return;
  }

  el('auth-gate').style.display       = 'none';
  el('profile-content').style.display = 'block';

  // Load data
  await loadProfile(sess.userId);
  await loadHistory(sess.userId);

  lucide.createIcons();

  // Edit toggle
  el('toggle-edit-btn')?.addEventListener('click', () => { toggleEdit(); lucide.createIcons(); });
  el('cancel-edit-btn')?.addEventListener('click', () => { toggleEdit(); lucide.createIcons(); });
  el('edit-profile-form')?.addEventListener('submit', saveProfile);
  el('change-pass-form')?.addEventListener('submit', changePassword);
  el('refresh-history-btn')?.addEventListener('click', () => loadHistory(sess.userId));

  // Auth modal hooks for auth-gate
  window.openLoginModal    = () => document.getElementById('login-modal')?.classList.add('open');
  window.openRegisterModal = () => document.getElementById('register-modal')?.classList.add('open');

  // After login/register on this page — reload to show profile
  const origSave = window.AuthState.save.bind(window.AuthState);
  window.AuthState.save = function(data) {
    origSave(data);
    if (data) window.location.reload();
  };
});
