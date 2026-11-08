import { emit } from './store.js';
import { $ } from './utils.js';

export const KANBAN_COLORS = [
  { name: 'Sem cor',  value: null },
  { name: 'Vermelho', value: '#ef4444' },
  { name: 'Laranja',  value: '#f97316' },
  { name: 'Amarelo',  value: '#eab308' },
  { name: 'Verde',    value: '#22c55e' },
  { name: 'Turquesa', value: '#14b8a6' },
  { name: 'Azul',     value: '#3b82f6' },
  { name: 'Roxo',     value: '#a855f7' },
  { name: 'Rosa',     value: '#ec4899' }
];

let currentBtn = null;

function close() {
  $('color-picker').classList.add('hidden');
  currentBtn = null;
  document.removeEventListener('mousedown', onDocDown, true);
}

function onDocDown(e) {
  if (e.target.closest && e.target.closest('#color-picker')) return;
  if (e.target.closest && e.target.closest('.color-btn')) return;
  close();
}

export function openColorPicker(btn, kanban) {
  if (currentBtn === btn && !$('color-picker').classList.contains('hidden')) {
    close();
    return;
  }
  close();
  currentBtn = btn;

  const pop = $('color-picker');
  pop.innerHTML = '';
  for (const c of KANBAN_COLORS) {
    const sw = document.createElement('button');
    sw.className = 'color-swatch';
    sw.title = c.name;
    if (c.value) sw.style.background = c.value;
    else sw.classList.add('is-clear');
    if ((kanban.color || null) === c.value) sw.classList.add('is-active');
    sw.onclick = (e) => {
      e.stopPropagation();
      kanban.color = c.value;
      close();
      emit();
    };
    pop.appendChild(sw);
  }
  pop.classList.remove('hidden');

  const r = btn.getBoundingClientRect();
  pop.style.top = (r.bottom + 6) + 'px';
  pop.style.left = r.left + 'px';

  requestAnimationFrame(() => {
    const pr = pop.getBoundingClientRect();
    if (pr.right > window.innerWidth - 8) {
      pop.style.left = Math.max(8, window.innerWidth - pr.width - 8) + 'px';
    }
    if (pr.bottom > window.innerHeight - 8) {
      pop.style.top = Math.max(8, r.top - pr.height - 6) + 'px';
    }
  });

  document.addEventListener('mousedown', onDocDown, true);
}