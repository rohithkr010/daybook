import { h, icon } from '../dom.js';
import { pageHeader, card, confirmDialog, formDialog, field, toast, download, iconButton } from '../components.js';
import { formatTimestamp, weekdayNames, today } from '../../core/dates.js';
import { currencyOptions } from '../../core/money.js';
import { validateCategoryName, DEFAULT_CATEGORIES } from '../../core/expenses.js';
import { makeBackup, parseBackup } from '../../core/backup.js';
import { WEIGHT_UNITS, DISTANCE_UNITS } from '../../core/workouts.js';
import { uid, nowIso } from '../../core/validate.js';
import { sortedCategories, usedCurrencies } from './expenses.js';

export const title = 'Settings';
const view = { persisted: null, usage: null };

async function saveSetting(store, patch, label = 'Setting saved') {
  try {
    await store.updateSettings(patch);
    toast(label, { type: 'success', timeout: 2000 });
  } catch (e) {
    toast(`Couldn’t save: ${e.message}`, { type: 'error' });
  }
}

export async function exportBackup(store) {
  const json = JSON.stringify(makeBackup(store.state), null, 2);
  download(`daybook-backup-${today()}.json`, json);
  await store.updateSettings({ lastBackupAt: nowIso() });
  toast('Backup downloaded. Keep it somewhere safe, such as cloud storage.', { type: 'success' });
}

async function restoreBackup(store, file) {
  let text;
  try {
    text = await file.text();
  } catch {
    return toast('Couldn’t read that file.', { type: 'error' });
  }
  const r = parseBackup(text);
  if (!r.ok) return toast(r.error, { type: 'error', timeout: 9000 });
  const c = r.counts, s = store.state;
  const summary = (x) => `${x.expenses} expenses, ${x.habits} habits, ${x.workouts} workouts, ${x.todos} tasks`;
  const ok = await confirmDialog({
    title: 'Replace all data with this backup?',
    message: `Backup from ${r.exportedAt ? formatTimestamp(r.exportedAt) : 'an unknown date'}: ${summary(c)}. ` +
      `This replaces everything currently in Daybook (${summary({ expenses: s.expenses.length, habits: s.habits.length, workouts: s.workouts.length, todos: s.todos.length })}). ` +
      'A backup of your current data will be downloaded first.',
    confirmLabel: 'Replace data',
    danger: true,
  });
  if (!ok) return;
  download(`daybook-before-restore-${today()}.json`, JSON.stringify(makeBackup(s), null, 2));
  try {
    await store.replaceAll(r.data, { ...r.settings, lastBackupAt: s.settings.lastBackupAt });
    toast('Backup restored.', { type: 'success' });
  } catch (e) {
    toast(`Restore failed and nothing was changed: ${e.message}`, { type: 'error', timeout: 9000 });
  }
}

async function eraseAll(store) {
  const ok = await confirmDialog({
    title: 'Erase all data?',
    message: 'Every expense, habit, workout, task and setting on this device will be permanently deleted. This can’t be undone. Export a backup first if you might want it later.',
    confirmLabel: 'Erase everything',
    danger: true,
  });
  if (!ok) return;
  await store.replaceAll({ categories: DEFAULT_CATEGORIES.map((c) => ({ ...c, createdAt: nowIso() })) }, {});
  toast('All data erased.');
  location.hash = '#/';
}

function categoryForm(store, existing) {
  return formDialog({
    title: existing ? 'Rename category' : 'New category',
    submitLabel: existing ? 'Rename' : 'Add',
    build(body) {
      body.append(field({ label: 'Name', name: 'name', value: existing?.name || '', required: true, attrs: { maxlength: 40, autofocus: true, autocomplete: 'off' } }));
    },
    async onSubmit(fd) {
      const err = validateCategoryName(fd.get('name'), store.state.categories, existing?.id);
      if (err) return { errors: { name: err } };
      const name = String(fd.get('name')).trim();
      await store.upsert('categories', existing ? { ...existing, name, updatedAt: nowIso() } : { id: uid(), name, createdAt: nowIso() });
      toast(existing ? 'Category renamed' : 'Category added', { type: 'success' });
    },
  });
}

async function deleteCategory(store, cat) {
  const s = store.state;
  if (s.categories.length <= 1) return toast('You need at least one category.', { type: 'error' });
  const used = s.expenses.filter((e) => e.categoryId === cat.id).length;
  if (!used) {
    if (await confirmDialog({ title: 'Delete category?', message: `“${cat.name}” isn’t used by any expenses and will be deleted.`, confirmLabel: 'Delete', danger: true })) {
      await store.deleteCategory(cat.id, null);
      toast('Category deleted');
    }
    return;
  }
  const others = sortedCategories(s.categories).filter((c) => c.id !== cat.id);
  const fallback = others.find((c) => c.name.toLowerCase() === 'other') || others[0];
  await formDialog({
    title: `Delete “${cat.name}”?`,
    intro: `${used} expense${used === 1 ? ' uses' : 's use'} this category. Choose where to move ${used === 1 ? 'it' : 'them'}; amounts and dates won’t change.`,
    submitLabel: 'Move and delete',
    build(body) {
      body.append(field({ label: 'Move expenses to', name: 'moveTo', type: 'select', value: fallback.id, options: others.map((c) => ({ value: c.id, label: c.name })) }));
    },
    async onSubmit(fd) {
      await store.deleteCategory(cat.id, fd.get('moveTo'));
      toast('Category deleted and expenses moved');
    },
  });
}

export function welcome(store) {
  const guess = (() => {
    try {
      const region = new Intl.Locale(navigator.language).maximize().region;
      const map = { US: 'USD', GB: 'GBP', IN: 'INR', JP: 'JPY', CA: 'CAD', AU: 'AUD', NZ: 'NZD', CH: 'CHF', SG: 'SGD', AE: 'AED', ZA: 'ZAR', BR: 'BRL', MX: 'MXN', CN: 'CNY', KR: 'KRW', SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN' };
      const euro = ['DE', 'FR', 'ES', 'IT', 'NL', 'BE', 'AT', 'IE', 'PT', 'FI', 'GR'];
      return map[region] || (euro.includes(region) ? 'EUR' : 'USD');
    } catch {
      return 'USD';
    }
  })();
  return formDialog({
    title: 'Welcome to Daybook',
    intro: 'Your data stays on this device — no account, and no internet needed after the first load. Pick your main currency to get started; you can still log expenses in other currencies.',
    submitLabel: 'Get started',
    build(body) {
      body.append(
        field({ label: 'Main currency', name: 'currency', type: 'select', value: guess, options: currencyOptions() }),
        field({ label: 'Weeks start on', name: 'weekStart', type: 'select', value: '1', options: [{ value: '1', label: 'Monday' }, { value: '0', label: 'Sunday' }, { value: '6', label: 'Saturday' }] }));
    },
    async onSubmit(fd) {
      await store.updateSettings({ currency: fd.get('currency'), weekStart: Number(fd.get('weekStart')) });
    },
  });
}

export function render({ store, rerender }) {
  const s = store.state;
  const st = s.settings;
  const days = weekdayNames('long');

  if (view.persisted === null && navigator.storage?.persisted) {
    view.persisted = 'checking';
    Promise.all([navigator.storage.persisted(), navigator.storage.estimate?.()]).then(([p, est]) => {
      view.persisted = p;
      view.usage = est?.usage;
      rerender();
    }).catch(() => (view.persisted = 'unknown'));
  }

  const select = (label, id, value, options, onChange) =>
    h('div', { class: 'field' }, h('label', { for: id }, label),
      h('select', { id, value: String(value ?? ''), dataset: { fk: id }, onchange: (e) => onChange(e.target.value) }, options.map((o) => h('option', { value: o.value }, o.label))));

  const prefs = h('div', { class: 'grid-2' },
    select('Main currency', 'set-ccy', st.currency || '', [...(st.currency ? [] : [{ value: '', label: 'Choose…' }]), ...currencyOptions(usedCurrencies(s))], (v) => v && saveSetting(store, { currency: v })),
    select('Weeks start on', 'set-week', st.weekStart, [1, 0, 6].map((d) => ({ value: String(d), label: days[d] })), (v) => saveSetting(store, { weekStart: Number(v) })),
    select('Default weight unit', 'set-wu', st.weightUnit, WEIGHT_UNITS.map((u) => ({ value: u, label: u })), (v) => saveSetting(store, { weightUnit: v })),
    select('Default distance unit', 'set-du', st.distanceUnit, DISTANCE_UNITS.map((u) => ({ value: u, label: u })), (v) => saveSetting(store, { distanceUnit: v })),
    select('Theme', 'set-theme', st.theme, [{ value: 'system', label: 'Match device' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }], (v) => saveSetting(store, { theme: v })));

  const counts = new Map();
  for (const e of s.expenses) counts.set(e.categoryId, (counts.get(e.categoryId) || 0) + 1);
  const cats = h('div', null,
    h('ul', { class: 'rows compact' }, sortedCategories(s.categories).map((c) => h('li', { class: 'row' },
      h('span', { class: 'row-main static' }, h('span', { class: 'row-title' }, c.name), h('span', { class: 'row-sub' }, `${counts.get(c.id) || 0} expenses`)),
      iconButton('edit', `Rename ${c.name}`, () => categoryForm(store, c)),
      iconButton('trash', `Delete ${c.name}`, () => deleteCategory(store, c))))),
    h('button', { type: 'button', class: 'btn btn-sm', onclick: () => categoryForm(store) }, icon('plus'), 'Add category'));

  const fileInput = h('input', { type: 'file', accept: '.json,application/json', hidden: true, id: 'restore-file', tabindex: '-1',
    onchange: (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) restoreBackup(store, f); } });

  const total = s.expenses.length + s.habits.length + s.habitLogs.length + s.workouts.length + s.todos.length;
  const data = h('div', { class: 'stack' },
    h('p', null, `${s.expenses.length} expenses · ${s.habits.length} habits (${s.habitLogs.length} check-ins) · ${s.workouts.length} workouts · ${s.todos.length} tasks`),
    h('p', { class: 'muted small' }, st.lastBackupAt ? `Last backup: ${formatTimestamp(st.lastBackupAt)}` : 'You haven’t made a backup yet.'),
    h('div', { class: 'btn-row' },
      h('button', { type: 'button', class: 'btn btn-primary', onclick: () => exportBackup(store) }, icon('download'), 'Export backup'),
      h('button', { type: 'button', class: 'btn', onclick: () => fileInput.click() }, icon('upload'), 'Restore from backup'),
      fileInput),
    h('p', { class: 'muted small' }, 'Backups are JSON files containing all your data. Restoring replaces what’s on this device. You can also use a backup to move your data to another device.'));

  const privacy = h('div', { class: 'stack' },
    h('p', null, 'Everything is stored only on this device, inside this browser (IndexedDB). There is no account, no sync, no analytics, and nothing is sent over the network. After the first visit, Daybook works fully offline.'),
    h('p', { class: 'muted small' }, 'Because data is per-browser, clearing this site’s data or uninstalling the app deletes it — export backups regularly. Data isn’t shared between your phone and computer unless you move a backup file yourself.'),
    h('p', { class: 'small' },
      'Persistent storage: ',
      h('strong', null, view.persisted === true ? 'On — the browser won’t clear data to free space' : view.persisted === false ? 'Not granted' : 'Checking…'),
      view.usage != null && h('span', { class: 'muted' }, ` · ${(view.usage / 1024).toFixed(0)} KB used`),
      ` · ${total} records`),
    view.persisted === false && h('button', { type: 'button', class: 'btn btn-sm', onclick: async () => {
      const ok = await navigator.storage.persist?.();
      view.persisted = !!ok;
      toast(ok ? 'Persistent storage turned on.' : 'The browser declined. Installing Daybook as an app usually allows it.', { type: ok ? 'success' : 'info' });
      rerender();
    } }, 'Request persistent storage'));

  return h('div', { class: 'page page-narrow' },
    pageHeader('Settings'),
    card('Preferences', prefs),
    card('Expense categories', cats),
    card('Backup & restore', data),
    card('Privacy & storage', privacy),
    card('Danger zone', h('div', { class: 'stack' },
      h('p', { class: 'muted small' }, 'Permanently delete all data on this device.'),
      h('button', { type: 'button', class: 'btn btn-danger', onclick: () => eraseAll(store) }, icon('trash'), 'Erase all data')), { cls: 'card-danger' }),
    h('p', { class: 'muted small center' }, 'Daybook 1.0 · Local-first personal tracker'));
}
