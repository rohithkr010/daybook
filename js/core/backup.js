import { isValidDate } from './dates.js';
import { isValidCurrency } from './money.js';
import { nowIso } from './validate.js';

export const SCHEMA_VERSION = 1;
export const DATA_STORES = ['expenses', 'categories', 'habits', 'habitLogs', 'workouts', 'todos'];

export function makeBackup(state) {
  return {
    app: 'daybook',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: nowIso(),
    settings: state.settings,
    data: Object.fromEntries(DATA_STORES.map((s) => [s, state[s]])),
  };
}

const isStr = (v) => typeof v === 'string' && v.length > 0;

const CHECKS = {
  expenses: (r) => Number.isSafeInteger(r.amountMinor) && r.amountMinor > 0 && isValidCurrency(r.currency) && isValidDate(r.date) && isStr(r.categoryId),
  categories: (r) => isStr(r.name),
  habits: (r) => isStr(r.name) && r.schedule && ['daily', 'weekdays'].includes(r.schedule.type),
  habitLogs: (r) => isStr(r.habitId) && isValidDate(r.date),
  workouts: (r) => isValidDate(r.date) && isStr(r.type) && Number.isFinite(r.durationMin) && Array.isArray(r.exercises ?? []),
  todos: (r) => isStr(r.title) && (r.dueDate == null || isValidDate(r.dueDate)),
};

/** Validate a backup file's text. Returns { ok, data, settings, counts, exportedAt } or { ok: false, error }. */
export function parseBackup(text) {
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    return { ok: false, error: 'This file isn’t valid JSON, so it can’t be a Daybook backup.' };
  }
  if (!obj || obj.app !== 'daybook' || typeof obj.data !== 'object') {
    return { ok: false, error: 'This file isn’t a Daybook backup.' };
  }
  if (typeof obj.schemaVersion !== 'number' || obj.schemaVersion > SCHEMA_VERSION) {
    return { ok: false, error: 'This backup was made by a newer version of Daybook. Update the app and try again.' };
  }
  const data = {}, counts = {};
  for (const s of DATA_STORES) {
    const arr = obj.data[s] ?? [];
    if (!Array.isArray(arr)) return { ok: false, error: `The “${s}” section of the backup is damaged.` };
    const bad = arr.filter((r) => !r || typeof r !== 'object' || !isStr(r.id) || !CHECKS[s](r)).length;
    if (bad) return { ok: false, error: `${bad} record(s) in “${s}” are invalid. The backup may be damaged; nothing was changed.` };
    data[s] = arr;
    counts[s] = arr.length;
  }
  if (!data.categories.length) return { ok: false, error: 'The backup has no expense categories, so it looks damaged.' };
  const catIds = new Set(data.categories.map((c) => c.id));
  if (data.expenses.some((e) => !catIds.has(e.categoryId))) {
    return { ok: false, error: 'Some expenses refer to categories that are missing from the backup.' };
  }
  return { ok: true, data, settings: obj.settings && typeof obj.settings === 'object' ? obj.settings : {}, counts, exportedAt: obj.exportedAt };
}
