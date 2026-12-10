import { isValidDate, addDays, today, startOfWeek, startOfMonth, endOfMonth, inRange } from './dates.js';
import { isValidCurrency, parseAmount } from './money.js';
import { str, result } from './validate.js';

export const DEFAULT_CATEGORIES = [
  ['cat-food', 'Food & dining'],
  ['cat-groceries', 'Groceries'],
  ['cat-transport', 'Transport'],
  ['cat-housing', 'Housing & rent'],
  ['cat-utilities', 'Bills & utilities'],
  ['cat-health', 'Health'],
  ['cat-shopping', 'Shopping'],
  ['cat-fun', 'Entertainment'],
  ['cat-travel', 'Travel'],
  ['cat-education', 'Education'],
  ['cat-other', 'Other'],
].map(([id, name]) => ({ id, name }));

export function validateExpense(input, { categoryIds }) {
  const errors = {};
  const currency = str(input.currency).toUpperCase();
  let amountMinor;
  if (!isValidCurrency(currency)) errors.currency = 'Choose a valid currency.';
  else {
    const r = parseAmount(input.amount, currency);
    if (r.ok) amountMinor = r.minor;
    else errors.amount = r.error;
  }
  const date = str(input.date);
  if (!isValidDate(date)) errors.date = 'Enter a valid date.';
  else if (date > addDays(today(), 366)) errors.date = 'Date can be at most one year ahead.';
  else if (date < '1970-01-01') errors.date = 'Date is too far in the past.';
  if (!categoryIds.includes(input.categoryId)) errors.categoryId = 'Choose a category.';
  const merchant = str(input.merchant);
  if (merchant.length > 120) errors.merchant = 'Keep this under 120 characters.';
  const notes = str(input.notes);
  if (notes.length > 1000) errors.notes = 'Keep notes under 1000 characters.';
  return result(errors, { amountMinor, currency, date, categoryId: input.categoryId, merchant, notes });
}

export function validateCategoryName(name, categories, exceptId) {
  const n = str(name);
  if (!n) return 'Enter a category name.';
  if (n.length > 40) return 'Keep the name under 40 characters.';
  if (categories.some((c) => c.id !== exceptId && c.name.toLowerCase() === n.toLowerCase())) {
    return 'A category with this name already exists.';
  }
  return null;
}

/** filters: { from, to, categoryIds?: string[] | null, currency?: string | null } */
export function filterExpenses(list, { from, to, categoryIds = null, currency = null } = {}) {
  return list.filter(
    (e) =>
      (!from || e.date >= from) &&
      (!to || e.date <= to) &&
      (!categoryIds || categoryIds.includes(e.categoryId)) &&
      (!currency || e.currency === currency)
  );
}

/** Map of currency -> total minor units. Never mixes currencies. */
export function totalsByCurrency(list) {
  const m = new Map();
  for (const e of list) m.set(e.currency, (m.get(e.currency) || 0) + e.amountMinor);
  return m;
}

/**
 * Group expenses by currency with category and daily breakdowns.
 * Returns [{ currency, total, count, categories: [{id, name, total, count, share}], days: [{date, total, count}] }]
 */
export function summarizeExpenses(list, categoriesById) {
  const groups = new Map();
  for (const e of list) {
    let g = groups.get(e.currency);
    if (!g) groups.set(e.currency, (g = { currency: e.currency, total: 0, count: 0, cats: new Map(), days: new Map() }));
    g.total += e.amountMinor;
    g.count++;
    const c = g.cats.get(e.categoryId) || { id: e.categoryId, total: 0, count: 0 };
    c.total += e.amountMinor;
    c.count++;
    g.cats.set(e.categoryId, c);
    const d = g.days.get(e.date) || { date: e.date, total: 0, count: 0 };
    d.total += e.amountMinor;
    d.count++;
    g.days.set(e.date, d);
  }
  return [...groups.values()]
    .sort((a, b) => b.count - a.count || a.currency.localeCompare(b.currency))
    .map((g) => ({
      currency: g.currency,
      total: g.total,
      count: g.count,
      categories: [...g.cats.values()]
        .map((c) => ({ ...c, name: categoriesById.get(c.id)?.name ?? 'Uncategorised', share: g.total ? c.total / g.total : 0 }))
        .sort((a, b) => b.total - a.total),
      days: [...g.days.values()].sort((a, b) => a.date.localeCompare(b.date)),
    }));
}

export function periodTotals(list, todayIso, weekStart) {
  const ranges = {
    today: { from: todayIso, to: todayIso },
    week: { from: startOfWeek(todayIso, weekStart), to: addDays(startOfWeek(todayIso, weekStart), 6) },
    month: { from: startOfMonth(todayIso), to: endOfMonth(todayIso) },
  };
  const out = {};
  for (const [k, r] of Object.entries(ranges)) out[k] = totalsByCurrency(list.filter((e) => inRange(e.date, r)));
  return out;
}

export const sortExpenses = (list) =>
  [...list].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''));
