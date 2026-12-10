import { Store } from './data/store.js';
import { h, icon } from './ui/dom.js';
import { toast } from './ui/components.js';
import * as dashboard from './ui/views/dashboard.js';
import * as expenses from './ui/views/expenses.js';
import * as habits from './ui/views/habits.js';
import * as workouts from './ui/views/workouts.js';
import * as todos from './ui/views/todos.js';
import * as reports from './ui/views/reports.js';
import * as settings from './ui/views/settings.js';

const routes = { '': dashboard, expenses, habits, workouts, todos, reports, settings };
const quickAdd = {
  expenses: (s) => expenses.openExpenseForm(s),
  workouts: (s) => workouts.openWorkoutForm(s),
  todos: (s) => todos.openTodoForm(s),
  habits: (s) => habits.openHabitForm(s),
};

const store = new Store();
const main = document.getElementById('main');
const statusEl = document.getElementById('save-status');

const parseRoute = () => {
  const [path, query = ''] = location.hash.replace(/^#\/?/, '').split('?');
  return { name: path in routes ? path : '', params: new URLSearchParams(query) };
};

function render({ keepFocus = false } = {}) {
  const { name } = parseRoute();
  const view = routes[name];
  const active = document.activeElement;
  const fk = keepFocus ? active?.dataset?.fk : null;
  const sel = fk && 'selectionStart' in active ? [active.selectionStart, active.selectionEnd] : null;
  const y = window.scrollY;
  let node;
  try {
    node = view.render({ store, rerender: () => render({ keepFocus: true }) });
  } catch (e) {
    console.error(e);
    node = h('div', { class: 'page' }, h('div', { class: 'form-alert', role: 'alert' }, `Something went wrong showing this page: ${e.message}`));
  }
  main.replaceChildren(node);
  document.title = `${view.title} · Daybook`;
  document.querySelectorAll('[data-route]').forEach((a) => {
    if (a.dataset.route === name) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  if (keepFocus) {
    window.scrollTo(0, y);
    if (fk) {
      const el = main.querySelector(`[data-fk="${CSS.escape(fk)}"]`);
      if (el) {
        el.focus({ preventScroll: true });
        if (sel) try { el.setSelectionRange(...sel); } catch { /* not a text input */ }
      }
    }
  }
}

function applyTheme() {
  const t = store.state.settings.theme;
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
}

let statusTimer;
store.addEventListener('status', (e) => {
  const { status } = e.detail;
  clearTimeout(statusTimer);
  statusEl.dataset.status = status;
  statusEl.replaceChildren(
    status === 'saving' ? 'Saving…' : status === 'error' ? h('span', null, icon('alert'), 'Not saved') : h('span', null, icon('check'), 'Saved on this device'));
  if (status === 'error') toast(`Couldn’t save your change: ${e.detail.error?.message || 'storage error'}.`, { type: 'error', timeout: 9000 });
  if (status === 'saved') statusTimer = setTimeout(() => statusEl.replaceChildren(h('span', null, icon('check'), 'All changes saved')), 2500);
});

function handleHashQuickAdd() {
  const { name, params } = parseRoute();
  if (params.get('add') === '1' && quickAdd[name]) {
    history.replaceState(null, '', `#/${name}`);
    quickAdd[name](store);
  }
}

async function start() {
  try {
    await store.init();
  } catch (e) {
    console.error(e);
    main.replaceChildren(h('div', { class: 'page' }, h('div', { class: 'card' },
      h('h1', null, 'Daybook can’t open its storage'),
      h('p', null, e.message || String(e)),
      h('p', { class: 'muted' }, 'Daybook keeps your data in this browser’s storage (IndexedDB). Private/incognito windows or strict privacy settings can block it. Try a normal window, or another browser such as Chrome, Edge or Firefox.'),
      h('button', { type: 'button', class: 'btn btn-primary', onclick: () => location.reload() }, 'Try again'))));
    return;
  }
  applyTheme();
  store.addEventListener('change', () => {
    applyTheme();
    render({ keepFocus: true });
  });
  window.addEventListener('hashchange', () => {
    render();
    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
    handleHashQuickAdd();
  });
  render();
  statusEl.replaceChildren(h('span', null, icon('check'), 'Saved on this device'));
  if (!store.state.settings.currency) await settings.welcome(store);
  handleHashQuickAdd();
  // Re-render at midnight-ish boundaries so "today" stays correct when the app is left open.
  let day = new Date().toDateString();
  setInterval(() => {
    if (new Date().toDateString() !== day) {
      day = new Date().toDateString();
      render({ keepFocus: true });
    }
  }, 60_000);
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    reg.addEventListener('updatefound', () => {
      const sw = reg.installing;
      sw?.addEventListener('statechange', () => {
        if (sw.state === 'installed' && navigator.serviceWorker.controller) {
          toast('An update is ready.', { actionLabel: 'Reload', onAction: () => location.reload(), timeout: 0 });
        }
      });
    });
  }).catch((e) => console.warn('Service worker registration failed', e));
}

let deferredInstall;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstall = e;
  const btn = document.getElementById('install-btn');
  btn.hidden = false;
  btn.onclick = async () => {
    btn.hidden = true;
    deferredInstall.prompt();
    await deferredInstall.userChoice;
    deferredInstall = null;
  };
});

start();
registerServiceWorker();
