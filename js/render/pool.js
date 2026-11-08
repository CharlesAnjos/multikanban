import { state, save, getKanban, todoItems } from '../store.js';
import { isBlocked } from '../deps.js';
import { openModal } from '../modals/item.js';

export function renderPool() {
  const list = document.getElementById('pool-list');
  list.innerHTML = '';
  const items = todoItems();

  if (!items.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'Nenhum item em colunas do tipo "A fazer".';
    list.appendChild(li);
    return;
  }

  for (const it of items) {
    const k = getKanban(it.kanbanId);
    const blocked = isBlocked(it);
    const li = document.createElement('li');
    li.className = 'pool-item'
      + (blocked ? ' is-blocked' : '')
      + (it.id === state.lastPicked ? ' picked' : '');

    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.textContent = k ? k.title : '?';
    if (k && k.color) badge.style.borderLeft = `3px solid ${k.color}`;
    li.appendChild(badge);

    const name = document.createElement('span');
    name.textContent = it.title;
    li.appendChild(name);

    if (blocked) {
      const b = document.createElement('span');
      b.className = 'meta blocked';
      b.textContent = 'bloqueado';
      li.appendChild(b);
    }
    li.onclick = () => openModal({ item: it });
    list.appendChild(li);
  }
}

export function sortear() {
  const box = document.getElementById('picked');
  box.innerHTML = '';
  const pool = todoItems().filter((i) => !isBlocked(i));

  if (!pool.length) {
    const p = document.createElement('div');
    p.className = 'empty';
    p.textContent = 'Nada disponível: a lista está vazia ou todos os itens estão bloqueados.';
    box.appendChild(p);
    return;
  }

  let candidates = pool;
  if (pool.length > 1 && state.lastPicked) {
    const filtered = pool.filter((i) => i.id !== state.lastPicked);
    if (filtered.length) candidates = filtered;
  }

  const pick = candidates[Math.floor(Math.random() * candidates.length)];
  state.lastPicked = pick.id;
  save();

  const k = getKanban(pick.kanbanId);
  const div = document.createElement('div');
  div.className = 'picked-box';

  const badge = document.createElement('span');
  badge.className = 'badge';
  badge.textContent = k ? k.title : '?';
  div.appendChild(badge);
  div.appendChild(document.createTextNode(' '));

  const strong = document.createElement('strong');
  strong.textContent = pick.title;
  div.appendChild(strong);

  if (pick.description) {
    const p = document.createElement('p');
    p.textContent = pick.description;
    div.appendChild(p);
  }

  box.appendChild(div);
  renderPool();
  requestAnimationFrame(() => {
    const el = document.querySelector('.pool-item.picked');
    if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
}