/**
 * Smart Cue Pad — Frontend Logic v2
 * WaveSurfer.js v7 · Lucide icons · Glassmorphism OLED UI
 *
 * Fixes vs v1:
 *  • Export sends actual cue points (was empty if PeakFinder returned nothing)
 *  • UTF-8 XML via fixed RekordboxExporter
 *  • Region ↔ cue ID tracked in Map (no closure staleness)
 *  • Volume slider with mute toggle
 *  • Manual Add Cue at current playback position
 *  • Delete per cue-point row
 *  • Keyboard shortcuts: Space=play, ←/→=seek, A=add cue
 */

import WaveSurfer      from 'wavesurfer.js';
import RegionsPlugin   from 'wavesurfer-regions';

// ── Cue type colour map (matches backend PeakFinder & CSS vars) ──────────────
const CUE_COLORS = {
  'Intro':     '#BF5AF2',   // purple
  'Drop':      '#FF006E',   // pink
  'Breakdown': '#4D8EFF',   // blue
  'Outro':     '#00FF87',   // green
  'Hot Cue':   '#FFB800',   // amber
};

const RU_LABELS = {
  'Intro':     'Интро',
  'Drop':      'Дроп',
  'Breakdown': 'Брейкдаун',
  'Outro':     'Аутро',
  'Hot Cue':   'Hot Cue',
};
const ruLabel = label => RU_LABELS[label] ?? label;

const ALLOWED_EXTS  = new Set(['.mp3', '.wav', '.m4a', '.aac']);
const MAX_SIZE      = 100 * 1024 * 1024; // 100 MB

// ── Application state ────────────────────────────────────────────────────────
const S = {
  ws:        null,          // WaveSurfer instance
  regions:   null,          // RegionsPlugin
  regionMap: new Map(),     // cueId (number) → WaveSurfer region object
  cuePoints: [],            // current list — source of truth
  result:    null,          // last AnalysisResult from server
  file:      null,          // current audio file
  isFromHistory: false,     // flag to indicate if track was loaded from history
  historyId: null,          // the ID of the loaded history record
  playing:   false,
  muted:     false,
  volume:    1,
  zoom:      1,
  raf:       null,
  nextId:    9000,          // ID counter for manually added cues
  selectedCueType: 'Drop',  // Custom dropdown cue type selection
};

// ── DOM shortcuts ─────────────────────────────────────────────────────────────
const $  = id => document.getElementById(id);
const heroSec       = $('hero-section');
const uploadSec     = $('upload-section');
const uploadZone    = $('upload-zone');
const fileInput     = $('file-input');
const progressCard  = $('progress-card');
const progressFill  = $('progress-fill');
const progressText  = $('progress-text');
const progressPct   = $('progress-pct');
const analyzerSec   = $('analyzer-section');
const elTrackTitle  = $('track-title');
const elTrackSub    = $('track-sub');
const elBpm         = $('bpm-val');
const elDur         = $('dur-val');
const elCuesCount   = $('cues-count');
const elCueBadge    = $('cue-badge');
const playBtn       = $('play-btn');
const stopBtn       = $('stop-btn');
const elCurrentTime = $('current-time');
const elTimeNow     = $('time-current');
const elTimeTotal   = $('time-total');
const volSlider     = $('volume-slider');
const elVolPct      = $('vol-pct');
const muteBtn       = $('mute-btn');
const addCueBtn     = $('add-cue-btn');
const newTrackBtn   = $('new-track-btn');
const clearCuesBtn  = $('clear-cues-btn');
const exportBtn     = $('export-btn');
const saveHistoryBtn = $('save-history-btn');
const zoomInBtn     = $('zoom-in-btn');
const zoomOutBtn    = $('zoom-out-btn');
const zoomResetBtn  = $('zoom-reset-btn');
const elZoomLabel   = $('zoom-label');
const cueListEl     = $('cue-list');
const toastStack    = $('toast-stack');

// ── Utilities ─────────────────────────────────────────────────────────────────
function fmt(s) {
  if (!isFinite(s) || s < 0) return '0:00.000';
  const m = Math.floor(s / 60);
  return `${m}:${(s % 60).toFixed(3).padStart(6, '0')}`;
}

function hexRgba(hex, a) {
  const n = parseInt(hex.replace('#',''), 16);
  return `rgba(${(n>>16)&255},${(n>>8)&255},${n&255},${a})`;
}

function toast(msg, type = 'info', ms = 4200) {
  const icon = { success: 'check-circle', error: 'x-circle', info: 'info' }[type] ?? 'info';
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.innerHTML = `<i data-lucide="${icon}"></i><span>${msg}</span>`;
  toastStack.appendChild(t);
  lucide.createIcons();
  setTimeout(() => {
    t.style.animation = 'tout .25s ease forwards';
    t.addEventListener('animationend', () => t.remove(), { once: true });
  }, ms);
}

// Re-renders all Lucide icons in the document (safe to call repeatedly)
function icons() { lucide.createIcons(); }

// Get dynamic base zoom (px/sec) to fit container exactly
function getBasePxPerSec() {
  if (!S.ws) return 20;
  const dur = S.ws.getDuration();
  if (!dur || dur <= 0) return 20;
  const container = $('waveform');
  return container.clientWidth / dur;
}

// Sync custom scrollbar size and position
function syncCustomScrollbar() {
  if (!S.ws) return;
  const wrapper = S.ws.getWrapper();
  if (!wrapper) return;
  const scrollContainer = wrapper.shadowRoot ? wrapper.shadowRoot.querySelector('div') : wrapper;
  if (!scrollContainer) return;

  const scrollbar = $('ws-scrollbar');
  const thumb = $('ws-scrollbar-thumb');

  const clientWidth = scrollContainer.clientWidth;
  const scrollWidth = scrollContainer.scrollWidth;

  if (scrollWidth <= clientWidth + 1) {
    scrollbar.classList.remove('visible');
    return;
  }

  scrollbar.classList.add('visible');

  const trackWidth = scrollbar.clientWidth;
  const thumbWidth = Math.max(20, (clientWidth / scrollWidth) * trackWidth);
  thumb.style.width = thumbWidth + 'px';

  const maxScrollLeft = scrollWidth - clientWidth;
  const scrollLeft = scrollContainer.scrollLeft;
  const pct = maxScrollLeft > 0 ? scrollLeft / maxScrollLeft : 0;

  const maxThumbLeft = trackWidth - thumbWidth;
  thumb.style.left = (pct * maxThumbLeft) + 'px';
}

// Initialize custom scrollbar drag behavior
function initScrollbarDrag() {
  const scrollbar = $('ws-scrollbar');
  const thumb = $('ws-scrollbar-thumb');
  let isDragging = false;
  let startX = 0;
  let startScrollLeft = 0;

  thumb.addEventListener('mousedown', (e) => {
    if (!S.ws) return;
    const wrapper = S.ws.getWrapper();
    const scrollContainer = wrapper?.shadowRoot ? wrapper.shadowRoot.querySelector('div') : wrapper;
    if (!scrollContainer) return;

    isDragging = true;
    startX = e.clientX;
    startScrollLeft = scrollContainer.scrollLeft;
    thumb.classList.add('dragging');
    document.body.style.userSelect = 'none';
    e.preventDefault();
  });

  thumb.addEventListener('touchstart', (e) => {
    if (!S.ws) return;
    const wrapper = S.ws.getWrapper();
    const scrollContainer = wrapper?.shadowRoot ? wrapper.shadowRoot.querySelector('div') : wrapper;
    if (!scrollContainer) return;

    isDragging = true;
    startX = e.touches[0].clientX;
    startScrollLeft = scrollContainer.scrollLeft;
    thumb.classList.add('dragging');
    document.body.style.userSelect = 'none';
  });

  document.addEventListener('mousemove', (e) => {
    if (!isDragging || !S.ws) return;
    const wrapper = S.ws.getWrapper();
    const scrollContainer = wrapper?.shadowRoot ? wrapper.shadowRoot.querySelector('div') : wrapper;
    if (!scrollContainer) return;

    const trackWidth = scrollbar.clientWidth;
    const thumbWidth = thumb.clientWidth;
    const scrollWidth = scrollContainer.scrollWidth;
    const clientWidth = scrollContainer.clientWidth;

    const maxScrollLeft = scrollWidth - clientWidth;
    const maxThumbLeft = trackWidth - thumbWidth;

    if (maxThumbLeft <= 0) return;

    const deltaX = e.clientX - startX;
    const scrollDelta = (deltaX / maxThumbLeft) * maxScrollLeft;
    scrollContainer.scrollLeft = Math.max(0, Math.min(maxScrollLeft, startScrollLeft + scrollDelta));
  });

  document.addEventListener('touchmove', (e) => {
    if (!isDragging || !S.ws) return;
    const wrapper = S.ws.getWrapper();
    const scrollContainer = wrapper?.shadowRoot ? wrapper.shadowRoot.querySelector('div') : wrapper;
    if (!scrollContainer) return;

    const trackWidth = scrollbar.clientWidth;
    const thumbWidth = thumb.clientWidth;
    const scrollWidth = scrollContainer.scrollWidth;
    const clientWidth = scrollContainer.clientWidth;

    const maxScrollLeft = scrollWidth - clientWidth;
    const maxThumbLeft = trackWidth - thumbWidth;

    if (maxThumbLeft <= 0) return;

    const deltaX = e.touches[0].clientX - startX;
    const scrollDelta = (deltaX / maxThumbLeft) * maxScrollLeft;
    scrollContainer.scrollLeft = Math.max(0, Math.min(maxScrollLeft, startScrollLeft + scrollDelta));
  });

  const stopDragging = () => {
    if (isDragging) {
      isDragging = false;
      thumb.classList.remove('dragging');
      document.body.style.userSelect = '';
    }
  };

  document.addEventListener('mouseup', stopDragging);
  document.addEventListener('touchend', stopDragging);

  scrollbar.addEventListener('click', (e) => {
    if (e.target === thumb) return;
    if (!S.ws) return;
    const wrapper = S.ws.getWrapper();
    const scrollContainer = wrapper?.shadowRoot ? wrapper.shadowRoot.querySelector('div') : wrapper;
    if (!scrollContainer) return;

    const rect = scrollbar.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const trackWidth = scrollbar.clientWidth;
    const thumbWidth = thumb.clientWidth;

    const targetThumbLeft = clickX - thumbWidth / 2;
    const maxThumbLeft = trackWidth - thumbWidth;
    const pct = Math.max(0, Math.min(1, targetThumbLeft / maxThumbLeft));

    const maxScrollLeft = scrollContainer.scrollWidth - scrollContainer.clientWidth;
    scrollContainer.scrollLeft = pct * maxScrollLeft;
  });
}

// Initialize custom select dropdown
function initCustomDropdown() {
  const dropdown = $('cue-dropdown');
  const trigger = $('cue-dropdown-trigger');
  const label = $('cue-dropdown-label');
  const dot = trigger.querySelector('.cue-dot');
  const optionsContainer = $('cue-dropdown-options');
  const options = optionsContainer.querySelectorAll('.custom-option');

  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    dropdown.classList.toggle('open');
  });

  options.forEach(opt => {
    opt.addEventListener('click', (e) => {
      e.stopPropagation();
      const val = opt.dataset.value;
      S.selectedCueType = val;

      options.forEach(o => o.classList.remove('selected'));
      opt.classList.add('selected');

      label.textContent = val;
      dot.style.background = CUE_COLORS[val] ?? '#fff';

      dropdown.classList.remove('open');
    });
  });

  document.addEventListener('click', () => {
    dropdown.classList.remove('open');
  });

  dropdown.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      dropdown.classList.remove('open');
    }
  });
}

// ── Upload zone ───────────────────────────────────────────────────────────────
uploadZone.addEventListener('dragover',  e => { e.preventDefault(); uploadZone.classList.add('drag-over'); });
uploadZone.addEventListener('dragleave', () => uploadZone.classList.remove('drag-over'));
uploadZone.addEventListener('drop', e => {
  e.preventDefault(); uploadZone.classList.remove('drag-over');
  const f = e.dataTransfer?.files?.[0];
  if (f) handleFile(f);
});
uploadZone.addEventListener('click', () => fileInput.click());
uploadZone.addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); }
});
fileInput.addEventListener('change', e => {
  const f = e.target.files?.[0];
  if (f) handleFile(f);
  fileInput.value = '';
});

// ── File handler ──────────────────────────────────────────────────────────────
async function handleFile(file) {
  const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
  if (!ALLOWED_EXTS.has(ext)) return toast('Неподдерживаемый формат. Используйте MP3, WAV, M4A или AAC.', 'error');
  if (file.size > MAX_SIZE)   return toast('Файл превышает лимит в 100 МБ.', 'error');

  S.file = file;
  S.isFromHistory = false;
  S.historyId = null;
  if (window.history.replaceState) {
    window.history.replaceState(null, '', window.location.pathname);
  }

  // Pause playback of the current track if it exists
  if (S.ws) {
    S.ws.pause();
  }

  // Hide the analyzer interface during upload/analysis
  analyzerSec.style.display = 'none';

  // Ensure upload section is shown (for progress), but hide the drop zone
  uploadSec.style.display = 'block';
  uploadZone.style.display = 'none';

  progressCard.style.display = 'block';
  progressFill.style.width   = '0%';
  progressText.textContent   = 'Загрузка…';
  progressPct.textContent    = '0%';

  const fd = new FormData();
  fd.append('file', file);
  const result = await xhrUpload(fd);
  progressCard.style.display = 'none';

  if (!result) {
    // If failed, restore the previous view
    if (S.ws) {
      analyzerSec.style.display = 'flex';
      analyzerSec.style.flexDirection = 'column';
      analyzerSec.style.gap = '14px';
      uploadSec.style.display = 'none';
    } else {
      uploadSec.style.display = '';
      uploadZone.style.display = '';
    }
    return;
  }

  const audioUrl = URL.createObjectURL(file);
  await initAnalyzer(result, audioUrl, file.name);
}

function xhrUpload(fd) {
  return new Promise(resolve => {
    const xhr = new XMLHttpRequest();
    const url = '/api/audio/analyze';
    xhr.open('POST', url);

    xhr.upload.addEventListener('progress', e => {
      if (!e.lengthComputable) return;
      const p = Math.round(e.loaded / e.total * 100);
      progressFill.style.width  = p + '%';
      progressPct.textContent   = p + '%';
      if (p === 100) progressText.textContent = 'Анализ…';
    });

    xhr.addEventListener('load', () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try { resolve(JSON.parse(xhr.responseText)); }
        catch { toast('Неверный ответ сервера.', 'error'); resolve(null); }
      } else {
        let msg = 'Ошибка анализа.';
        try { msg = JSON.parse(xhr.responseText).error ?? msg; } catch { /* */ }
        toast(msg, 'error');
        resolve(null);
      }
    });

    xhr.addEventListener('error', () => {
      toast('Ошибка сети — запущен ли сервер?', 'error');
      resolve(null);
    });

    xhr.send(fd);
  });
}

// ── Initialise analyzer ───────────────────────────────────────────────────────
async function initAnalyzer(result, audioUrl, fileName) {
  S.result     = result;
  // Remap colours from frontend palette
  S.cuePoints  = result.cuePoints.map(cp => ({
    ...cp,
    color: CUE_COLORS[cp.type] ?? cp.color ?? '#ffffff',
  }));

  // Hide welcome / upload elements
  uploadSec.style.display = 'none';
  uploadZone.style.display = '';

  // Show section
  analyzerSec.style.display        = 'flex';
  analyzerSec.style.flexDirection  = 'column';
  analyzerSec.style.gap            = '14px';
  analyzerSec.scrollIntoView({ behavior: 'smooth', block: 'start' });

  // Info strip
  elTrackTitle.textContent = result.trackTitle || fileName;
  elTrackSub.textContent   = `${(result.format ?? '').toUpperCase()} · всего ${fmt(result.durationSeconds)}`;
  elBpm.textContent        = result.bpm.toFixed(1);
  elDur.textContent        = fmt(result.durationSeconds);
  elTimeTotal.textContent  = fmt(result.durationSeconds);
  updateCueBadge();

  // Tear down previous instance
  if (S.ws) { S.ws.destroy(); cancelAnimationFrame(S.raf); }
  S.regionMap.clear();

  // Create plugins & WaveSurfer
  S.regions = RegionsPlugin.create();

  S.ws = WaveSurfer.create({
    container:     '#waveform',
    waveColor:     ['#BF5AF2', '#4D8EFF', '#00F5FF'],
    progressColor: ['#FF006E', '#BF5AF2', '#4D8EFF'],
    cursorColor:   '#00F5FF',
    cursorWidth:   2,
    height:        112,
    barWidth:      2,
    barGap:        1,
    barRadius:     2,
    normalize:     true,
    interact:      true,
    plugins:       [S.regions],
  });

  await S.ws.load(audioUrl);
  S.ws.setVolume(S.muted ? 0 : S.volume);

  // Set zoom base to fit track width perfectly
  const base = getBasePxPerSec();
  S.zoom = 1;
  S.ws.zoom(base);

  // Sync scrollbar on scroll or redraw
  const wrapper = S.ws.getWrapper();
  
  // Hide native scrollbar in Shadow DOM
  const shadow = document.querySelector('#waveform > div')?.shadowRoot;
  let scrollContainer = wrapper;
  if (shadow) {
      const style = document.createElement('style');
      style.textContent = `
          ::-webkit-scrollbar { display: none !important; }
          * { scrollbar-width: none !important; }
      `;
      shadow.appendChild(style);
      scrollContainer = shadow.querySelector('div') || wrapper;
  }

  if (wrapper) {
    scrollContainer.addEventListener('scroll', syncCustomScrollbar);
    
    // Smooth panning (drag to pan)
    let isPanning = false;
    let hasDragged = false;
    let startX = 0;
    let scrollLeftStart = 0;

    wrapper.addEventListener('pointerdown', (e) => {
      if (e.target !== wrapper) return;
      
      isPanning = true;
      hasDragged = false;
      startX = e.clientX;
      scrollLeftStart = scrollContainer.scrollLeft;
      wrapper.style.cursor = 'grabbing';
      wrapper.setPointerCapture(e.pointerId);
    });

    wrapper.addEventListener('pointermove', (e) => {
      if (!isPanning) return;
      const dx = e.clientX - startX;
      if (Math.abs(dx) > 3) hasDragged = true;
      scrollContainer.scrollLeft = scrollLeftStart - dx;
    });

    wrapper.addEventListener('pointerup', (e) => {
      if (isPanning) {
        isPanning = false;
        wrapper.style.cursor = '';
        wrapper.releasePointerCapture(e.pointerId);
      }
    });
    
    // Prevent WaveSurfer from seeking if we dragged
    wrapper.addEventListener('click', (e) => {
      if (hasDragged) {
        e.stopPropagation();
        e.preventDefault();
        hasDragged = false;
      }
    }, true); // useCapture = true
  }
  S.ws.on('redraw', syncCustomScrollbar);

  renderRegions(S.cuePoints);
  renderCueList(S.cuePoints);
  syncCustomScrollbar();

  S.ws.on('play',  () => { S.playing = true;  syncPlayBtn(); startRaf(); });
  S.ws.on('pause', () => { S.playing = false; syncPlayBtn(); });
  S.ws.on('finish',() => { S.playing = false; syncPlayBtn(); cancelAnimationFrame(S.raf); });
  S.ws.on('timeupdate', t => {
    const s = fmt(t);
    elCurrentTime.textContent = s;
    elTimeNow.textContent     = s;
  });

  [playBtn, stopBtn, addCueBtn, clearCuesBtn, exportBtn].forEach(b => b.disabled = false);

  const userId = window.AuthState?.getUserId();
  if (userId) {
    saveHistoryBtn.style.display = 'inline-flex';
    saveHistoryBtn.disabled = false;
    if (S.isFromHistory) {
      saveHistoryBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg> Обновить историю';
    } else {
      saveHistoryBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg> Сохранить в историю';
    }
  } else {
    saveHistoryBtn.style.display = 'none';
  }

  toast(`Загружено · ${result.bpm.toFixed(1)} BPM · обнаружено точек: ${result.cuePoints.length}`, 'success');
}

// ── Regions / Markers ─────────────────────────────────────────────────────────
function renderRegions(cuePoints) {
  S.regions.clearRegions();
  S.regionMap.clear();
  cuePoints.forEach(cp => addRegion(cp));
}

function addRegion(cp) {
  if (!S.regions) return;
  const color = CUE_COLORS[cp.type] ?? cp.color ?? '#ffffff';

  const region = S.regions.addRegion({
    id:     `r-${cp.id}`,
    start:  cp.timeSeconds,
    end:    cp.timeSeconds + 0.01,
    color:  hexRgba(color, 0.12),
    drag:   true,
    resize: false,
    content: makeMarkerEl(ruLabel(cp.label), color),
  });

  // Style the region element itself (flat border-left = marker line)
  requestAnimationFrame(() => {
    const el = region.element;
    if (el) {
      el.style.borderLeft  = `2px solid ${color}`;
      el.style.boxShadow   = 'none';
      el.style.borderRadius = '0';
    }
  });

  // Track drag end
  region.on('update-end', () => {
    const newTime = Math.round(region.start * 1000) / 1000;
    const idx = S.cuePoints.findIndex(c => c.id === cp.id);
    if (idx !== -1) {
      S.cuePoints[idx] = { ...S.cuePoints[idx], timeSeconds: newTime };
      renderCueList(S.cuePoints);
      toast(`${ruLabel(cp.label)} → ${fmt(newTime)}`, 'info', 1800);
    }
  });

  S.regionMap.set(cp.id, region);
}

function makeMarkerEl(label, color) {
  const el = document.createElement('div');
  el.style.cssText = `
    font-family: 'Inter', sans-serif;
    font-size: 10px; font-weight: 700;
    padding: 2px 8px; border-radius: var(--r-xs);
    background: ${color}; color: #000;
    white-space: nowrap; cursor: grab;
    letter-spacing: .04em; user-select: none;
    position: absolute; top: 4px; left: 0; z-index: 10;
    pointer-events: none;
  `;
  el.textContent = label;
  return el;
}

function removeRegion(cueId) {
  const r = S.regionMap.get(cueId);
  if (r) { r.remove(); S.regionMap.delete(cueId); }
}

saveHistoryBtn.addEventListener('click', async () => {
  if (!S.result) return;
  if (!S.isFromHistory && !S.file) return;

  const userId = window.AuthState?.getUserId();
  if (!userId) return toast('Войдите в аккаунт, чтобы сохранить историю', 'error');

  const btnOriginHtml = saveHistoryBtn.innerHTML;
  saveHistoryBtn.disabled = true;
  saveHistoryBtn.innerHTML = '<span class="spinner"></span> Сохранение...';

  try {
    let res;
    if (S.isFromHistory && S.historyId) {
      // Update existing history record
      const payload = {
        cuePointsJson: JSON.stringify(S.cuePoints),
        cuePointsCount: S.cuePoints.length
      };
      res = await fetch(`/api/history/${S.historyId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    } else {
      // Create new history record
      const fd = new FormData();
      fd.append('userId', userId);
      fd.append('trackName', S.result.trackTitle || S.file.name || "Unknown Track");
      fd.append('bpm', S.result.bpm);
      fd.append('duration', S.result.duration);
      fd.append('cuePointsCount', S.cuePoints.length);
      fd.append('cuePointsJson', JSON.stringify(S.cuePoints));
      fd.append('file', S.file);

      res = await fetch('/api/history', {
        method: 'POST',
        body: fd
      });
    }

    if (!res.ok) throw new Error();
    toast(S.isFromHistory ? 'История обновлена!' : 'Трек успешно сохранён в историю!', 'success');
    if (!S.isFromHistory) {
      // Convert to history mode so subsequent saves update the new record
      const data = await res.json();
      if (data.id) {
        S.isFromHistory = true;
        S.historyId = data.id;
        saveHistoryBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg> Обновить историю';
      }
    }
  } catch (e) {
    toast('Ошибка сохранения истории.', 'error');
    saveHistoryBtn.innerHTML = btnOriginHtml;
  } finally {
    saveHistoryBtn.disabled = false;
    if (!S.isFromHistory) saveHistoryBtn.innerHTML = btnOriginHtml;
  }
});

// ── Cue list rendering ────────────────────────────────────────────────────────
function updateCueBadge() {
  const n = S.cuePoints.length;
  elCuesCount.textContent = n;
  elCueBadge.textContent  = `${n} шт.`;
}

function renderCueList(cuePoints) {
  const sorted = [...cuePoints].sort((a, b) => a.timeSeconds - b.timeSeconds);
  updateCueBadge();

  if (sorted.length === 0) {
    cueListEl.innerHTML = `
      <div class="cue-empty">
        <i data-lucide="inbox"></i>
        <span>Нет cue-точек. Загрузите трек или нажмите кнопку <strong>Добавить Cue</strong>.</span>
      </div>`;
    icons(); return;
  }

  cueListEl.innerHTML = '';
  sorted.forEach((cp, i) => {
    const color = CUE_COLORS[cp.type] ?? cp.color ?? '#fff';
    const row = document.createElement('div');
    row.className = 'cue-row';
    row.setAttribute('role', 'listitem');
    row.setAttribute('aria-label', `${ruLabel(cp.label)} на ${fmt(cp.timeSeconds)}`);
    row.dataset.id = cp.id;

    row.innerHTML = `
      <span class="cue-num">${i + 1}</span>
      <div class="cue-strip" style="background:${color}"></div>
      <div class="cue-info">
        <div class="cue-lbl" style="color:${color}">${ruLabel(cp.label)}</div>
        <div class="cue-time">${fmt(cp.timeSeconds)}</div>
        ${cp.beatNumber ? `<div class="cue-beat">Доля ${cp.beatNumber}</div>` : ''}
      </div>
      <div class="cue-actions">
        <button class="cue-btn jump-btn" title="Перейти к" data-id="${cp.id}">
          <i data-lucide="play"></i>
        </button>
        <button class="cue-btn del-btn" title="Удалить" data-id="${cp.id}">
          <i data-lucide="x"></i>
        </button>
      </div>
    `;

    row.addEventListener('click', () => seekTo(cp.timeSeconds));
    row.querySelector('.jump-btn').addEventListener('click', e => {
      e.stopPropagation(); seekTo(cp.timeSeconds);
    });
    row.querySelector('.del-btn').addEventListener('click', e => {
      e.stopPropagation(); deleteCue(cp.id);
    });

    cueListEl.appendChild(row);
  });

  icons();
}

function seekTo(t) {
  if (!S.ws) return;
  const dur = S.ws.getDuration();
  if (dur > 0) S.ws.seekTo(Math.min(1, t / dur));
}

function deleteCue(id) {
  removeRegion(id);
  S.cuePoints = S.cuePoints.filter(c => c.id !== id);
  renderCueList(S.cuePoints);
  toast('Cue-точка удалена.', 'info', 2000);
}

// ── Manual add cue ────────────────────────────────────────────────────────────
addCueBtn.addEventListener('click', () => {
  if (!S.ws) return;
  const t    = S.ws.getCurrentTime();
  const type = S.selectedCueType;
  const color = CUE_COLORS[type] ?? '#ffffff';
  const bpm  = S.result?.bpm ?? 120;
  const id   = ++S.nextId;

  const cp = {
    id,
    timeSeconds: Math.round(t * 1000) / 1000,
    label:       type,
    type,
    color,
    beatNumber:  Math.round(t / (60 / bpm)) + 1,
  };

  S.cuePoints.push(cp);
  addRegion(cp);
  renderCueList(S.cuePoints);
  toast(`Точка ${ruLabel(type)} добавлена на ${fmt(t)}`, 'success', 2500);
});

// ── Playback ──────────────────────────────────────────────────────────────────
playBtn.addEventListener('click', () => { if (S.ws) S.ws.playPause(); });
stopBtn.addEventListener('click', () => {
  if (!S.ws) return;
  S.ws.stop(); S.playing = false;
  syncPlayBtn(); cancelAnimationFrame(S.raf);
});

function syncPlayBtn() {
  playBtn.innerHTML = S.playing
    ? '<i data-lucide="pause"></i>'
    : '<i data-lucide="play"></i>';
  playBtn.setAttribute('aria-label', S.playing ? 'Pause' : 'Play');
  icons();
}

function startRaf() {
  const tick = () => {
    if (!S.ws || !S.playing) return;
    const s = fmt(S.ws.getCurrentTime());
    elCurrentTime.textContent = s;
    elTimeNow.textContent     = s;
    S.raf = requestAnimationFrame(tick);
  };
  S.raf = requestAnimationFrame(tick);
}

// ── Volume ────────────────────────────────────────────────────────────────────
volSlider.addEventListener('input', () => {
  S.volume = parseFloat(volSlider.value);
  if (S.muted) { S.muted = false; syncVolIcon(); }
  if (S.ws) S.ws.setVolume(S.volume);
  elVolPct.textContent = Math.round(S.volume * 100) + '%';
  paintVolSlider();
});

muteBtn.addEventListener('click', () => {
  S.muted = !S.muted;
  if (S.ws) S.ws.setVolume(S.muted ? 0 : S.volume);
  syncVolIcon();
});

function syncVolIcon() {
  const name = S.muted || S.volume === 0 ? 'volume-x'
             : S.volume < 0.4            ? 'volume-1' : 'volume-2';
  muteBtn.innerHTML = `<i data-lucide="${name}"></i>`;
  icons();
}

function paintVolSlider() {
  const p = S.volume * 100;
  volSlider.style.background =
    `linear-gradient(90deg, var(--cyan) ${p}%, rgba(255,255,255,0.07) ${p}%)`;
}
paintVolSlider(); // initial paint

// ── Zoom ──────────────────────────────────────────────────────────────────────
zoomInBtn.addEventListener('click', () => {
  S.zoom = Math.min(S.zoom * 2, 128);
  S.ws?.zoom(S.zoom * getBasePxPerSec());
  elZoomLabel.textContent = S.zoom + '×';
  syncCustomScrollbar();
});
zoomOutBtn.addEventListener('click', () => {
  S.zoom = Math.max(S.zoom / 2, 1);
  S.ws?.zoom(S.zoom * getBasePxPerSec());
  elZoomLabel.textContent = S.zoom + '×';
  syncCustomScrollbar();
});
zoomResetBtn.addEventListener('click', () => {
  S.zoom = 1;
  S.ws?.zoom(getBasePxPerSec());
  elZoomLabel.textContent = '1×';
  syncCustomScrollbar();
});

// ── Clear all & Modal ─────────────────────────────────────────────────────────
const confirmModal = $('confirm-modal');
const btnCancelModal = $('modal-cancel-btn');
const btnConfirmModal = $('modal-confirm-btn');

function showModal() {
  confirmModal.classList.add('open');
  confirmModal.setAttribute('aria-hidden', 'false');
}

function hideModal() {
  confirmModal.classList.remove('open');
  confirmModal.setAttribute('aria-hidden', 'true');
}

clearCuesBtn.addEventListener('click', showModal);

btnCancelModal.addEventListener('click', hideModal);

btnConfirmModal.addEventListener('click', () => {
  hideModal();
  S.regions?.clearRegions();
  S.regionMap.clear();
  S.cuePoints = [];
  renderCueList([]);
  toast('Все cue-точки удалены.', 'info');
});

// ── New track ─────────────────────────────────────────────────────────────────
newTrackBtn.addEventListener('click', () => {
  fileInput.click();
});

// ── Export ────────────────────────────────────────────────────────────────────
exportBtn.addEventListener('click', async () => {
  const pts = [...S.cuePoints].sort((a, b) => a.timeSeconds - b.timeSeconds);

  if (pts.length === 0) {
    toast('Нет cue-точек для экспорта. Сначала добавьте их!', 'error');
    return;
  }

  const origHtml     = exportBtn.innerHTML;
  exportBtn.disabled = true;
  exportBtn.innerHTML = '<span class="spinner"></span> Экспорт…';

  const payload = {
    trackTitle:      S.result?.trackTitle ?? 'Unknown Track',
    artist:          'Unknown Artist',
    bpm:             S.result?.bpm        ?? 128,
    durationSeconds: S.result?.durationSeconds ?? 0,
    cuePoints:       pts.map(cp => ({          // send plain objects with correct casing
      id:          cp.id,
      timeSeconds: cp.timeSeconds,
      label:       cp.label,
      type:        cp.type,
      color:       cp.color,
      beatNumber:  cp.beatNumber ?? 1,
    })),
  };

  try {
    const res = await fetch('/api/audio/export', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify(payload),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Export failed.' }));
      throw new Error(err.error ?? 'Export failed.');
    }

    const blob     = await res.blob();
    const url      = URL.createObjectURL(blob);
    const a        = document.createElement('a');
    
    // Generate valid export filename from track title, strip invalid characters
    let validName = payload.trackTitle.replace(/[<>:"/\\|?*]/g, '').trim();
    if (!validName) validName = 'Track';
    
    a.download     = `${validName}_rekordbox.xml`;
    a.href = url; a.click();
    URL.revokeObjectURL(url);

    toast(`Экспортировано cue-точек: ${pts.length} → Rekordbox XML`, 'success');
  } catch (err) {
    toast(err.message ?? 'Ошибка экспорта.', 'error');
  } finally {
    exportBtn.disabled = false;
    exportBtn.innerHTML = origHtml;
    icons();
  }
});

// ── Keyboard shortcuts ────────────────────────────────────────────────────────
document.addEventListener('keydown', e => {
  // Ignore when user is typing in an input
  if (['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)) return;

  if (e.code === 'Space') {
    e.preventDefault(); S.ws?.playPause();
  }
  if (e.code === 'ArrowLeft' && S.ws) {
    e.preventDefault(); seekTo(Math.max(0, S.ws.getCurrentTime() - 5));
  }
  if (e.code === 'ArrowRight' && S.ws) {
    e.preventDefault(); seekTo(Math.min(S.ws.getDuration(), S.ws.getCurrentTime() + 5));
  }
  // A = add cue at current position
  if (e.code === 'KeyA' && !e.ctrlKey && !e.metaKey && S.ws) {
    addCueBtn.click();
  }
  // M = mute toggle
  if (e.code === 'KeyM') {
    muteBtn.click();
  }
});

// ── Initial disabled state ────────────────────────────────────────────────────
[playBtn, stopBtn, addCueBtn, clearCuesBtn, exportBtn].forEach(b => b.disabled = true);

// Initialize custom components
initCustomDropdown();
initScrollbarDrag();
window.addEventListener('resize', syncCustomScrollbar);

// Expose toast for auth.js hook
window._scpToast = (msg, type) => toast(msg, type ?? 'info');

// Check if we need to load a track from history
window.addEventListener('DOMContentLoaded', async () => {
  const urlParams = new URLSearchParams(window.location.search);
  const historyId = urlParams.get('historyId');
  
  if (historyId) {
    try {
      uploadSec.style.display = 'block';
      uploadZone.style.display = 'none';
      progressCard.style.display = 'block';
      progressText.textContent = 'Загрузка из истории...';
      
      const res = await fetch(`/api/history/${historyId}`);
      if (!res.ok) throw new Error();
      
      const data = await res.json();
      if (!data.analysis || !data.analysis.audioFilePath) {
        throw new Error('Аудиофайл не найден в этой записи истории.');
      }
      
      S.isFromHistory = true;
      S.historyId = historyId;
      const result = {
        trackTitle: data.bmpName,
        bpm: data.analysis.bmp,
        duration: data.analysis.duration,
        durationSeconds: data.analysis.duration,
        cuePoints: JSON.parse(data.analysis.cuePointsList || "[]")
      };
      
      progressCard.style.display = 'none';
      await initAnalyzer(result, data.analysis.audioFilePath, data.bmpName);
    } catch (e) {
      progressCard.style.display = 'none';
      uploadSec.style.display = '';
      uploadZone.style.display = '';
      toast(e.message || 'Не удалось загрузить историю.', 'error');
    }
  }
});
