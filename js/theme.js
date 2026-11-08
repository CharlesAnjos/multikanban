import { state, save } from './store.js';

const THEMES = ['auto', 'light', 'dark'];
const ICONS  = { auto: '🌗', light: '☀️', dark: '🌙' };
const LABELS = {
  auto:  'Tema: seguir o sistema (clique → claro)',
  light: 'Tema: claro (clique → escuro)',
  dark:  'Tema: escuro (clique → seguir o sistema)'
};

function getTheme() {
  return (state.settings && state.settings.theme) || 'auto';
}

function apply(theme) {
  const resolved = theme === 'auto'
    ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : theme;
  document.documentElement.dataset.theme = resolved;
  const btn = document.getElementById('theme-toggle');
  if (btn) {
    btn.textContent = ICONS[theme];
    btn.title = LABELS[theme];
  }
}

export function cycleTheme() {
  const idx = THEMES.indexOf(getTheme());
  const next = THEMES[(idx + 1) % THEMES.length];
  if (!state.settings) state.settings = {};
  state.settings.theme = next;
  save();
  apply(next);
}

export function wireTheme() {
  apply(getTheme());
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  mq.addEventListener('change', () => {
    if (getTheme() === 'auto') apply('auto');
  });
  document.getElementById('theme-toggle').onclick = cycleTheme;
}