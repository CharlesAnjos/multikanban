import { state, getKanban, emit, defaultColumns } from '../store.js';
import { uid, dndTypes } from '../utils.js';
import { kanbanEl } from './kanban.js';
import { isMobile, getActiveKanban } from '../mobile.js';

export function renderPanels() {
  const wrap = document.getElementById("panels");
  wrap.innerHTML = '';
  for (const p of state.layout.panels) wrap.appendChild(renderPanel(p));
}

function renderPanel(panel) {
  const el = document.createElement("div");
  el.className = "panel";
  el.dataset.panelId = panel.id;
  el.style.flex = `${panel.weight || 1} 1 0`;

  if (isMobile()) {
    const active = getActiveKanban();
    if (active && panel.kanbanIds.includes(active.id)) {
      el.classList.add('is-active');
    }
  }

  // controles (hover)
  const controls = document.createElement("div");
  controls.className = "panel-controls";

  const minus = document.createElement("button");
  minus.className = "ghost tiny"; minus.textContent = "−"; minus.title = "Estreitar painel";
  minus.onclick = () => { panel.weight = Math.max(1, (panel.weight || 1) - 1); emit(); };
  controls.appendChild(minus);

  const plus = document.createElement("button");
  plus.className = "ghost tiny"; plus.textContent = "+"; plus.title = "Alargar painel";
  plus.onclick = () => { panel.weight = Math.min(4, (panel.weight || 1) + 1); emit(); };
  controls.appendChild(plus);

  if (state.layout.panels.length > 1) {
    const del = document.createElement("button");
    del.className = "ghost tiny danger"; del.textContent = "✕";
    del.title = "Excluir painel (kanbans vão para o primeiro)";
    del.onclick = () => {
      if (!confirm("Excluir este painel? Os kanbans serão movidos para o primeiro painel.")) return;
      const target = state.layout.panels.find((p) => p.id !== panel.id);
      if (target) {
        for (const kid of panel.kanbanIds) {
          if (!target.kanbanIds.includes(kid)) target.kanbanIds.push(kid);
        }
      }
      state.layout.panels = state.layout.panels.filter((p) => p.id !== panel.id);
      emit();
    };
    controls.appendChild(del);
  }
  el.appendChild(controls);

  for (const kid of panel.kanbanIds) {
    const k = getKanban(kid);
    if (k) el.appendChild(kanbanEl(k));
  }

  const add = document.createElement("button");
  add.className = "ghost tiny panel-add";
  add.textContent = "+ kanban aqui";
  add.onclick = () => {
    const title = prompt("Título do kanban:", "Novo kanban");
    if (!title || !title.trim()) return;
    const k = { id: uid(), title: title.trim(), columns: defaultColumns(), collapsed: false };
    state.kanbans.push(k);
    panel.kanbanIds.push(k.id);
    emit();
  };
  el.appendChild(add);

  el.addEventListener("dragover", (e) => {
    if (!dndTypes(e).includes("application/x-kanban")) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    el.classList.add("drag-over");
    const insertAt = computeInsertAt(el, e.clientY);
    positionDropIndicator(el, insertAt);
  });
  el.addEventListener("dragleave", (e) => {
    if (e.relatedTarget && el.contains(e.relatedTarget)) return;
    el.classList.remove("drag-over");
    clearDropIndicator(el);
  });
  el.addEventListener("drop", (e) => {
    if (!dndTypes(e).includes("application/x-kanban")) return;
    e.preventDefault();
    el.classList.remove("drag-over");
    clearDropIndicator(el);
    const kbId = e.dataTransfer.getData("application/x-kanban");
    if (!kbId) return;
    const rawInsertAt = computeInsertAt(el, e.clientY);
    handleKanbanDrop(kbId, panel, rawInsertAt);
  });

  return el;
}

function computeInsertAt(panelEl, clientY) {
  const kanbans = Array.from(panelEl.querySelectorAll(":scope > .kanban"));
  for (let i = 0; i < kanbans.length; i++) {
    const r = kanbans[i].getBoundingClientRect();
    if (clientY < r.top + r.height / 2) return i;
  }
  return kanbans.length;
}

function positionDropIndicator(panelEl, insertAt) {
  let ind = panelEl.querySelector(":scope > .drop-indicator");
  if (!ind) {
    ind = document.createElement("div");
    ind.className = "drop-indicator";
    panelEl.appendChild(ind);
  }
  const kanbans = Array.from(panelEl.querySelectorAll(":scope > .kanban"));
  const panelRect = panelEl.getBoundingClientRect();
  let y;
  if (insertAt < kanbans.length) {
    y = kanbans[insertAt].getBoundingClientRect().top - panelRect.top - 5;
  } else if (kanbans.length) {
    y = kanbans[kanbans.length - 1].getBoundingClientRect().bottom - panelRect.top + 5;
  } else {
    y = 12;
  }
  ind.style.top = y + "px";
}

function clearDropIndicator(panelEl) {
  const ind = panelEl.querySelector(":scope > .drop-indicator");
  if (ind) ind.remove();
}

function handleKanbanDrop(kbId, targetPanel, rawInsertAt) {
  let fromPanel = null, fromIndex = -1;
  for (const p of state.layout.panels) {
    const idx = p.kanbanIds.indexOf(kbId);
    if (idx >= 0) { fromPanel = p; fromIndex = idx; break; }
  }
  if (!fromPanel) return;

  const samePanel = fromPanel.id === targetPanel.id;
  fromPanel.kanbanIds.splice(fromIndex, 1);
  let insertAt = rawInsertAt;
  if (samePanel && fromIndex < insertAt) insertAt--;
  targetPanel.kanbanIds.splice(insertAt, 0, kbId);
  emit();
}