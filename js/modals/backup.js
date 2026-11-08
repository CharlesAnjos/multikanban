import { state, replaceState, emit } from '../store.js';
import { uid, $ } from '../utils.js';

const SCHEMA_VERSION = 1;
const APP_ID = 'kanbanoes';

/* ---------- util ---------- */

function timestamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );
}

function downloadJSON(payload, filename) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportPayload() {
  return {
    app: APP_ID,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    stats: {
      kanbans: state.kanbans.length,
      items: state.items.length,
      panels: state.layout.panels.length
    },
    kanbans: state.kanbans,
    items: state.items,
    layout: state.layout,
    lastPicked: state.lastPicked
  };
}

/* ---------- validação ---------- */

function validate(data) {
  if (!data || typeof data !== 'object') throw new Error('JSON não é um objeto.');
  if (!Array.isArray(data.kanbans)) throw new Error('Falta o campo "kanbans".');
  if (!Array.isArray(data.items)) throw new Error('Falta o campo "items".');
  if (!data.layout || !Array.isArray(data.layout.panels))
    throw new Error('Falta o campo "layout.panels".');

  const kanbanIds = new Set();
  const columnIds = new Set();
  for (const k of data.kanbans) {
    if (!k.id || !Array.isArray(k.columns))
      throw new Error(`Kanban inválido: "${k.title || k.id || '?'}"`);
    kanbanIds.add(k.id);
    for (const c of k.columns) {
      if (!c.id) throw new Error(`Coluna sem id no kanban "${k.title}".`);
      columnIds.add(c.id);
    }
  }

  const itemIds = new Set();
  for (const it of data.items) {
    if (!it.id) throw new Error('Item sem id.');
    itemIds.add(it.id);
  }
  for (const it of data.items) {
    if (!kanbanIds.has(it.kanbanId))
      throw new Error(`Item "${it.title}" aponta para kanban inexistente.`);
    if (!columnIds.has(it.columnId))
      throw new Error(`Item "${it.title}" aponta para coluna inexistente.`);
    for (const d of (it.deps || [])) {
      if (!itemIds.has(d))
        throw new Error(`Item "${it.title}" depende de item inexistente.`);
    }
  }

  for (const p of data.layout.panels) {
    for (const kid of (p.kanbanIds || [])) {
      if (!kanbanIds.has(kid))
        throw new Error('Painel referencia kanban inexistente.');
    }
  }

  return data;
}

/* ---------- substituir ---------- */

function doReplace(data) {
  // rede de segurança: baixa o estado atual antes de destruir
  downloadJSON(exportPayload(), `kanbanoes-auto-pre-replace-${timestamp()}.json`);

  replaceState({
    kanbans: data.kanbans,
    items: data.items,
    layout: data.layout,
    lastPicked: data.lastPicked || null
  });
  emit();
}

/* ---------- mesclar ---------- */

function doMerge(data) {
  // mapas de ID: backup -> novo
  const kanbanIdMap = {};
  const columnIdMap = {};
  const itemIdMap = {};

  for (const k of data.kanbans) {
    kanbanIdMap[k.id] = uid();
    for (const c of k.columns) columnIdMap[c.id] = uid();
  }
  for (const it of data.items) itemIdMap[it.id] = uid();

  const newKanbans = data.kanbans.map((k) => ({
    id: kanbanIdMap[k.id],
    title: (k.title || 'Sem título') + ' (importado)',
    collapsed: !!k.collapsed,
    columns: k.columns.map((c) => ({
      id: columnIdMap[c.id],
      name: c.name || 'Coluna',
      type: c.type || 'todo'
    }))
  }));

  const newItems = data.items.map((it) => ({
    id: itemIdMap[it.id],
    kanbanId: kanbanIdMap[it.kanbanId],
    columnId: columnIdMap[it.columnId],
    title: it.title || '(sem título)',
    description: it.description || '',
    tags: Array.isArray(it.tags) ? it.tags.slice() : [],
    deps: (it.deps || []).map((d) => itemIdMap[d]).filter(Boolean),
    createdAt: it.createdAt || Date.now()
  }));

  const newPanels = data.layout.panels.map((p) => ({
    id: uid(),
    kanbanIds: (p.kanbanIds || []).map((kid) => kanbanIdMap[kid]).filter(Boolean),
    weight: typeof p.weight === 'number' ? p.weight : 1
  }));

  state.kanbans.push(...newKanbans);
  state.items.push(...newItems);

  // heurística: se backup tinha 1 painel, empilha no painel 1 atual;
  // caso contrário, recria os painéis do backup como novos.
  if (newPanels.length === 1 && state.layout.panels.length >= 1) {
    state.layout.panels[0].kanbanIds.push(...newPanels[0].kanbanIds);
  } else {
    state.layout.panels.push(...newPanels);
  }

  emit();
}

/* ---------- UI ---------- */

let pendingData = null;

function setStatus(msg, isError) {
  const el = $('backup-status');
  if (!el) return;
  el.textContent = msg || '';
  el.className = 'backup-status' + (isError ? ' is-error' : '');
}

function resetPreview() {
  pendingData = null;
  $('backup-preview').classList.add('hidden');
  setStatus('');
}

function openBackup() {
  $('backup-modal').classList.remove('hidden');
  $('backup-json').value = '';
  $('backup-file').value = '';
  resetPreview();

  const p = exportPayload();
  $('backup-stats').innerHTML =
    `<strong>${p.stats.kanbans}</strong> kanban(s) · ` +
    `<strong>${p.stats.items}</strong> item(ns) · ` +
    `<strong>${p.stats.panels}</strong> painel(is)`;
}

function closeBackup() {
  $('backup-modal').classList.add('hidden');
  pendingData = null;
}

function doExport() {
  const payload = exportPayload();
  const fn = `kanbanoes-backup-${timestamp()}-${payload.stats.kanbans}k-${payload.stats.items}i.json`;
  downloadJSON(payload, fn);
  setStatus(`Backup baixado: ${fn}`);
}

function parseAndPreview() {
  resetPreview();
  const raw = $('backup-json').value.trim();
  if (!raw) return setStatus('Cole o JSON ou escolha um arquivo.', true);

  let data;
  try { data = JSON.parse(raw); }
  catch (e) { return setStatus('JSON inválido: ' + e.message, true); }

  try { validate(data); }
  catch (e) { return setStatus('Backup inválido: ' + e.message, true); }

  pendingData = data;

  const titles = data.kanbans.slice(0, 6).map((k) => escapeHtml(k.title || '?')).join(', ');
  const more = data.kanbans.length > 6 ? ` e mais ${data.kanbans.length - 6}` : '';
  const when = data.exportedAt
    ? `<div class="hint">Exportado em ${new Date(data.exportedAt).toLocaleString('pt-BR')}</div>`
    : '';

  $('backup-summary').innerHTML = `
    <div><strong>${data.kanbans.length}</strong> kanban(s) ·
         <strong>${data.items.length}</strong> item(ns) ·
         <strong>${data.layout.panels.length}</strong> painel(is)</div>
    <div class="hint" style="margin-top:6px">Kanbans: ${titles}${more}</div>
    ${when}
  `;
  $('backup-preview').classList.remove('hidden');
  setStatus('');
}

function confirmReplace() {
  if (!pendingData) return;
  const word = prompt(
    'Isso vai SUBSTITUIR todos os dados atuais.\n\n' +
    'Um backup do estado atual será baixado automaticamente antes.\n\n' +
    'Digite SUBSTITUIR para confirmar:'
  );
  if (word !== 'SUBSTITUIR') return setStatus('Substituição cancelada.', false);

  const snapshot = pendingData;
  doReplace(snapshot);
  closeBackup();
  alert('Backup aplicado. O estado anterior foi baixado como arquivo .json.');
}

function confirmMerge() {
  if (!pendingData) return;
  const snapshot = pendingData;
  doMerge(snapshot);
  closeBackup();
  alert(`Backup mesclado. ${snapshot.kanbans.length} kanban(s) importado(s).`);
}

export function wireBackup() {
  $('backup-open').onclick = openBackup;
  $('backup-close').onclick = closeBackup;
  $('backup-modal').addEventListener('click', (e) => {
    if (e.target === $('backup-modal')) closeBackup();
  });

  $('backup-export').onclick = doExport;
  $('backup-parse').onclick = parseAndPreview;
  $('backup-merge').onclick = confirmMerge;
  $('backup-replace').onclick = confirmReplace;

  $('backup-file').onchange = (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      $('backup-json').value = r.result;
      parseAndPreview();
    };
    r.readAsText(f);
  };

  // atalho: Ctrl/Cmd+Shift+E abre o modal; se já aberto, exporta direto
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'e') {
      e.preventDefault();
      if ($('backup-modal').classList.contains('hidden')) openBackup();
      else doExport();
    }
  });
}