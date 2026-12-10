import { h, icon } from '../dom.js';
import {
  pageHeader, card, emptyState, confirmDialog, formDialog, field, toast, moneyLines, stat, barList, fab, iconButton,
} from '../components.js';
import { today, addDays, formatDate, relativeDay, startOfWeek, startOfMonth, endOfMonth, isValidDate, formatRange } from '../../core/dates.js';
import { formatMoney, minorToInput, currencyOptions, sortCurrencies } from '../../core/money.js';
import { validateExpense, summarizeExpenses, filterExpenses, periodTotals, totalsByCurrency, sortExpenses } from '../../core/expenses.js';
import { uid, nowIso } from '../../core/validate.js';

export const title = 'Expenses';

const view = { preset: 'month', from: '', to: '', categoryId: '', currency: '', limit: 60 };
let lastCategoryId = null;

export const sortedCategories = (cats) => [...cats].sort((a, b) => a.name.localeCompare(b.name));
export const usedCurrencies = (s) => [...new Set([s.settings.currency, ...s.expenses.map((e) => e.currency)].filter(Boolean))];

export function openExpenseForm(store, existing) {
  const s = store.state;
  const cats = sortedCategories(s.categories);
  const currency = existing?.currency || s.settings.currency || 'USD';
  const init = existing
    ? { ...existing, amount: minorToInput(existing.amountMinor, existing.currency) }
    : { amount: '', currency, date: today(), categoryId: cats.some((c) => c.id === lastCategoryId) ? lastCategoryId : cats[0]?.id, merchant: '', notes: '' };
  const merchants = [...new Set(sortExpenses(s.expenses).map((e) => e.merchant).filter(Boolean))].slice(0, 80);

  return formDialog({
    title: existing ? 'Edit expense' : 'Add expense',
    build(body) {
      body.append(
        h('div', { class: 'grid-2' },
          field({ label: 'Amount', name: 'amount', value: init.amount, required: true, attrs: { inputmode: 'decimal', autocomplete: 'off', placeholder: '0.00', autofocus: true } }),
          field({ label: 'Currency', name: 'currency', type: 'select', value: init.currency, options: currencyOptions(usedCurrencies(s)) })),
        h('div', { class: 'grid-2' },
          field({ label: 'Date', name: 'date', type: 'date', value: init.date, required: true }),
          field({ label: 'Category', name: 'categoryId', type: 'select', value: init.categoryId, options: cats.map((c) => ({ value: c.id, label: c.name })) })),
        field({ label: 'Merchant or description', name: 'merchant', value: init.merchant, attrs: { maxlength: 120, autocomplete: 'off', list: 'merchant-list' } }),
        h('datalist', { id: 'merchant-list' }, merchants.map((m) => h('option', { value: m }))),
        field({ label: 'Notes', name: 'notes', type: 'textarea', value: init.notes, attrs: { maxlength: 1000 } })
      );
    },
    async onSubmit(fd) {
      const r = validateExpense(Object.fromEntries(fd), { categoryIds: cats.map((c) => c.id) });
      if (!r.ok) return { errors: r.errors };
      const now = nowIso();
      const rec = existing ? { ...existing, ...r.value, updatedAt: now } : { id: uid(), ...r.value, createdAt: now, updatedAt: now };
      await store.upsert('expenses', rec);
      lastCategoryId = rec.categoryId;
      toast(`${existing ? 'Updated' : 'Saved'} ${formatMoney(rec.amountMinor, rec.currency)}`, { type: 'success' });
    },
  });
}

export async function deleteExpense(store, e) {
  const what = `${formatMoney(e.amountMinor, e.currency)}${e.merchant ? ` at ${e.merchant}` : ''} on ${formatDate(e.date)}`;
  if (!(await confirmDialog({ title: 'Delete expense?', message: `${what} will be deleted.`, confirmLabel: 'Delete', danger: true }))) return;
  try {
    await store.remove('expenses', e.id);
    toast('Expense deleted', { actionLabel: 'Undo', onAction: () => store.upsert('expenses', e) });
  } catch (err) {
    toast(`Couldn’t delete: ${err.message}`, { type: 'error' });
  }
}

function presetRange(t, ws) {
  switch (view.preset) {
    case 'today': return { from: t, to: t };
    case 'week': return { from: startOfWeek(t, ws), to: addDays(startOfWeek(t, ws), 6) };
    case 'month': return { from: startOfMonth(t), to: endOfMonth(t) };
    case '30d': return { from: addDays(t, -29), to: t };
    case 'all': return { from: '', to: '' };
    default:
      if (!isValidDate(view.from) || !isValidDate(view.to)) return { error: 'Enter both dates for a custom range.' };
      if (view.from > view.to) return { error: 'The start date must be on or before the end date.' };
      return { from: view.from, to: view.to };
  }
}

export function render({ store, rerender }) {
  const s = store.state;
  const t = today();
  const ws = s.settings.weekStart;
  const pref = s.settings.currency;
  const catsById = new Map(s.categories.map((c) => [c.id, c]));
  const add = () => openExpenseForm(store);

  const pt = periodTotals(s.expenses, t, ws);
  const totals = h('section', { class: 'stat-row', 'aria-label': 'Spending totals' },
    stat('Today', moneyLines(pt.today, pref)),
    stat('This week', moneyLines(pt.week, pref)),
    stat('This month', moneyLines(pt.month, pref)));

  // Filters
  const set = (k) => (e) => { view[k] = e.target.value; view.limit = 60; rerender(); };
  const currencies = sortCurrencies([...new Set(s.expenses.map((e) => e.currency))], pref);
  const filters = h('form', { class: 'filters', 'aria-label': 'Filter expenses', onsubmit: (e) => e.preventDefault() },
    h('div', { class: 'field' }, h('label', { for: 'xf-range' }, 'Date range'),
      h('select', { id: 'xf-range', value: view.preset, onchange: set('preset'), dataset: { fk: 'xf-range' } },
        [['today', 'Today'], ['week', 'This week'], ['month', 'This month'], ['30d', 'Last 30 days'], ['all', 'All time'], ['custom', 'Custom range…']]
          .map(([v, l]) => h('option', { value: v }, l)))),
    view.preset === 'custom' && h('div', { class: 'field' }, h('label', { for: 'xf-from' }, 'From'),
      h('input', { id: 'xf-from', type: 'date', value: view.from, onchange: set('from'), dataset: { fk: 'xf-from' } })),
    view.preset === 'custom' && h('div', { class: 'field' }, h('label', { for: 'xf-to' }, 'To'),
      h('input', { id: 'xf-to', type: 'date', value: view.to, onchange: set('to'), dataset: { fk: 'xf-to' } })),
    h('div', { class: 'field' }, h('label', { for: 'xf-cat' }, 'Category'),
      h('select', { id: 'xf-cat', value: view.categoryId, onchange: set('categoryId'), dataset: { fk: 'xf-cat' } },
        h('option', { value: '' }, 'All categories'),
        sortedCategories(s.categories).map((c) => h('option', { value: c.id }, c.name)))),
    currencies.length > 1 && h('div', { class: 'field' }, h('label', { for: 'xf-ccy' }, 'Currency'),
      h('select', { id: 'xf-ccy', value: view.currency, onchange: set('currency'), dataset: { fk: 'xf-ccy' } },
        h('option', { value: '' }, 'All (totals kept separate)'),
        currencies.map((c) => h('option', { value: c }, c)))));

  const range = presetRange(t, ws);
  let results;
  if (range.error) {
    results = h('p', { class: 'form-alert', role: 'alert' }, range.error);
  } else if (!s.expenses.length) {
    results = emptyState({ iconName: 'wallet', title: 'No expenses yet', text: 'Add your first expense to start seeing totals and breakdowns.', action: h('button', { type: 'button', class: 'btn btn-primary', onclick: add }, icon('plus'), 'Add expense') });
  } else {
    const list = sortExpenses(filterExpenses(s.expenses, { from: range.from, to: range.to, categoryIds: view.categoryId ? [view.categoryId] : null, currency: view.currency || null }));
    if (!list.length) {
      results = emptyState({ iconName: 'search', title: 'No expenses match these filters', text: 'Try a wider date range or another category.' });
    } else {
      const groups = summarizeExpenses(list, catsById);
      const desc = range.from ? formatRange(range) : 'All time';
      const summary = h('div', { class: 'grid-cards' }, groups.map((g) =>
        card(`${g.currency} · ${desc}`,
          h('div', null,
            h('p', { class: 'big-money' }, formatMoney(g.total, g.currency)),
            h('p', { class: 'muted' }, `${g.count} expense${g.count === 1 ? '' : 's'}`),
            barList(g.categories.map((c) => ({ label: c.name, value: c.total, display: `${formatMoney(c.total, g.currency)} · ${Math.round(c.share * 100)}%` })), { label: `Spending by category in ${g.currency}` })))));
      results = h('div', null, summary, renderList(store, list.slice(0, view.limit), catsById, t),
        list.length > view.limit && h('button', { type: 'button', class: 'btn btn-block', onclick: () => { view.limit += 100; rerender(); } }, `Show more (${list.length - view.limit} more)`));
    }
  }

  return h('div', { class: 'page' },
    pageHeader('Expenses', h('button', { type: 'button', class: 'btn btn-primary hide-mobile', onclick: add }, icon('plus'), 'Add expense')),
    !pref && h('p', { class: 'notice' }, 'Tip: choose your default currency in Settings.'),
    totals,
    card('Filter', filters, { cls: 'card-flat' }),
    results,
    fab('Add expense', add));
}

function renderList(store, list, catsById, t) {
  const byDate = new Map();
  for (const e of list) {
    if (!byDate.has(e.date)) byDate.set(e.date, []);
    byDate.get(e.date).push(e);
  }
  return h('div', { class: 'day-groups' }, [...byDate].map(([date, items]) => {
    const totals = totalsByCurrency(items);
    return h('section', { class: 'day-group', 'aria-label': formatDate(date, 'long') },
      h('div', { class: 'day-head' }, h('h3', null, relativeDay(date, t), h('span', { class: 'muted' }, ' · ', formatDate(date))),
        h('span', { class: 'muted' }, [...totals].map(([c, v]) => formatMoney(v, c)).join(' · '))),
      h('ul', { class: 'rows' }, items.map((e) => h('li', { class: 'row' },
        h('button', { type: 'button', class: 'row-main', onclick: () => openExpenseForm(store, e), 'aria-label': `Edit ${formatMoney(e.amountMinor, e.currency)} ${e.merchant || catsById.get(e.categoryId)?.name || ''}` },
          h('span', { class: 'row-title' }, e.merchant || catsById.get(e.categoryId)?.name || 'Expense'),
          h('span', { class: 'row-sub' }, h('span', { class: 'chip' }, catsById.get(e.categoryId)?.name ?? 'Uncategorised'), e.notes && h('span', { class: 'truncate' }, e.notes))),
        h('span', { class: 'row-amount' }, formatMoney(e.amountMinor, e.currency)),
        iconButton('trash', 'Delete expense', () => deleteExpense(store, e))))));
  }));
}
