import { addDays, addMonths, startOfWeek, startOfMonth, endOfMonth, isValidDate, daysBetween, today } from './dates.js';
import { filterExpenses, summarizeExpenses, sortExpenses } from './expenses.js';
import { summarizeWorkouts, sortWorkouts } from './workouts.js';

export const PERIODS = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'custom', label: 'Custom' },
];

/** Returns { ok, range: {from, to}, error } */
export function resolveRange({ period, anchor, from, to }, weekStart = 1) {
  const a = isValidDate(anchor) ? anchor : today();
  switch (period) {
    case 'day': return { ok: true, range: { from: a, to: a } };
    case 'week': {
      const s = startOfWeek(a, weekStart);
      return { ok: true, range: { from: s, to: addDays(s, 6) } };
    }
    case 'month': return { ok: true, range: { from: startOfMonth(a), to: endOfMonth(a) } };
    default: {
      if (!isValidDate(from) || !isValidDate(to)) return { ok: false, error: 'Enter both a start and an end date.' };
      if (from > to) return { ok: false, error: 'The start date must be on or before the end date.' };
      if (daysBetween(from, to) > 3660) return { ok: false, error: 'Choose a range of 10 years or less.' };
      return { ok: true, range: { from, to } };
    }
  }
}

export function shiftAnchor(period, anchor, dir) {
  if (period === 'day') return addDays(anchor, dir);
  if (period === 'week') return addDays(anchor, 7 * dir);
  if (period === 'month') return addMonths(anchor, dir);
  return anchor;
}

export const rangeDays = (r) => daysBetween(r.from, r.to) + 1;

export function buildExpenseReport(expenses, categories, { range, categoryIds = null, currency = null }) {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const items = sortExpenses(filterExpenses(expenses, { ...range, categoryIds, currency }));
  return {
    kind: 'expenses',
    range,
    days: rangeDays(range),
    categoryNames: categoryIds ? categoryIds.map((id) => byId.get(id)?.name ?? '?') : null,
    currency,
    groups: summarizeExpenses(items, byId),
    items: items.map((e) => ({ ...e, categoryName: byId.get(e.categoryId)?.name ?? 'Uncategorised' })),
  };
}

export function buildWorkoutReport(workouts, { range, type = null }) {
  const items = sortWorkouts(
    workouts.filter((w) => w.date >= range.from && w.date <= range.to && (!type || w.type === type))
  );
  return { kind: 'workouts', range, days: rangeDays(range), type, summary: summarizeWorkouts(items), items };
}
