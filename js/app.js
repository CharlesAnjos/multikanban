import { state, subscribe, emit, defaultColumns, getKanban } from './store.js';
import { uid, $ } from './utils.js';
import { renderPanels } from './render/panels.js';
import { renderPool, sortear } from './render/pool.js';
import { wireItemModal, closeModal } from './modals/item.js';
import { wireTrelloImport } from './modals/trello.js';
import { wireBackup } from './modals/backup.js';
import { wireSearch, closeSearch } from './modals/search.js';
import { wireQuickAdd, openQuickAdd, closeQuickAdd, isQuickAddOpen } from './modals/quickadd.js';
import { wireHoverTracking, getHoveredKanbanId } from './hover.js';
import { wireTheme } from './theme.js';
import { wireMobile, isMobile, ensureActiveExists } from './mobile.js';
import { wireAuth, checkSession } from './auth.js';
import { scheduleSync } from './sync.js';

const render = () => {
  if (isMobile()) ensureActiveExists();
  renderPanels();
  renderPool();
};
subscribe(render);
subscribe(() => scheduleSync());

function anyModalOpen() {
  return ['modal', 'search-modal', 'quickadd-modal', 'import-modal', 'backup-modal', 'pool-modal']
    .some((id) => !$(id).classList.contains('hidden'));
}

/* ---------- header buttons ---------- */

$('add-kanban').onclick = () => {
  const title = prompt('Título do kanban:', 'Novo kanban');
  if (!title || !title.trim()) return;
  const k = { id: uid(), title: title.trim(), columns: defaultColumns(), collapsed: false };
  state.kanbans.push(k);
  if (!state.layout.panels.length) {
    state.layout.panels.push({ id: uid(), kanbanIds: [], weight: 1 });
  }
  state.layout.panels[0].kanbanIds.push(k.id);
  emit();
};

$('add-panel').onclick = () => {
  state.layout.panels.push({ id: uid(), kanbanIds: [], weight: 1 });
  emit();
};

$('sortear').onclick = sortear;

$('open-pool').onclick = () => $('pool-modal').classList.remove('hidden');
$('pool-close').onclick = () => $('pool-modal').classList.add('hidden');
$('pool-modal').addEventListener('click', (e) => {
  if (e.target === $('pool-modal')) $('pool-modal').classList.add('hidden');
});

/* ---------- wiring dos módulos ---------- */

wireItemModal();
wireTrelloImport();
wireBackup();
wireSearch();
wireQuickAdd();
wireHoverTracking();
wireTheme();
wireMobile();
wireAuth();

/* ---------- atalhos ---------- */

document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;

  const tag = document.activeElement && document.activeElement.tagName;
  const inField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

  // C — colapsar/expandir kanban sob o mouse
  if (!inField && e.key.toLowerCase() === 'c' && !e.shiftKey) {
    if (anyModalOpen()) return;
    const id = getHoveredKanbanId();
    if (!id) return;
    const k = getKanban(id);
    if (!k) return;
    k.collapsed = !k.collapsed;
    emit();
    return;
  }

  // N — novo item rápido
  if (!inField && e.key.toLowerCase() === 'n' && !e.shiftKey) {
    if (anyModalOpen()) return;
    e.preventDefault();
    openQuickAdd();
    return;
  }
});

/* ---------- Esc em cascata ---------- */

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!$('modal').classList.contains('hidden')) closeModal();
  else if (!$('search-modal').classList.contains('hidden')) closeSearch();
  else if (isQuickAddOpen()) closeQuickAdd();
  else if (!$('mobile-kanban-modal').classList.contains('hidden')) $('mobile-kanban-modal').classList.add('hidden');
  else if (!$('mobile-menu-modal').classList.contains('hidden')) $('mobile-menu-modal').classList.add('hidden');
  else if (!$('import-modal').classList.contains('hidden')) $('import-modal').classList.add('hidden');
  else if (!$('backup-modal').classList.contains('hidden')) $('backup-modal').classList.add('hidden');
  else if (!$('pool-modal').classList.contains('hidden')) $('pool-modal').classList.add('hidden');
});

(async () => {
  render();                    // pinta com dados locais
  await checkSession();        // se logado, puxa; se não, mostra modal
})();