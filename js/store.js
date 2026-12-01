import { uid } from './utils.js';

export const KEY = "kanbanoes.v1";
export const TYPES = { backlog: "Backlog", todo: "A fazer", doing: "Fazendo", done: "Feito" };

export function defaultColumns() {
  return [
    { id: uid(), name: "Backlog",  type: "backlog" },
    { id: uid(), name: "A fazer",  type: "todo" },
    { id: uid(), name: "Fazendo",  type: "doing" },
    { id: uid(), name: "Feito",    type: "done" }
  ];
}

function migrate(s) {
  if (!s.layout || !Array.isArray(s.layout.panels) || !s.layout.panels.length) {
    s.layout = { panels: [{ id: uid(), kanbanIds: s.kanbans.map((k) => k.id), weight: 1 }] };
  } else {
    for (const p of s.layout.panels) {
      if (!Array.isArray(p.kanbanIds)) p.kanbanIds = [];
      if (typeof p.weight !== "number") p.weight = 1;
    }
  }
  if (!s.mobile || typeof s.mobile !== "object") s.mobile = {};
  if (!s.settings || typeof s.settings !== "object") s.settings = {};
  if (!s.settings.theme) s.settings.theme = "auto";
  const validTypes = Object.keys(TYPES);
  for (const k of s.kanbans) {
    if (typeof k.collapsed !== "boolean") k.collapsed = false;
    if (typeof k.color === "undefined") k.color = null;
    for (const c of k.columns) {
      if (!validTypes.includes(c.type)) c.type = "todo";
    }
  }
  return s;
}

function loadState() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (Array.isArray(s.kanbans) && Array.isArray(s.items)) {
        if (typeof s.lastPicked === "undefined") s.lastPicked = null;
        return migrate(s);
      }
    }
  } catch (e) {}
  return migrate({
    kanbans: [
      { id: uid(), title: "Trabalho", columns: defaultColumns(), collapsed: false },
      { id: uid(), title: "Pessoal",  columns: defaultColumns(), collapsed: false }
    ],
    items: [],
    lastPicked: null
  });
}

export const state = loadState();

export const save = () => localStorage.setItem(KEY, JSON.stringify(state));

const listeners = [];
export const subscribe = (fn) => listeners.push(fn);
export const emit = () => { save(); listeners.forEach((fn) => fn()); };

/* ---------- seletores ---------- */

export const getKanban = (id) => state.kanbans.find((k) => k.id === id);
export const getItem   = (id) => state.items.find((i) => i.id === id);
export const getColumn = (k, colId) => k && k.columns.find((c) => c.id === colId);
export const columnOf  = (item) => getColumn(getKanban(item.kanbanId), item.columnId);

export const todoItems = () => state.items.filter((it) => {
  const col = columnOf(it);
  return col && col.type === "todo";
});

export function replaceState(newState) {
  // limpa e repopula preservando a referência exportada
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, migrate(newState));
  save();
}

export function saveOnly() {
  localStorage.setItem(KEY, JSON.stringify(state));
}