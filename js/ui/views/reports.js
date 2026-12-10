import { h, icon } from '../dom.js';
import { pageHeader, segmented, emptyState, iconButton, toast } from '../components.js';
import { today, formatDate, formatRange, formatTimestamp, formatMinutes } from '../../core/dates.js';
import { formatMoney, sortCurrencies } from '../../core/money.js';
import { PERIODS, resolveRange, shiftAnchor, buildExpenseReport, buildWorkoutReport } from '../../core/reports.js';
import { describeExercise, fmtNum } from '../../core/workouts.js';
import { nowIso } from '../../core/validate.js';
import { sortedCategories } from './expenses.js';

export const title = 'Reports';
const view = { kind: 'expenses', period: 'month', anchor: '', from: '', to: '', cats: null, currency: '', type: '' };

/* ---------- Report documents (shared by preview and PDF) ---------- */

const table = (caption, head, rows, { numCols = [] } = {}) =>
  h('table', { class: 'rtable' },
    h('caption', null, caption),
    h('thead', null, h('tr', null, head.map((c, i) => h('th', { scope: 'col', class: numCols.includes(i) ? 'num' : '' }, c)))),
    h('tbody', null, rows.map((r) => h('tr', null, r.map((c, i) => h(i === 0 ? 'th' : 'td', { scope: i === 0 ? 'row' : null, class: numCols.includes(i) ? 'num' : '' }, c))))));

function reportHeader(titleText, model, filterText) {
  return h('header', { class: 'report-head' },
    h('p', { class: 'report-brand' }, 'Daybook report'),
    h('h2', null, titleText),
    h('p', { class: 'report-range' }, formatRange(model.range), ` (${model.days} day${model.days === 1 ? '' : 's'})`),
    h('p', { class: 'report-meta' }, filterText, ' · Generated ', formatTimestamp(nowIso())));
}

export function expenseReportDoc(m, preferred) {
  const filter = [
    m.categoryNames ? `Categories: ${m.categoryNames.join(', ')}` : 'All categories',
    m.currency ? `Currency: ${m.currency}` : 'All currencies (totals kept separate, no conversion)',
  ].join(' · ');
  const groups = sortCurrencies(m.groups.map((g) => g.currency), preferred).map((c) => m.groups.find((g) => g.currency === c));
  return h('article', { class: 'report' },
    reportHeader('Expense report', m, filter),
    !groups.length
      ? h('p', { class: 'report-empty' }, 'No expenses in this period with the selected filters.')
      : groups.map((g) => h('section', { class: 'report-section' },
          h('h3', null, `Spending in ${g.currency}`),
          h('div', { class: 'report-kpis' },
            kpi('Total', formatMoney(g.total, g.currency)),
            kpi('Expenses', String(g.count)),
            kpi('Average per day', formatMoney(Math.round(g.total / m.days), g.currency)),
            kpi('Largest category', g.categories[0]?.name ?? '—')),
          table(`By category (${g.currency})`, ['Category', 'Count', `Amount (${g.currency})`, 'Share'],
            [...g.categories.map((c) => [c.name, String(c.count), formatMoney(c.total, g.currency), `${(c.share * 100).toFixed(1)}%`]),
              ['Total', String(g.count), formatMoney(g.total, g.currency), '100%']], { numCols: [1, 2, 3] }),
          m.days > 1 && table(`By day (${g.currency}, days with spending)`, ['Date', 'Count', `Amount (${g.currency})`],
            g.days.map((d) => [formatDate(d.date, 'weekday'), String(d.count), formatMoney(d.total, g.currency)]), { numCols: [1, 2] }))),
    m.items.length > 0 && h('section', { class: 'report-section' },
      table('All expenses', ['Date', 'Category', 'Description', 'Amount'],
        m.items.map((e) => [formatDate(e.date), e.categoryName, [e.merchant, e.notes].filter(Boolean).join(' — ') || '—', formatMoney(e.amountMinor, e.currency)]), { numCols: [3] })));
}

export function workoutReportDoc(m) {
  const s = m.summary;
  const units = (obj, suffix = '') => Object.entries(obj).map(([u, v]) => `${fmtNum(v)} ${u}${suffix}`).join(' · ') || '—';
  return h('article', { class: 'report' },
    reportHeader('Workout report', m, m.type ? `Type: ${m.type}` : 'All workout types'),
    !s.count
      ? h('p', { class: 'report-empty' }, 'No workouts in this period with the selected filters.')
      : [
          h('section', { class: 'report-section' },
            h('div', { class: 'report-kpis' },
              kpi('Workouts', String(s.count)),
              kpi('Total time', formatMinutes(s.minutes)),
              kpi('Active days', `${s.activeDays} of ${m.days}`),
              kpi('Average duration', formatMinutes(Math.round(s.avgMinutes))),
              kpi('Total distance', units(s.distance)),
              kpi('Strength volume', units(s.volume), 'sets × reps × weight')),
            table('By activity', ['Activity', 'Sessions', 'Time', 'Share of time'],
              [...s.byType.map((x) => [x.type, String(x.count), formatMinutes(x.minutes), `${(x.share * 100).toFixed(1)}%`]),
                ['Total', String(s.count), formatMinutes(s.minutes), '100%']], { numCols: [1, 2, 3] })),
          h('section', { class: 'report-section' },
            table('Workout log', ['Date', 'Type', 'Duration', 'Details'],
              m.items.map((w) => [formatDate(w.date), w.type, formatMinutes(w.durationMin),
                [...(w.exercises || []).map(describeExercise), w.notes].filter(Boolean).join('; ') || '—']), { numCols: [2] })),
        ]);
}

const kpi = (label, value, sub) => h('div', { class: 'kpi' }, h('p', { class: 'kpi-label' }, label), h('p', { class: 'kpi-value' }, value), sub && h('p', { class: 'kpi-sub' }, sub));

/* ---------- PDF via the browser's print dialog ---------- */

export function exportPdf(doc, filename) {
  const root = document.getElementById('print-root');
  root.replaceChildren(doc);
  const prev = document.title;
  document.title = filename; // most browsers use this as the suggested PDF file name
  const restore = () => setTimeout(() => (document.title = prev), 1000);
  window.addEventListener('afterprint', restore, { once: true });
  try {
    window.print();
  } catch (e) {
    toast('Printing isn’t available here. Open Daybook in Chrome or Edge and try again.', { type: 'error' });
    restore();
  }
}

/* ---------- Screen ---------- */

export function render({ store, rerender }) {
  const s = store.state;
  const t = today();
  const pref = s.settings.currency;
  if (!view.anchor) view.anchor = t;
  if (!view.from) view.from = t.slice(0, 8) + '01';
  if (!view.to) view.to = t;
  const up = (patch) => { Object.assign(view, patch); rerender(); };

  const periodRow = h('div', { class: 'report-controls' },
    segmented('Report type', [{ value: 'expenses', label: 'Expenses' }, { value: 'workouts', label: 'Workouts' }], view.kind, (v) => up({ kind: v })),
    segmented('Period', PERIODS, view.period, (v) => up({ period: v })));

  const r = resolveRange(view, s.settings.weekStart);
  const nav = view.period === 'custom'
    ? h('div', { class: 'filters inline' },
        h('div', { class: 'field' }, h('label', { for: 'rp-from' }, 'From'), h('input', { id: 'rp-from', type: 'date', value: view.from, dataset: { fk: 'rp-from' }, onchange: (e) => up({ from: e.target.value }) })),
        h('div', { class: 'field' }, h('label', { for: 'rp-to' }, 'To'), h('input', { id: 'rp-to', type: 'date', value: view.to, dataset: { fk: 'rp-to' }, onchange: (e) => up({ to: e.target.value }) })))
    : h('div', { class: 'range-nav' },
        iconButton('chevron-left', `Previous ${view.period}`, () => up({ anchor: shiftAnchor(view.period, view.anchor, -1) }), { attrs: { 'data-fk': 'rp-prev' } }),
        h('div', { class: 'field' }, h('label', { for: 'rp-anchor', class: 'sr-only' }, 'Date in period'),
          h('input', { id: 'rp-anchor', type: 'date', value: view.anchor, dataset: { fk: 'rp-anchor' }, onchange: (e) => e.target.value && up({ anchor: e.target.value }) })),
        iconButton('chevron-right', `Next ${view.period}`, () => up({ anchor: shiftAnchor(view.period, view.anchor, 1) }), { attrs: { 'data-fk': 'rp-next' } }),
        view.anchor !== t && h('button', { type: 'button', class: 'btn btn-sm', onclick: () => up({ anchor: t }) }, 'Today'),
        r.ok && h('span', { class: 'range-label' }, formatRange(r.range)));

  let filters, doc, filename, makeDoc;
  if (view.kind === 'expenses') {
    const cats = sortedCategories(s.categories);
    const selected = view.cats ? view.cats.filter((id) => cats.some((c) => c.id === id)) : null;
    const currencies = sortCurrencies([...new Set(s.expenses.map((e) => e.currency))], pref);
    filters = h('div', { class: 'filters inline' },
      h('details', { class: 'cat-picker' },
        h('summary', { class: 'btn btn-sm' }, `Categories: ${selected ? `${selected.length} selected` : 'All'}`),
        h('fieldset', { class: 'fieldset' }, h('legend', { class: 'sr-only' }, 'Categories to include'),
          h('div', { class: 'check-list' },
            h('label', null, h('input', { type: 'checkbox', checked: !selected, dataset: { fk: 'rc-all' }, onchange: (e) => up({ cats: e.target.checked ? null : [] }) }), 'All categories'),
            cats.map((c) => h('label', null, h('input', {
              type: 'checkbox', checked: !selected || selected.includes(c.id), dataset: { fk: `rc-${c.id}` },
              onchange: (e) => {
                const base = selected ?? cats.map((x) => x.id);
                const next = e.target.checked ? [...base, c.id] : base.filter((id) => id !== c.id);
                up({ cats: next.length === cats.length ? null : next });
              },
            }), c.name))))),
      currencies.length > 1 && h('div', { class: 'field' }, h('label', { for: 'rp-ccy' }, 'Currency'),
        h('select', { id: 'rp-ccy', value: view.currency, dataset: { fk: 'rp-ccy' }, onchange: (e) => up({ currency: e.target.value }) },
          h('option', { value: '' }, 'All (shown separately)'), currencies.map((c) => h('option', { value: c }, c)))));
    if (r.ok) {
      if (selected && !selected.length) doc = h('p', { class: 'form-alert', role: 'alert' }, 'Select at least one category.');
      else {
        makeDoc = () => expenseReportDoc(buildExpenseReport(s.expenses, s.categories, { range: r.range, categoryIds: selected, currency: view.currency || null }), pref);
        doc = makeDoc();
        filename = `Daybook expenses ${r.range.from}${r.range.to !== r.range.from ? ' to ' + r.range.to : ''}`;
      }
    }
  } else {
    const types = [...new Set(s.workouts.map((w) => w.type))].sort();
    filters = h('div', { class: 'filters inline' },
      h('div', { class: 'field' }, h('label', { for: 'rp-type' }, 'Workout type'),
        h('select', { id: 'rp-type', value: view.type, dataset: { fk: 'rp-type' }, onchange: (e) => up({ type: e.target.value }) },
          h('option', { value: '' }, 'All types'), types.map((x) => h('option', { value: x }, x)))));
    if (r.ok) {
      makeDoc = () => workoutReportDoc(buildWorkoutReport(s.workouts, { range: r.range, type: view.type || null }));
      doc = makeDoc();
      filename = `Daybook workouts ${r.range.from}${r.range.to !== r.range.from ? ' to ' + r.range.to : ''}`;
    }
  }
  if (!r.ok) doc = h('p', { class: 'form-alert', role: 'alert' }, r.error);

  return h('div', { class: 'page' },
    pageHeader('Reports',
      h('button', { type: 'button', class: 'btn btn-primary', disabled: !filename, onclick: () => exportPdf(makeDoc(), filename) },
        icon('printer'), 'Export PDF')),
    h('section', { class: 'card card-flat report-filters', 'aria-label': 'Report options' }, periodRow, nav, filters),
    h('p', { class: 'muted small' }, 'Export PDF opens your browser’s print dialog — choose “Save as PDF” as the printer.'),
    h('div', { class: 'report-preview card' }, doc));
}
