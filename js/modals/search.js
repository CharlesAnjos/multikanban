import { state, emit, getKanban, columnOf } from '../store.js';
import { norm, $ } from '../utils.js';
import { openModal } from './item.js';
import { isBlocked } from '../deps.js';

const MAX_RESULTS = 50;

const s = {
  results: [],
  selected: 0,
  hideDone: true
};

/* ---------- utils ---------- */

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );
}

function escapeRegex(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function highlight(text, query) {
  const tokens = query.trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return escapeHtml(text);
  const pattern = tokens.map(escapeRegex).join('|');
  const parts = String(text).split(new RegExp(`(${pattern})`, 'gi'));
  return parts.map((p, i) =>
    i % 2 === 1 ? `<mark>${escapeHtml(p)}</mark>` : escapeHtml(p)
  ).join('');
}

/* ---------- scoring ---------- */

function searchBlob(item) {
  const k = getKanban(item.kanbanId);
  const col = columnOf(item);
  return norm(
    `${item.title} ${item.description || ''} ${(item.tags || []).join(' ')} ` +
    `${k?.title || ''} ${col?.name || ''}`
  );
}

function score(item, tokens) {
  const blob = searchBlob(item);
  if (!tokens.every((t) => blob.includes(t))) return -1;

  const k = getKanban(item.kanbanId);
  const col = columnOf(item);
  const titleN = norm(item.title);
  const q = tokens.join(' ');

  let sc = 0;
  if (titleN === q) sc += 1000;
  else if (titleN.startsWith(q)) sc += 500;
  else if (titleN.includes(q)) sc += 200;
  else if (tokens.every((t) => titleN.includes(t))) sc += 100;

  if (norm((item.tags || []).join(' ')).includes(q)) sc += 80;
  if (norm(k?.title || '').includes(q)) sc += 30;

  if (col?.type === 'todo') sc += 30;
  else if (col?.type === 'doing') sc += 20;
  else if (col?.type === 'backlog') sc += 10;
  else if (col?.type === 'done') sc -= 60;

  return sc;
}

/* ---------- render ---------- */

function runSearch(rawQuery) {
  const query = rawQuery.trim();
  const tokens = norm(query).split(/\s+/).filter(Boolean);
  const list = $('search-results');
  list.innerHTML = '';

  if (!tokens.length) {
    s.results = [];
    s.selected = 0;
    $('search-count').textContent = '';
    list.innerHTML = '<li class="search-empty">Digite para buscar por título, descrição, tag, kanban ou coluna.</li>';
    return;
  }

  const scored = [];
  let hiddenDone = 0;
  for (const it of state.items) {
    const sc = score(it, tokens);
    if (sc < 0) continue;
    if (s.hideDone && columnOf(it)?.type === 'done') { hiddenDone++; continue; }
    scored.push({ item: it, score: sc });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (b.item.createdAt || 0) - (a.item.createdAt || 0);
  });

  const total = scored.length;
  s.results = scored.slice(0, MAX_RESULTS).map((x) => x.item);
  if (s.selected >= s.results.length) s.selected = Math.max(0, s.results.length - 1);

  renderResults(query, hiddenDone, total);
}

function renderResults(query, hiddenDone, total) {
  const list = $('search-results');
  list.innerHTML = '';

  if (!s.results.length) {
    const li = document.createElement('li');
    li.className = 'search-empty';
    li.textContent = hiddenDone
      ? `Nenhum resultado ativo. ${hiddenDone} item(ns) concluído(s) batem com a busca.`
      : `Nenhum resultado para "${query}".`;
    list.appendChild(li);
    $('search-count').textContent = '';
    return;
  }

  $('search-count').textContent =
    `${total} resultado${total > 1 ? 's' : ''}` +
    (hiddenDone ? ` (+${hiddenDone} concluído${hiddenDone > 1 ? 's' : ''})` : '');

  s.results.forEach((it, i) => list.appendChild(resultEl(it, i, query)));

  const sel = list.querySelector('.search-result.is-selected');
  if (sel) sel.scrollIntoView({ block: 'nearest' });
}

function resultEl(item, idx, query) {
  const k = getKanban(item.kanbanId);
  const col = columnOf(item);
  const blocked = isBlocked(item);

  const li = document.createElement('li');
  li.className = 'search-result' + (idx === s.selected ? ' is-selected' : '');
  li.dataset.idx = idx;

  const main = document.createElement('div');
  main.className = 'search-result-main';

  const title = document.createElement('div');
  title.className = 'search-result-title';
  title.innerHTML = highlight(item.title, query);
  main.appendChild(title);

  const meta = document.createElement('div');
  meta.className = 'search-result-meta';

  const kb = document.createElement('span');
  kb.className = 'badge';
  kb.textContent = k ? k.title : '?';
  if (k && k.color) kb.style.borderLeft = `3px solid ${k.color}`;
  meta.appendChild(kb);

  const cb = document.createElement('span');
  cb.className = 'badge';
  cb.textContent = col ? col.name : '?';
  if (col?.type === 'done') cb.style.opacity = '0.6';
  meta.appendChild(cb);

  for (const tg of (item.tags || [])) {
    const t = document.createElement('span');
    t.className = 'tag';
    t.textContent = tg;
    meta.appendChild(t);
  }

  if (blocked) {
    const b = document.createElement('span');
    b.className = 'meta blocked';
    b.textContent = '🔒 bloqueado';
    meta.appendChild(b);
  }

  main.appendChild(meta);
  li.appendChild(main);

  const jump = document.createElement('button');
  jump.className = 'search-result-jump';
  jump.textContent = '↗';
  jump.title = 'Pular para o card no kanban (Shift+Enter)';
  jump.onclick = (e) => { e.stopPropagation(); jumpTo(item); };
  li.appendChild(jump);

  li.addEventListener('click', () => openModal({ item }));
  li.addEventListener('mouseenter', () => {
    s.selected = idx;
    document.querySelectorAll('.search-result.is-selected')
      .forEach((x) => x.classList.remove('is-selected'));
    li.classList.add('is-selected');
  });

  return li;
}

function navigate(delta) {
  if (!s.results.length) return;
  const next = Math.max(0, Math.min(s.results.length - 1, s.selected + delta));
  if (next === s.selected) return;
  s.selected = next;

  const list = $('search-results');
  const prev = list.querySelector('.is-selected');
  if (prev) prev.classList.remove('is-selected');
  const el = list.querySelector(`[data-idx="${next}"]`);
  if (el) {
    el.classList.add('is-selected');
    el.scrollIntoView({ block: 'nearest' });
  }
}

function activateSelected() {
  const it = s.results[s.selected];
  if (it) openModal({ item: it });
}

/* ---------- jump para o card ---------- */

function jumpTo(item) {
  const k = getKanban(item.kanbanId);
  if (!k) return;

  closeSearch();
  if (k.collapsed) {
    k.collapsed = false;
    emit();
  }

  requestAnimationFrame(() => {
    const card = document.querySelector(`.card[data-item-id="${item.id}"]`);
    if (!card) return;
    card.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
    card.classList.add('flash');
    setTimeout(() => card.classList.remove('flash'), 1400);
  });
}

/* ---------- open / close / chips ---------- */

function updateChipUI() {
  const chip = $('search-chip-hide-done');
  if (!chip) return;
  chip.classList.toggle('is-on', s.hideDone);
  chip.textContent = s.hideDone ? 'Ocultar concluídos' : 'Mostrar concluídos';
}

export function openSearch() {
  $('search-modal').classList.remove('hidden');
  const input = $('search-input');
  input.value = '';
  input.focus();
  s.results = [];
  s.selected = 0;
  updateChipUI();
  runSearch('');
}

export function closeSearch() {
  $('search-modal').classList.add('hidden');
  s.results = [];
  s.selected = 0;
}

/* ---------- wiring ---------- */

export function wireSearch() {
  $('search-open').onclick = openSearch;

  // atalho global
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if ($('search-modal').classList.contains('hidden')) openSearch();
      else $('search-input').focus();
    }
  });

  const input = $('search-input');
  input.addEventListener('input', () => {
    s.selected = 0;
    runSearch(input.value);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); navigate(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); navigate(-1); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) {
        const it = s.results[s.selected];
        if (it) jumpTo(it);
      } else {
        activateSelected();
      }
    }
  });

  $('search-chip-hide-done').onclick = () => {
    s.hideDone = !s.hideDone;
    updateChipUI();
    runSearch($('search-input').value);
  };

  $('search-modal').addEventListener('click', (e) => {
    if (e.target === $('search-modal')) closeSearch();
  });

  // quando o modal de item fecha, se a busca ainda está por baixo,
  // devolve o foco e roda a busca de novo (pega edições feitas).
  const itemModal = $('modal');
  new MutationObserver(() => {
    if (!itemModal.classList.contains('hidden')) return;
    if ($('search-modal').classList.contains('hidden')) return;
    $('search-input').focus();
    const q = $('search-input').value.trim();
    if (q) runSearch(q);
  }).observe(itemModal, { attributes: true, attributeFilter: ['class'] });
}