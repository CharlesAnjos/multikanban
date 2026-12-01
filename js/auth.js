import { supabase } from './supabase.js';
import { setCurrentUser, getCurrentUser, pullAll, uploadLocalData, scheduleSync } from './sync.js';
import { state, save, emit } from './store.js';
import { $ } from './utils.js';

let mode = 'login';

function showError(msg) {
  const el = $('auth-error');
  el.textContent = msg;
  el.classList.remove('hidden');
}
function showInfo(msg) {
  const el = $('auth-info');
  el.textContent = msg;
  el.classList.remove('hidden');
}
function hideMessages() {
  $('auth-error').classList.add('hidden');
  $('auth-info').classList.add('hidden');
}

function setMode(m) {
  mode = m;
  document.querySelectorAll('.auth-tab').forEach(t =>
    t.classList.toggle('is-active', t.dataset.tab === m));
  $('auth-submit').textContent = m === 'login' ? 'Entrar' : 'Criar conta';
  $('auth-password').autocomplete = m === 'login' ? 'current-password' : 'new-password';
  hideMessages();
}

async function finishLogin() {
  await pullAll();
  scheduleSync();
  $('auth-modal').classList.add('hidden');
  updateUserUI();
  emit();
}

function updateUserUI() {
  const user = getCurrentUser();
  const indicator = $('user-indicator');
  const loginBtn = $('login-btn');
  if (user) {
    $('user-email').textContent = user.email || '';
    indicator.classList.remove('hidden');
    loginBtn.classList.add('hidden');
  } else {
    indicator.classList.add('hidden');
    loginBtn.classList.remove('hidden');
  }
}

async function handleSubmit(e) {
  e.preventDefault();
  hideMessages();
  const email = $('auth-email').value.trim();
  const password = $('auth-password').value;
  if (!email || !password) return showError('Preencha e-mail e senha.');
  if (mode === 'signup' && password.length < 6) return showError('Senha deve ter pelo menos 6 caracteres.');

  $('auth-submit').disabled = true;
  try {
    if (mode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
    } else {
      const { data, error } = await supabase.auth.signUp({ email, password });
      if (error) throw error;
      if (!data.session) {
        showInfo('Conta criada. Confirme o e-mail para entrar.');
        return;
      }
    }

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Sessão inválida.');
    setCurrentUser(user);

    const hasLocal = state.kanbans.length > 0 || state.items.length > 0;
    if (hasLocal) {
      $('auth-form').classList.add('hidden');
      $('auth-migration').classList.remove('hidden');
      return; // usuário decide
    }
    await finishLogin();
  } catch (err) {
    showError(err.message || 'Falha na autenticação.');
  } finally {
    $('auth-submit').disabled = false;
  }
}

export async function signOut() {
  await supabase.auth.signOut();
  location.reload();
}

export async function checkSession() {
  const { data: { session } } = await supabase.auth.getSession();
  if (session?.user) {
    setCurrentUser(session.user);
    const ok = await pullAll();
    if (ok) scheduleSync();
    updateUserUI();
    return true;
  }
  $('auth-modal').classList.remove('hidden');
  updateUserUI();
  return false;
}

export function wireAuth() {
  $('auth-form').addEventListener('submit', handleSubmit);
  document.querySelectorAll('.auth-tab').forEach(t =>
    t.addEventListener('click', () => setMode(t.dataset.tab)));

  $('auth-forgot').onclick = async (e) => {
    e.preventDefault();
    const email = $('auth-email').value.trim();
    if (!email) return showError('Digite seu e-mail para receber o link.');
    const { error } = await supabase.auth.resetPasswordForEmail(email);
    if (error) showError(error.message);
    else showInfo('Link enviado. Verifique seu e-mail.');
  };

  $('auth-upload').onclick = async () => {
    $('auth-migration').classList.add('hidden');
    const ok = await uploadLocalData();
    if (!ok) {
      showError('Falha ao enviar dados. Verifique conexão e tente novamente.');
      $('auth-form').classList.remove('hidden');
      $('auth-form').classList.add('hidden'); // esconde mesmo assim (migração já escolhida)
      $('auth-migration').classList.remove('hidden');
      return;
    }
    await finishLogin();
  };

  $('auth-fresh').onclick = async () => {
    $('auth-migration').classList.add('hidden');
    state.kanbans = [];
    state.items = [];
    state.layout.panels = [{
      id: crypto.randomUUID?.() || Math.random().toString(36).slice(2, 10),
      weight: 1, kanbanIds: []
    }];
    save();
    await finishLogin();
  };

  $('auth-offline').onclick = () => {
    $('auth-modal').classList.add('hidden');
    updateUserUI();
  };

  $('login-btn').onclick = () => {
    hideMessages();
    $('auth-form').classList.remove('hidden');
    $('auth-migration').classList.add('hidden');
    $('auth-modal').classList.remove('hidden');
  };

  $('signout-btn').onclick = signOut;
}