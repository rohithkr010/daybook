// App state: an in-memory copy of everything in IndexedDB (personal data is
// small), with every mutation written to IndexedDB first and then applied to
// memory. Emits "change" after successful writes and "status" for the save
// indicator.

import { openDB, getAll, write, STORES } from './db.js';
import { DEFAULT_CATEGORIES } from '../core/expenses.js';
import { DATA_STORES } from '../core/backup.js';
import { logId } from '../core/habits.js';
import { nowIso } from '../core/validate.js';

export const DEFAULT_SETTINGS = {
  currency: null, // chosen on first run
  weekStart: 1, // Monday
  weightUnit: 'kg',
  distanceUnit: 'km',
  theme: 'system',
  lastBackupAt: null,
};

export class Store extends EventTarget {
  state = { expenses: [], categories: [], habits: [], habitLogs: [], workouts: [], todos: [], settings: { ...DEFAULT_SETTINGS } };
  status = 'idle'; // idle | saving | saved | error

  async init() {
    this.db = await openDB();
    await this.#load();
    if (!this.state.categories.length) {
      const cats = DEFAULT_CATEGORIES.map((c) => ({ ...c, createdAt: nowIso() }));
      await write(this.db, [{ store: 'categories', put: cats }]);
      this.state.categories = cats;
    }
    // Keep several open tabs/windows in step: reload when another one saves.
    if ('BroadcastChannel' in globalThis) {
      this.channel = new BroadcastChannel('daybook');
      this.channel.onmessage = async () => {
        await this.#load();
        this.dispatchEvent(new Event('change'));
      };
    }
  }

  async #load() {
    const all = await Promise.all(STORES.map((s) => getAll(this.db, s)));
    STORES.forEach((s, i) => {
      if (s === 'meta') {
        const rec = all[i].find((r) => r.key === 'settings');
        if (rec) {
          const { key, ...settings } = rec;
          this.state.settings = { ...DEFAULT_SETTINGS, ...settings };
        }
      } else this.state[s] = all[i];
    });
  }

  setStatus(status, error) {
    this.status = status;
    this.dispatchEvent(new CustomEvent('status', { detail: { status, error } }));
  }

  async commit(ops) {
    this.setStatus('saving');
    try {
      await write(this.db, ops);
    } catch (e) {
      this.setStatus('error', e);
      throw e;
    }
    for (const o of ops) this.#apply(o);
    this.setStatus('saved');
    this.dispatchEvent(new Event('change'));
    this.channel?.postMessage('changed');
  }

  #apply({ store, clear, put = [], del = [] }) {
    if (store === 'meta') {
      for (const r of put) if (r.key === 'settings') {
        const { key, ...s } = r;
        this.state.settings = { ...DEFAULT_SETTINGS, ...s };
      }
      return;
    }
    let list = clear ? [] : this.state[store];
    if (del.length) {
      const gone = new Set(del);
      list = list.filter((r) => !gone.has(r.id));
    }
    if (put.length) {
      const byId = new Map(list.map((r, i) => [r.id, i]));
      list = [...list];
      for (const r of put) {
        if (byId.has(r.id)) list[byId.get(r.id)] = r;
        else list.push(r);
      }
    }
    this.state[store] = list;
  }

  upsert(store, record) {
    return this.commit([{ store, put: [record] }]);
  }

  remove(store, id) {
    return this.commit([{ store, del: [id] }]);
  }

  updateSettings(patch) {
    return this.commit([{ store: 'meta', put: [{ key: 'settings', ...this.state.settings, ...patch }] }]);
  }

  setHabitDone(habitId, date, done) {
    const id = logId(habitId, date);
    return this.commit([
      done ? { store: 'habitLogs', put: [{ id, habitId, date, createdAt: nowIso() }] } : { store: 'habitLogs', del: [id] },
    ]);
  }

  deleteHabit(habitId) {
    const logs = this.state.habitLogs.filter((l) => l.habitId === habitId).map((l) => l.id);
    return this.commit([
      { store: 'habits', del: [habitId] },
      { store: 'habitLogs', del: logs },
    ]);
  }

  /** Delete a category, moving its expenses to another category in the same transaction. */
  deleteCategory(id, moveTo) {
    const moved = this.state.expenses
      .filter((e) => e.categoryId === id)
      .map((e) => ({ ...e, categoryId: moveTo, updatedAt: nowIso() }));
    return this.commit([
      { store: 'expenses', put: moved },
      { store: 'categories', del: [id] },
    ]);
  }

  /** Replace every record (restore / erase). Atomic: either all of it lands or nothing changes. */
  replaceAll(data, settings) {
    const ops = DATA_STORES.map((s) => ({ store: s, clear: true, put: data[s] || [] }));
    ops.push({ store: 'meta', clear: true, put: [{ key: 'settings', ...DEFAULT_SETTINGS, ...settings }] });
    return this.commit(ops);
  }
}
