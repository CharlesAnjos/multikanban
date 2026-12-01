import { state, emit, getKanban, subscribe, saveOnly } from './store.js';
import { $ } from './utils.js';

const MOBILE_MQ = '(max-width: 768px)';

/* ---------- modo ---------- */

export function isMobile() {
  return window.matchMedia(MOBILE_MQ).matches;
}

/* ---------- kanban/coluna ativos ---------- */

export function getActiveKanban() {
  const id = state.mobile && state.mobile.activeKanbanId;
  return id ? getKanban(id) : null;
}

export function getActiveColumn(k) {
  if (!k) return null;
  const id = state.mobile && state.mobile.activeColumnId;
  return id ? k.columns.find((c) => c.id === id) || null : null;
}

/** Garante que state.mobile aponta para algo válido (sem emitir). */
export function ensureActiveExists() {
  if (!state.mobile) state.mobile = {};

  const current = getKanban(state.mobile.activeKanbanId);
  if (!current) {
    const first = state.kanbans[0];
    if (!first) {
      state.mobile.activeKanbanId = null;
      state.mobile.activeColumnId = null;
      saveOnly();
      return;
    }
    state.mobile.activeKanbanId = first.id;
    state.mobile.activeColumnId =
      (first.columns.find((c) => c.type === 'todo') || first.columns[0] || {}).id || null;
    saveOnly();
    return;
  }

  if (!current.columns.find((c) => c.id === state.mobile.activeColumnId)) {
    state.mobile.activeColumnId =
      (current.columns.find((c) => c.type === 'todo') || current.columns[0] || {}).id || null;
    saveOnly();
  }
}

/* ---------- navegação ---------- */

export function setActive(kanbanId, columnId) {
  if (!state.mobile) state.mobile = {};
  state.mobile.activeKanbanId = kanbanId;
  state.mobile.activeColumnId = columnId;
  emit();
}

export function navigateKanban(delta) {
  const cur = getActiveKanban();
  const idx = cur
    ? state.kanbans.findIndex((k) => k.id === cur.id)
    : -1;
  const next = idx < 0 ? (delta > 0 ? 0 : state.kanbans.length - 1) : idx + delta;
  if (next < 0 || next >= state.kanbans.length) return;
  const k = state.kanbans[next];
  const col = k.columns.find((c) => c.type === 'todo') || k.columns[0];
  if (col) setActive(k.id, col.id);
}

export function navigateColumn(delta) {
  const k = getActiveKanban();
  if (!k || !k.columns.length) return;
  const c = getActiveColumn(k);
  const idx = c ? k.columns.findIndex((x) => x.id === c.id) : 0;
  const nextIdx = idx + delta;

  if (nextIdx >= 0 && nextIdx < k.columns.length) {
    setActive(k.id, k.columns[nextIdx].id);
    return;
  }

  // wrap: troca de kanban
  const kIdx = state.kanbans.findIndex((x) => x.id === k.id);
  const nkIdx = kIdx + (delta > 0 ? 1 : -1);
  if (nkIdx < 0 || nkIdx >= state.kanbans.length) return;
  const nk = state.kanbans[nkIdx];
  const col = delta > 0 ? nk.columns[0] : nk.columns[nk.columns.length - 1];
  if (col) setActive(nk.id, col.id);
}

/* ---------- barra mobile (nome + tabs) ---------- */

function renderMobileBar() {
  const tabs = $('mobile-tabs');
  if (!tabs) return;

  if (!isMobile()) {
    tabs.classList.add('hidden');
    return;
  }
  tabs.classList.remove('hidden');

  const k = getActiveKanban();
  const nameEl = $('mobile-kanban-name');
  if (nameEl) nameEl.textContent = k ? k.title : '—';

  tabs.innerHTML = '';
  if (!k) return;

  const active = getActiveColumn(k);
  for (const c of k.columns) {
    const btn = document.createElement('button');
    btn.className = 'mobile-tab' + (active && active.id === c.id ? ' is-active' : '');
    btn.textContent = c.name;
    btn.onclick = () => setActive(k.id, c.id);
    tabs.appendChild(btn);
  }

  const sel = tabs.querySelector('.mobile-tab.is-active');
  if (sel) sel.scrollIntoView({ block: 'nearest', inline: 'center' });
}

/* ---------- kanban picker ---------- */

function openKanbanPicker() {
  const modal = $('mobile-kanban-modal');
  const list = $('mobile-kanban-list');
  if (!modal || !list) return;

  list.innerHTML = '';
  const active = getActiveKanban();

  for (const k of state.kanbans) {
    const li = document.createElement('li');
    li.className = 'mobile-kanban-item' + (active && active.id === k.id ? ' is-active' : '');
    if (k.color) li.style.borderLeftColor = k.color;
    li.textContent = k.title;
    li.onclick = () => {
      const col = k.columns.find((c) => c.type === 'todo') || k.columns[0];
      if (col) setActive(k.id, col.id);
      modal.classList.add('hidden');
    };
    list.appendChild(li);
  }

  modal.classList.remove('hidden');
}

/* ---------- swipe ---------- */

function wireSwipe() {
  const container = document.querySelector('main');
  if (!container) return;

  let sx = 0, sy = 0, st = 0, startTarget = null;

  container.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    sx = t.clientX;
    sy = t.clientY;
    st = Date.now();
    startTarget = e.target;
  }, { passive: true });

  container.addEventListener('touchend', (e) => {
    if (!isMobile()) return;
    if (e.changedTouches.length !== 1) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - sx;
    const dy = t.clientY - sy;
    const dt = Date.now() - st;

    if (dt > 600) return;
    if (Math.abs(dx) < 60) return;
    if (Math.abs(dx) < Math.abs(dy) * 1.5) return;

    // ignora se começou em campos/formulários/botões
    if (startTarget && startTarget.closest &&
        startTarget.closest('input, textarea, select, button, .modal')) return;

    if (dx < 0) navigateColumn(1);
    else navigateColumn(-1);
  }, { passive: true });
}

/* ---------- wiring ---------- */

export function wireMobile() {
  ensureActiveExists();

  const mq = window.matchMedia(MOBILE_MQ);
  mq.addEventListener('change', () => {
    ensureActiveExists();
    emit();
  });

  const picker = $('mobile-kanban-picker');
  if (picker) picker.onclick = openKanbanPicker;

  const closeKanban = $('mobile-kanban-close');
  if (closeKanban) closeKanban.onclick = () => $('mobile-kanban-modal').classList.add('hidden');
  const kModal = $('mobile-kanban-modal');
  if (kModal) kModal.addEventListener('click', (e) => {
    if (e.target === kModal) kModal.classList.add('hidden');
  });

  const menuBtn = $('mobile-menu-btn');
  const menuModal = $('mobile-menu-modal');
  if (menuBtn) menuBtn.onclick = () => menuModal.classList.remove('hidden');
  const menuClose = $('mobile-menu-close');
  if (menuClose) menuClose.onclick = () => menuModal.classList.add('hidden');
  if (menuModal) menuModal.addEventListener('click', (e) => {
    if (e.target === menuModal) menuModal.classList.add('hidden');
  });

  const actionsMap = {
    search: '#search-open',
    pool: '#open-pool',
    'add-kanban': '#add-kanban',
    'add-panel': '#add-panel',
    import: '#import-open',
    backup: '#backup-open',
    theme: '#theme-toggle'
  };
  document.querySelectorAll('#mobile-menu-modal [data-action]').forEach((btn) => {
    btn.onclick = () => {
      const sel = actionsMap[btn.dataset.action];
      const target = sel && document.querySelector(sel);
      if (target) target.click();
      menuModal.classList.add('hidden');
    };
  });

  wireSwipe();
  renderMobileBar();
  subscribe(() => {
    ensureActiveExists();
    renderMobileBar();
  });
}

export function onMobileRender() {
  renderMobileBar();
}