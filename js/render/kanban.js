import { state, emit, TYPES } from '../store.js';
import { uid, dndTypes } from '../utils.js';
import { isBlocked } from '../deps.js';
import { openModal } from '../modals/item.js';
import { openColorPicker } from '../colorpicker.js';
import { isMobile, getActiveKanban, getActiveColumn } from '../mobile.js';

function cleanupDrag() {
  document.querySelectorAll('.drop-indicator, .col-drop-indicator, .item-drop-indicator').forEach((x) => x.remove());
  document.querySelectorAll('.force-expanded, .dragging, .drag-over').forEach((x) => {
    x.classList.remove('force-expanded', 'dragging', 'drag-over');
  });
}
export { cleanupDrag };

export function kanbanEl(k) {
  const sec = document.createElement('section');
  sec.className = 'kanban' + (k.collapsed ? ' collapsed' : '');
  sec.dataset.kanbanId = k.id;
  if (isMobile()) {
    const active = getActiveKanban();
    if (active && active.id === k.id) sec.classList.add('is-active');
  }
  if (k.color) {
    sec.classList.add('has-color');
    sec.style.setProperty('--kanban-color', k.color);
  }

  const head = document.createElement('div');
  head.className = 'kanban-head';

  const handle = document.createElement('span');
  handle.className = 'drag-handle';
  handle.textContent = '⋮⋮';
  handle.draggable = true;
  handle.title = 'Arraste para mover este kanban';
  handle.addEventListener('dragstart', (e) => {
    e.dataTransfer.setData('application/x-kanban', k.id);
    e.dataTransfer.effectAllowed = 'move';
    sec.classList.add('dragging');
  });
  handle.addEventListener('dragend', cleanupDrag);
  head.appendChild(handle);

  const colorBtn = document.createElement('button');
  colorBtn.type = 'button';
  colorBtn.className = 'color-btn' + (k.color ? ' has-color' : '');
  colorBtn.title = 'Cor do kanban';
  if (k.color) colorBtn.style.background = k.color;
  colorBtn.onclick = (e) => { e.stopPropagation(); openColorPicker(colorBtn, k); };
  head.appendChild(colorBtn);

  const title = document.createElement('input');
  title.className = 'kanban-title';
  title.value = k.title;
  title.onchange = () => { k.title = title.value.trim() || 'Sem título'; emit(); };
  head.appendChild(title);

  const collapse = document.createElement('button');
  collapse.className = 'ghost tiny collapse-btn';
  collapse.textContent = k.collapsed ? '▸' : '▾';
  collapse.title = k.collapsed ? 'Expandir (C)' : 'Colapsar (C)';
  collapse.onclick = () => { k.collapsed = !k.collapsed; emit(); };
  head.appendChild(collapse);

  const addCol = document.createElement('button');
  addCol.className = 'ghost tiny';
  addCol.textContent = '+ coluna';
  addCol.onclick = () => {
    const name = prompt('Nome da nova coluna:', 'Nova coluna');
    if (!name || !name.trim()) return;
    k.columns.push({ id: uid(), name: name.trim(), type: 'todo' });
    emit();
  };
  head.appendChild(addCol);

  const del = document.createElement('button');
  del.className = 'ghost tiny danger';
  del.textContent = '✕';
  del.title = 'Excluir kanban';
  del.onclick = () => {
    if (!confirm(`Excluir o kanban "${k.title}" e todos os seus itens?`)) return;
    const ids = new Set(state.items.filter((i) => i.kanbanId === k.id).map((i) => i.id));
    state.items = state.items.filter((i) => i.kanbanId !== k.id);
    for (const it of state.items) it.deps = it.deps.filter((d) => !ids.has(d));
    state.kanbans = state.kanbans.filter((x) => x.id !== k.id);
    for (const p of state.layout.panels) p.kanbanIds = p.kanbanIds.filter((id) => id !== k.id);
    emit();
  };
  head.appendChild(del);
  sec.appendChild(head);

  const summary = document.createElement('div');
  summary.className = 'collapsed-summary';
  let any = false;
  for (const c of k.columns) {
    const count = state.items.filter((i) => i.kanbanId === k.id && i.columnId === c.id).length;
    if (!count) continue;
    const badge = document.createElement('span');
    const cls = c.type === 'done' ? ' is-done' : c.type === 'todo' ? ' is-todo' : '';
    badge.className = 'collapsed-badge' + cls;
    badge.textContent = `${c.name} ${count}`;
    summary.appendChild(badge);
    any = true;
  }
  if (!any) {
    const empty = document.createElement('span');
    empty.className = 'collapsed-badge';
    empty.textContent = 'vazio';
    summary.appendChild(empty);
  }
  sec.appendChild(summary);

  const cols = document.createElement('div');
  cols.className = 'cols';
  for (const c of k.columns) cols.appendChild(columnEl(k, c));
  sec.appendChild(cols);

  cols.addEventListener('dragover', (e) => {
    if (!dndTypes(e).includes('application/x-column')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const insertAt = computeColumnInsertAt(cols, e.clientX);
    positionColumnIndicator(cols, insertAt);
  });
  cols.addEventListener('dragleave', (e) => {
    if (e.relatedTarget && cols.contains(e.relatedTarget)) return;
    const ind = cols.querySelector(':scope > .col-drop-indicator');
    if (ind) ind.remove();
  });
  cols.addEventListener('drop', (e) => {
    if (!dndTypes(e).includes('application/x-column')) return;
    e.preventDefault();
    const ind = cols.querySelector(':scope > .col-drop-indicator');
    if (ind) ind.remove();
    const colId = e.dataTransfer.getData('application/x-column');
    if (!colId) return;
    const insertAt = computeColumnInsertAt(cols, e.clientX);
    handleColumnDrop(colId, k, insertAt);
  });

  sec.addEventListener('dragover', (e) => {
    if (!dndTypes(e).includes('application/x-item')) return;
    if (k.collapsed) sec.classList.add('force-expanded');
  });

  return sec;
}

function columnEl(k, c) {
  const col = document.createElement('div');
  col.className = 'col';
  if (isMobile()) {
    const activeK = getActiveKanban();
    const activeC = getActiveColumn(k);
    if (activeK && activeK.id === k.id && activeC && activeC.id === c.id) {
      col.classList.add('is-active');
    }
  }

  const head = document.createElement('div');
  head.className = 'col-head';

  const handle = document.createElement('span');
  handle.className = 'drag-handle col-handle';
  handle.textContent = '⋮⋮';
  handle.draggable = true;
  handle.title = 'Arraste para reordenar esta coluna';
  handle.addEventListener('dragstart', (e) => {
    e.dataTransfer.setData('application/x-column', c.id);
    e.dataTransfer.effectAllowed = 'move';
    col.classList.add('dragging');
  });
  handle.addEventListener('dragend', cleanupDrag);
  head.appendChild(handle);

  const name = document.createElement('input');
  name.className = 'col-name';
  name.value = c.name;
  name.onchange = () => { c.name = name.value.trim() || 'Coluna'; emit(); };
  head.appendChild(name);

  const rm = document.createElement('button');
  rm.className = 'ghost tiny danger';
  rm.textContent = '✕';
  rm.title = 'Excluir coluna';
  rm.onclick = () => {
    if (k.columns.length <= 1) return alert('Cada kanban precisa de ao menos uma coluna.');
    const target = k.columns.find((x) => x.id !== c.id);
    const affected = state.items.filter((i) => i.kanbanId === k.id && i.columnId === c.id);
    if (affected.length && !confirm(`Mover ${affected.length} item(ns) para "${target.name}" e excluir a coluna?`)) return;
    for (const it of affected) it.columnId = target.id;
    k.columns = k.columns.filter((x) => x.id !== c.id);
    emit();
  };
  head.appendChild(rm);
  col.appendChild(head);

  const type = document.createElement('select');
  type.className = 'col-type';
  for (const [val, label] of Object.entries(TYPES)) {
    const o = document.createElement('option');
    o.value = val; o.textContent = label;
    if (c.type === val) o.selected = true;
    type.appendChild(o);
  }
  type.onchange = () => { c.type = type.value; emit(); };
  col.appendChild(type);

  const body = document.createElement('div');
  body.className = 'col-body';
  for (const item of state.items.filter((i) => i.kanbanId === k.id && i.columnId === c.id)) {
    body.appendChild(cardEl(item));
  }
  body.addEventListener('dragover', (e) => {
    if (!dndTypes(e).includes('application/x-item')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    body.classList.add('drag-over');
    const insertAt = computeItemInsertAt(body, e.clientY);
    positionItemIndicator(body, insertAt);
  });
  body.addEventListener('dragleave', (e) => {
    if (e.relatedTarget && body.contains(e.relatedTarget)) return;
    body.classList.remove('drag-over');
    const ind = body.querySelector(':scope > .item-drop-indicator');
    if (ind) ind.remove();
  });
  body.addEventListener('drop', (e) => {
    if (!dndTypes(e).includes('application/x-item')) return;
    e.preventDefault();
    body.classList.remove('drag-over');
    const ind = body.querySelector(':scope > .item-drop-indicator');
    if (ind) ind.remove();
    const id = e.dataTransfer.getData('application/x-item');
    const item = state.items.find((x) => x.id === id);
    if (!item) return;
    const insertAt = computeItemInsertAt(body, e.clientY);
    if (k.collapsed) k.collapsed = false;
    handleItemDrop(item, k, c, insertAt);
  });
  col.appendChild(body);

  const add = document.createElement('button');
  add.className = 'ghost tiny';
  add.textContent = '+ item';
  add.onclick = () => openModal({ kanbanId: k.id, columnId: c.id });
  col.appendChild(add);

  return col;
}

function cardEl(item) {
  const el = document.createElement('div');
  el.className = 'card';
  el.draggable = true;
  el.dataset.itemId = item.id;

  const t = document.createElement('div');
  t.textContent = item.title;
  el.appendChild(t);

  if (item.tags && item.tags.length) {
    const tags = document.createElement('div');
    tags.className = 'tags';
    for (const tg of item.tags) {
      const s = document.createElement('span');
      s.className = 'tag'; s.textContent = tg;
      tags.appendChild(s);
    }
    el.appendChild(tags);
  }

  if (item.deps && item.deps.length) {
    const blocked = isBlocked(item);
    const m = document.createElement('span');
    m.className = 'meta' + (blocked ? ' blocked' : '');
    m.textContent = blocked ? `🔒 ${item.deps.length} dep.` : `✔ ${item.deps.length} dep.`;
    el.appendChild(m);
  }

  el.addEventListener('dragstart', (e) => {
    e.dataTransfer.setData('application/x-item', item.id);
    e.dataTransfer.effectAllowed = 'move';
  });
  el.addEventListener('dragend', cleanupDrag);
  el.addEventListener('click', () => openModal({ item }));
  return el;
}

function computeColumnInsertAt(colsEl, clientX) {
  const colEls = Array.from(colsEl.querySelectorAll(':scope > .col'));
  for (let i = 0; i < colEls.length; i++) {
    const r = colEls[i].getBoundingClientRect();
    if (clientX < r.left + r.width / 2) return i;
  }
  return colEls.length;
}

function positionColumnIndicator(colsEl, insertAt) {
  let ind = colsEl.querySelector(':scope > .col-drop-indicator');
  if (!ind) {
    ind = document.createElement('div');
    ind.className = 'col-drop-indicator';
    colsEl.appendChild(ind);
  }
  const colEls = Array.from(colsEl.querySelectorAll(':scope > .col'));
  const colsRect = colsEl.getBoundingClientRect();
  const scrollLeft = colsEl.scrollLeft || 0;
  let x;
  if (colEls.length === 0) x = 0;
  else if (insertAt === 0) x = colEls[0].getBoundingClientRect().left - colsRect.left + scrollLeft - 1;
  else if (insertAt >= colEls.length) x = colEls[colEls.length - 1].getBoundingClientRect().right - colsRect.left + scrollLeft + 1;
  else {
    const leftR = colEls[insertAt - 1].getBoundingClientRect();
    const rightR = colEls[insertAt].getBoundingClientRect();
    x = (leftR.right + rightR.left) / 2 - colsRect.left + scrollLeft;
  }
  ind.style.left = x + 'px';
}

function handleColumnDrop(colId, kanban, insertAt) {
  const fromIdx = kanban.columns.findIndex((c) => c.id === colId);
  if (fromIdx < 0) return;
  if (fromIdx < insertAt) insertAt--;
  if (fromIdx === insertAt) return;
  const [col] = kanban.columns.splice(fromIdx, 1);
  kanban.columns.splice(insertAt, 0, col);
  emit();
}

function computeItemInsertAt(colBody, clientY) {
  const cards = Array.from(colBody.querySelectorAll(':scope > .card'));
  for (let i = 0; i < cards.length; i++) {
    const r = cards[i].getBoundingClientRect();
    if (clientY < r.top + r.height / 2) return i;
  }
  return cards.length;
}

function positionItemIndicator(colBody, insertAt) {
  let ind = colBody.querySelector(':scope > .item-drop-indicator');
  if (!ind) {
    ind = document.createElement('div');
    ind.className = 'item-drop-indicator';
    colBody.appendChild(ind);
  }
  const cards = Array.from(colBody.querySelectorAll(':scope > .card'));
  const bodyRect = colBody.getBoundingClientRect();
  let y;
  if (cards.length === 0) y = 0;
  else if (insertAt === 0) y = cards[0].getBoundingClientRect().top - bodyRect.top;
  else if (insertAt >= cards.length) y = cards[cards.length - 1].getBoundingClientRect().bottom - bodyRect.top;
  else {
    const topR = cards[insertAt - 1].getBoundingClientRect();
    const botR = cards[insertAt].getBoundingClientRect();
    y = (topR.bottom + botR.top) / 2 - bodyRect.top;
  }
  ind.style.top = y + 'px';
}

function handleItemDrop(item, targetKanban, targetColumn, insertAt) {
  const sameCol = item.kanbanId === targetKanban.id && item.columnId === targetColumn.id;
  if (sameCol) {
    const currentColItems = state.items.filter(
      (i) => i.kanbanId === item.kanbanId && i.columnId === item.columnId
    );
    const fromIdx = currentColItems.indexOf(item);
    if (fromIdx < 0) return;
    if (fromIdx < insertAt) insertAt--;
    if (fromIdx === insertAt) return;
  }
  const idx = state.items.indexOf(item);
  state.items.splice(idx, 1);
  item.kanbanId = targetKanban.id;
  item.columnId = targetColumn.id;
  const targetItems = state.items.filter(
    (i) => i.kanbanId === targetKanban.id && i.columnId === targetColumn.id
  );
  if (insertAt >= targetItems.length) {
    if (targetItems.length) {
      const lastIdx = state.items.indexOf(targetItems[targetItems.length - 1]);
      state.items.splice(lastIdx + 1, 0, item);
    } else {
      state.items.push(item);
    }
  } else {
    const beforeIdx = state.items.indexOf(targetItems[insertAt]);
    state.items.splice(beforeIdx, 0, item);
  }
  emit();
}