import { state, emit, getKanban, TYPES } from '../store.js';
import { uid, $ } from '../utils.js';
import { openModal } from './item.js';
import { getHoveredKanbanId } from '../hover.js';

const sessionAdded = [];
let pendingTarget = { kanbanId: null, columnId: null };

/* ---------- picker ---------- */

function pickPreferredColumn(k) {
  return (
    k.columns.find((c) => c.type === 'todo') ||
    k.columns.find((c) => c.type !== 'done') ||
    k.columns[0]
  );
}

function resolveInitialTarget() {
  const hoveredId = getHoveredKanbanId();
  if (hoveredId && getKanban(hoveredId)) {
    const k = getKanban(hoveredId);
    return { kanbanId: k.id, columnId: pickPreferredColumn(k).id };
  }

  const persisted = state.quickAdd || {};
  if (persisted.kanbanId && getKanban(persisted.kanbanId)) {
    const k = getKanban(persisted.kanbanId);
    const col = k.columns.find((c) => c.id === persisted.columnId);
    return {
      kanbanId: k.id,
      columnId: (col || pickPreferredColumn(k)).id
    };
  }

  if (state.kanbans.length) {
    const k = state.kanbans[0];
    return { kanbanId: k.id, columnId: pickPreferredColumn(k).id };
  }

  return null;
}

function renderKanbanSelect() {
  const sel = $('quickadd-kanban');
  sel.innerHTML = '';
  for (const k of state.kanbans) {
    const o = document.createElement('option');
    o.value = k.id;
    o.textContent = k.title;
    if (k.id === pendingTarget.kanbanId) o.selected = true;
    sel.appendChild(o);
  }
  sel.onchange = () => {
    pendingTarget.kanbanId = sel.value;
    const k = getKanban(pendingTarget.kanbanId);
    pendingTarget.columnId = pickPreferredColumn(k).id;
    renderColumnSelect();
  };
}

function renderColumnSelect() {
  const sel = $('quickadd-column');
  sel.innerHTML = '';
  const k = getKanban(pendingTarget.kanbanId);
  if (!k) return;
  for (const c of k.columns) {
    const o = document.createElement('option');
    o.value = c.id;
    o.textContent = `${c.name} · ${TYPES[c.type] || c.type}`;
    if (c.id === pendingTarget.columnId) o.selected = true;
    sel.appendChild(o);
  }
  sel.onchange = () => { pendingTarget.columnId = sel.value; };
}

/* ---------- session list ---------- */

function renderSessionList() {
  const wrap = $('quickadd-session');
  const list = $('quickadd-session-list');
  list.innerHTML = '';
  if (!sessionAdded.length) {
    wrap.classList.add('hidden');
    return;
  }
  wrap.classList.remove('hidden');
  for (const { item, kanbanTitle, columnName } of sessionAdded) {
    const li = document.createElement('li');
    li.className = 'quickadd-session-item';

    const t = document.createElement('span');
    t.className = 'quickadd-session-title';
    t.textContent = item.title;
    li.appendChild(t);

    const meta = document.createElement('span');
    meta.className = 'quickadd-session-meta';
    meta.textContent = `${kanbanTitle} › ${columnName}`;
    li.appendChild(meta);

    li.onclick = () => openModal({ item });
    list.appendChild(li);
  }
}

/* ---------- create ---------- */

function create(closeAfter) {
  const input = $('quickadd-input');
  const title = input.value.trim();
  if (!title) { input.focus(); return; }

  const k = getKanban(pendingTarget.kanbanId);
  const col = k && k.columns.find((c) => c.id === pendingTarget.columnId);
  if (!k || !col) return;

  const item = {
    id: uid(),
    kanbanId: k.id,
    columnId: col.id,
    title,
    description: '',
    tags: [],
    deps: [],
    createdAt: Date.now()
  };
  state.items.push(item);
  state.quickAdd = { kanbanId: k.id, columnId: col.id };
  emit();

  sessionAdded.unshift({ item, kanbanTitle: k.title, columnName: col.name });
  if (sessionAdded.length > 6) sessionAdded.length = 6;
  renderSessionList();

  if (closeAfter) { closeQuickAdd(); return; }

  input.value = '';
  input.focus();

  // flash se o card recém-criado já está no viewport
  requestAnimationFrame(() => {
    const card = document.querySelector(`.card[data-item-id="${item.id}"]`);
    if (!card) return;
    const r = card.getBoundingClientRect();
    const visible =
      r.top >= 0 && r.bottom <= window.innerHeight &&
      r.left >= 0 && r.right <= window.innerWidth;
    if (visible) {
      card.classList.add('flash');
      setTimeout(() => card.classList.remove('flash'), 1400);
    }
  });
}

/* ---------- open / close / wiring ---------- */

export function openQuickAdd() {
  if (!state.kanbans.length) {
    alert('Crie um kanban primeiro.');
    return;
  }

  const target = resolveInitialTarget();
  if (!target) return;

  pendingTarget = target;
  sessionAdded.length = 0;

  renderKanbanSelect();
  renderColumnSelect();
  renderSessionList();

  const input = $('quickadd-input');
  input.value = '';
  $('quickadd-modal').classList.remove('hidden');
  input.focus();
}

export function closeQuickAdd() {
  $('quickadd-modal').classList.add('hidden');
  pendingTarget = { kanbanId: null, columnId: null };
  sessionAdded.length = 0;
}

export function isQuickAddOpen() {
  return !$('quickadd-modal').classList.contains('hidden');
}

export function wireQuickAdd() {
  $('quickadd-open').onclick = openQuickAdd;

  const input = $('quickadd-input');
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      create(!!(e.ctrlKey || e.metaKey));
    }
  });

  $('quickadd-create').onclick = () => create(false);
  $('quickadd-create-close').onclick = () => create(true);
  $('quickadd-close').onclick = closeQuickAdd;

  $('quickadd-modal').addEventListener('click', (e) => {
    if (e.target === $('quickadd-modal')) closeQuickAdd();
  });

  // devolve o foco ao campo quando o modal de item (aberto via lista
  // "Adicionados nesta sessão") fecha, sem fechar o quickadd.
  const itemModal = $('modal');
  new MutationObserver(() => {
    if (!itemModal.classList.contains('hidden')) return;
    if (!isQuickAddOpen()) return;
    $('quickadd-input').focus();
  }).observe(itemModal, { attributes: true, attributeFilter: ['class'] });
}