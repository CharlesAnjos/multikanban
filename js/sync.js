import { supabase } from './supabase.js';
import { state, save } from './store.js';

const QUEUE_KEY = 'kanbanoes-sync-queue';
const SNAPSHOT_KEY = 'kanbanoes-sync-snapshot';
const DEBOUNCE_MS = 800;

let currentUser = null;
let flushTimer = null;
let flushing = false;

/* ---------- util ---------- */

function stableStringify(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(stableStringify).join(',') + ']';
  const keys = Object.keys(v).sort();
  return '{' + keys.map(k => JSON.stringify(k) + ':' + stableStringify(v[k])).join(',') + '}';
}

const entityHash = (e) => stableStringify(e);

function loadSnapshot() {
  try {
    return JSON.parse(localStorage.getItem(SNAPSHOT_KEY) || 'null')
      || { kanbans: {}, items: {}, panels: {} };
  } catch { return { kanbans: {}, items: {}, panels: {} }; }
}
const saveSnapshot = (s) => localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(s));

function loadQueue() {
  try { return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]'); }
  catch { return []; }
}
const saveQueue = (q) => localStorage.setItem(QUEUE_KEY, JSON.stringify(q));

/* ---------- diff ---------- */

function computeDiff() {
  const snap = loadSnapshot();
  const ops = [];

  const curKb = new Set();
  for (const k of state.kanbans) {
    curKb.add(k.id);
    const h = entityHash(k);
    if (snap.kanbans[k.id] !== h) ops.push({ type: 'upsert_kanban', payload: k, hash: h });
  }
  for (const id in snap.kanbans) {
    if (!curKb.has(id)) ops.push({ type: 'delete_kanban', payload: { id } });
  }

  const curIt = new Set();
  for (const it of state.items) {
    curIt.add(it.id);
    const h = entityHash(it);
    if (snap.items[it.id] !== h) ops.push({ type: 'upsert_item', payload: it, hash: h });
  }
  for (const id in snap.items) {
    if (!curIt.has(id)) ops.push({ type: 'delete_item', payload: { id } });
  }

  const curPn = new Set();
  for (const p of state.layout.panels) {
    curPn.add(p.id);
    const h = entityHash(p);
    if (snap.panels[p.id] !== h) ops.push({ type: 'upsert_panel', payload: p, hash: h });
  }
  for (const id in snap.panels) {
    if (!curPn.has(id)) ops.push({ type: 'delete_panel', payload: { id } });
  }

  return ops;
}

/* ---------- execução ---------- */

async function executeOp(op) {
  if (!currentUser) return false;
  try {
    switch (op.type) {
      case 'upsert_kanban': {
        const { id, title, color, collapsed, columns } = op.payload;
        const { error } = await supabase.from('kanbans').upsert({
          id, user_id: currentUser.id, title, color: color || null,
          collapsed: !!collapsed, columns: columns || []
        });
        return !error;
      }
      case 'delete_kanban':
        return !(await supabase.from('kanbans').delete().eq('id', op.payload.id)).error;

      case 'upsert_item': {
        const p = op.payload;
        const { error } = await supabase.from('items').upsert({
          id: p.id, user_id: currentUser.id,
          kanban_id: p.kanbanId, column_id: p.columnId,
          title: p.title, description: p.description || '',
          tags: p.tags || [], deps: p.deps || [],
          created_at: p.createdAt ? new Date(p.createdAt).toISOString() : new Date().toISOString()
        });
        return !error;
      }
      case 'delete_item':
        return !(await supabase.from('items').delete().eq('id', op.payload.id)).error;

      case 'upsert_panel': {
        const p = op.payload;
        const { error } = await supabase.from('panels').upsert({
          id: p.id, user_id: currentUser.id,
          weight: p.weight || 1, kanban_ids: p.kanbanIds || []
        });
        return !error;
      }
      case 'delete_panel':
        return !(await supabase.from('panels').delete().eq('id', op.payload.id)).error;
    }
  } catch (e) {
    console.error('sync op failed', op.type, e);
  }
  return false;
}

async function flushOnce() {
  if (flushing || !currentUser) return;
  flushing = true;
  try {
    const q = loadQueue();
    if (!q.length) return;
    const snap = loadSnapshot();
    let i = 0;
    for (; i < q.length; i++) {
      const op = q[i];
      const ok = await executeOp(op);
      if (!ok) break;
      if (op.type === 'upsert_kanban') snap.kanbans[op.payload.id] = op.hash;
      else if (op.type === 'delete_kanban') delete snap.kanbans[op.payload.id];
      else if (op.type === 'upsert_item') snap.items[op.payload.id] = op.hash;
      else if (op.type === 'delete_item') delete snap.items[op.payload.id];
      else if (op.type === 'upsert_panel') snap.panels[op.payload.id] = op.hash;
      else if (op.type === 'delete_panel') delete snap.panels[op.payload.id];
    }
    saveSnapshot(snap);
    saveQueue(q.slice(i));
  } finally {
    flushing = false;
  }
}

/* ---------- api pública ---------- */

export function setCurrentUser(user) { currentUser = user; }
export function getCurrentUser() { return currentUser; }

export function scheduleSync() {
  if (!currentUser) return;
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(async () => {
    flushTimer = null;
    const ops = computeDiff();
    if (ops.length) {
      const q = loadQueue();
      q.push(...ops);
      saveQueue(q);
    }
    await flushOnce();
  }, DEBOUNCE_MS);
}

export async function flushAll() {
  const ops = computeDiff();
  if (ops.length) {
    const q = loadQueue();
    q.push(...ops);
    saveQueue(q);
  }
  await flushOnce();
}

export async function pullAll() {
  if (!currentUser) return false;

  const [kb, it, pn] = await Promise.all([
    supabase.from('kanbans').select('*'),
    supabase.from('items').select('*'),
    supabase.from('panels').select('*').order('position')
  ]);
  if (kb.error || it.error || pn.error) {
    console.warn('Pull failed', kb.error, it.error, pn.error);
    return false;
  }

  state.kanbans = kb.data.map(r => ({
    id: r.id, title: r.title, color: r.color,
    collapsed: !!r.collapsed, columns: r.columns || []
  }));

  state.items = it.data.map(r => ({
    id: r.id, kanbanId: r.kanban_id, columnId: r.column_id,
    title: r.title, description: r.description || '',
    tags: r.tags || [], deps: r.deps || [],
    createdAt: r.created_at ? new Date(r.created_at).getTime() : Date.now()
  }));

  const panels = pn.data.map(r => ({
    id: r.id, weight: r.weight || 1, kanbanIds: r.kanban_ids || []
  }));
  if (panels.length) state.layout.panels = panels;
  else if (!state.layout.panels.length) {
    state.layout.panels = [{ id: crypto.randomUUID?.() || Math.random().toString(36).slice(2, 10), weight: 1, kanbanIds: [] }];
  }

  const snap = { kanbans: {}, items: {}, panels: {} };
  for (const k of state.kanbans) snap.kanbans[k.id] = entityHash(k);
  for (const i of state.items) snap.items[i.id] = entityHash(i);
  for (const p of state.layout.panels) snap.panels[p.id] = entityHash(p);
  saveSnapshot(snap);
  saveQueue([]);
  save();
  return true;
}

export async function uploadLocalData() {
  // força diff contra snapshot vazio → tudo vira upsert
  saveSnapshot({ kanbans: {}, items: {}, panels: {} });
  await flushAll();
  return loadQueue().length === 0;
}

// Tenta sincronizar quando volta online
window.addEventListener('online', () => { if (currentUser) flushAll(); });
setInterval(() => { if (currentUser && navigator.onLine) flushAll(); }, 30000);