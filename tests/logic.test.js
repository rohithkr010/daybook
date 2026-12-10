// Unit tests for the pure business logic in js/core. Open tests/index.html
// through the dev server to run them in the browser.
import { parseAmount, formatMoney, minorToInput, isValidCurrency } from '../js/core/money.js';
import { addDays, startOfWeek, endOfMonth, parseISODate, daysBetween, addMonths } from '../js/core/dates.js';
import { validateExpense, summarizeExpenses, periodTotals, filterExpenses, validateCategoryName } from '../js/core/expenses.js';
import { currentStreak, longestStreak, completionRate, isScheduled, validateHabit } from '../js/core/habits.js';
import { validateWorkout, summarizeWorkouts, exerciseBests, describeExercise } from '../js/core/workouts.js';
import { todoStatus, sortTodos, filterTodos, validateTodo } from '../js/core/todos.js';
import { resolveRange, shiftAnchor, buildExpenseReport, buildWorkoutReport } from '../js/core/reports.js';
import { makeBackup, parseBackup } from '../js/core/backup.js';

const results = [];
function test(name, fn) {
  try {
    fn();
    results.push({ name, ok: true });
  } catch (e) {
    results.push({ name, ok: false, msg: e.message });
  }
}
function eq(a, b, msg = '') {
  const A = JSON.stringify(a), B = JSON.stringify(b);
  if (A !== B) throw new Error(`${msg} expected ${B}, got ${A}`);
}
const ok = (v, msg = 'expected truthy') => { if (!v) throw new Error(msg); };

/* money */
test('parseAmount handles decimals, commas and thousands', () => {
  eq(parseAmount('12.5', 'USD'), { ok: true, minor: 1250 });
  eq(parseAmount('12,50', 'EUR'), { ok: true, minor: 1250 });
  eq(parseAmount('1,234.56', 'USD'), { ok: true, minor: 123456 });
  eq(parseAmount(' 7 ', 'USD'), { ok: true, minor: 700 });
  eq(parseAmount('500', 'JPY'), { ok: true, minor: 500 });
});
test('parseAmount rejects invalid amounts', () => {
  ok(!parseAmount('', 'USD').ok);
  ok(!parseAmount('0', 'USD').ok);
  ok(!parseAmount('-5', 'USD').ok);
  ok(!parseAmount('abc', 'USD').ok);
  ok(!parseAmount('1.234', 'USD').ok, 'too many decimals');
  ok(!parseAmount('10.5', 'JPY').ok, 'JPY has no decimals');
  ok(!parseAmount('1e5', 'USD').ok);
});
test('money round-trips through input format', () => {
  eq(minorToInput(1250, 'USD'), '12.50');
  eq(minorToInput(500, 'JPY'), '500');
  ok(formatMoney(1250, 'USD').includes('12.50'));
  ok(isValidCurrency('INR') && !isValidCurrency('usd') && !isValidCurrency('XXXX'));
});

/* dates */
test('date helpers', () => {
  eq(addDays('2026-02-28', 1), '2026-03-01');
  eq(addDays('2024-02-28', 1), '2024-02-29');
  eq(addDays('2026-03-29', 1), '2026-03-30', 'across DST');
  eq(startOfWeek('2026-12-10', 1), '2026-12-07'); // Thu -> Mon
  eq(startOfWeek('2026-12-10', 0), '2026-12-06'); // Thu -> Sun
  eq(endOfMonth('2026-02-10'), '2026-02-28');
  eq(addMonths('2026-01-31', 1), '2026-02-01');
  eq(parseISODate('2026-02-30'), null);
  eq(daysBetween('2026-01-01', '2026-12-31'), 364);
});

/* expenses */
const cats = [{ id: 'a', name: 'Food' }, { id: 'b', name: 'Travel' }];
const catsById = new Map(cats.map((c) => [c.id, c]));
const exps = [
  { id: '1', amountMinor: 1000, currency: 'USD', date: '2026-12-10', categoryId: 'a' },
  { id: '2', amountMinor: 500, currency: 'USD', date: '2026-12-09', categoryId: 'b' },
  { id: '3', amountMinor: 20000, currency: 'INR', date: '2026-12-10', categoryId: 'a' },
  { id: '4', amountMinor: 700, currency: 'USD', date: '2026-11-30', categoryId: 'a' },
];
test('validateExpense returns minor units and field errors', () => {
  const r = validateExpense({ amount: '9.99', currency: 'usd', date: '2026-12-01', categoryId: 'a', merchant: ' Cafe ' }, { categoryIds: ['a'] });
  ok(r.ok);
  eq(r.value.amountMinor, 999);
  eq(r.value.currency, 'USD');
  eq(r.value.merchant, 'Cafe');
  const bad = validateExpense({ amount: 'x', currency: 'USD', date: '2026-13-01', categoryId: 'zz' }, { categoryIds: ['a'] });
  eq(Object.keys(bad.errors).sort(), ['amount', 'categoryId', 'date']);
});
test('summaries never mix currencies', () => {
  const s = summarizeExpenses(exps, catsById);
  eq(s.map((g) => [g.currency, g.total]), [['USD', 2200], ['INR', 20000]]);
  eq(s[0].categories.map((c) => [c.name, c.total]), [['Food', 1700], ['Travel', 500]]);
  const pt = periodTotals(exps, '2026-12-10', 1);
  eq(pt.today.get('USD'), 1000);
  eq(pt.today.get('INR'), 20000);
  eq(pt.week.get('USD'), 1500);
  eq(pt.month.get('USD'), 1500, 'Nov 30 excluded from December');
});
test('filters by range, category, currency', () => {
  eq(filterExpenses(exps, { from: '2026-12-01', to: '2026-12-31', categoryIds: ['a'] }).map((e) => e.id), ['1', '3']);
  eq(filterExpenses(exps, { currency: 'INR' }).map((e) => e.id), ['3']);
});
test('category names must be unique', () => {
  ok(validateCategoryName('food', cats));
  eq(validateCategoryName('Food', cats, 'a'), null);
  eq(validateCategoryName('Pets', cats), null);
});

/* habits */
const daily = { id: 'h', schedule: { type: 'daily' }, startDate: '2026-12-01' };
const mwf = { id: 'm', schedule: { type: 'weekdays', days: [1, 3, 5] }, startDate: '2026-11-01' };
test('streak ignores an unfinished today and unscheduled days', () => {
  const done = new Set(['2026-12-07', '2026-12-08', '2026-12-09']);
  eq(currentStreak(daily, done, '2026-12-10'), 3);
  done.add('2026-12-10');
  eq(currentStreak(daily, done, '2026-12-10'), 4);
  // Mon/Wed/Fri: done Fri 4, Mon 7, Wed 9; today Thu 10 (unscheduled)
  eq(currentStreak(mwf, new Set(['2026-12-04', '2026-12-07', '2026-12-09']), '2026-12-10'), 3);
  eq(currentStreak(mwf, new Set(['2026-12-04', '2026-12-09']), '2026-12-10'), 1, 'missed Monday breaks it');
});
test('longest streak and completion rate', () => {
  const done = new Set(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-05', '2026-12-06']);
  eq(longestStreak(daily, done, '2026-12-10'), 3);
  const r = completionRate(daily, done, '2026-12-01', '2026-12-10', '2026-12-10');
  eq([r.scheduled, r.completed], [9, 5], 'today excluded while not done');
  ok(!isScheduled(daily, '2026-11-30'), 'before start date');
  ok(isScheduled(mwf, '2026-12-09') && !isScheduled(mwf, '2026-12-10'));
});
test('validateHabit requires days for weekday schedules', () => {
  ok(!validateHabit({ name: 'Run', scheduleType: 'weekdays', days: [], startDate: '2026-12-01' }).ok);
  eq(validateHabit({ name: 'Run', scheduleType: 'weekdays', days: ['3', '1'], startDate: '2026-12-01' }).value.schedule, { type: 'weekdays', days: [1, 3] });
});

/* workouts */
test('validateWorkout allows mixed measurements and flags bad ones', () => {
  const r = validateWorkout({ date: '2026-12-01', type: 'Strength', durationMin: '45', exercises: [
    { name: 'Squat', sets: '3', reps: '5', weight: '100', weightUnit: 'kg' },
    { name: 'Row', distance: '2', distanceUnit: 'km' },
    { name: '', sets: '', reps: '', weight: '', distance: '', metricLabel: '', metricValue: '' },
  ] });
  ok(r.ok, JSON.stringify(r.errors));
  eq(r.value.exercises.length, 2, 'blank row dropped');
  eq(r.value.exercises[1].distance, 2);
  const bad = validateWorkout({ date: '2026-12-01', type: '', durationMin: '0', exercises: [{ name: 'X', sets: '2.5', metricLabel: 'Cal' }] });
  eq(Object.keys(bad.errors).sort(), ['durationMin', 'ex-0-metricValue', 'ex-0-sets', 'type']);
});
const ws = [
  { id: 'w1', date: '2026-12-08', type: 'Running', durationMin: 30, exercises: [{ name: 'Run', distance: 5, distanceUnit: 'km' }] },
  { id: 'w2', date: '2026-12-09', type: 'Strength', durationMin: 60, exercises: [{ name: 'Squat', sets: 3, reps: 5, weight: 100, weightUnit: 'kg' }, { name: 'Squat', sets: 1, reps: 5, weight: 225, weightUnit: 'lb' }] },
  { id: 'w3', date: '2026-12-09', type: 'Running', durationMin: 20, exercises: [{ name: 'run', distance: 3, distanceUnit: 'mi' }] },
];
test('workout summary keeps units separate', () => {
  const s = summarizeWorkouts(ws);
  eq([s.count, s.minutes, s.activeDays], [3, 110, 2]);
  eq(s.byType.map((t) => [t.type, t.count, t.minutes]), [['Strength', 1, 60], ['Running', 2, 50]]);
  eq(s.distance, { km: 5, mi: 3 });
  eq(s.volume, { kg: 1500, lb: 1125 });
  const b = exerciseBests(ws).find((x) => x.name.toLowerCase() === 'squat');
  eq([b.weight.kg.value, b.weight.lb.value], [100, 225]);
  ok(describeExercise(ws[1].exercises[0]).includes('3 × 5'));
});

/* todos */
test('todo status, sort and filters', () => {
  const t = '2026-12-10';
  const list = [
    { id: 'a', title: 'later', dueDate: '2026-12-20', done: false, priority: 'low' },
    { id: 'b', title: 'late', dueDate: '2026-12-01', done: false },
    { id: 'c', title: 'today hi', dueDate: t, done: false, priority: 'high' },
    { id: 'd', title: 'none', dueDate: null, done: false },
    { id: 'e', title: 'done', dueDate: '2026-12-01', done: true, completedAt: '2026-12-02T10:00:00Z' },
  ];
  eq(list.map((x) => todoStatus(x, t)), ['upcoming', 'overdue', 'today', 'nodate', 'done']);
  eq(sortTodos(list, t).map((x) => x.id), ['b', 'c', 'a', 'd', 'e']);
  eq(filterTodos(list, { status: 'pending', due: 'overdue' }, t).map((x) => x.id), ['b']);
  eq(filterTodos(list, { status: 'completed', due: 'any' }, t).map((x) => x.id), ['e']);
  eq(filterTodos(list, { status: 'all', due: 'nodate' }, t).map((x) => x.id), ['d']);
  ok(!validateTodo({ title: '  ' }).ok && validateTodo({ title: 'x', dueDate: '' }).value.dueDate === null);
});

/* reports */
test('report ranges', () => {
  eq(resolveRange({ period: 'week', anchor: '2026-12-10' }, 1).range, { from: '2026-12-07', to: '2026-12-13' });
  eq(resolveRange({ period: 'month', anchor: '2026-02-14' }).range, { from: '2026-02-01', to: '2026-02-28' });
  ok(!resolveRange({ period: 'custom', from: '2026-12-10', to: '2026-12-01' }).ok);
  eq(shiftAnchor('month', '2026-01-31', 1), '2026-02-01');
});
test('expense report respects range, category and currency filters', () => {
  const m = buildExpenseReport(exps, cats, { range: { from: '2026-12-01', to: '2026-12-31' }, categoryIds: ['a'], currency: 'USD' });
  eq(m.groups.length, 1);
  eq([m.groups[0].currency, m.groups[0].total, m.items.length, m.days], ['USD', 1000, 1, 31]);
});
test('workout report filters by type and range', () => {
  const m = buildWorkoutReport(ws, { range: { from: '2026-12-09', to: '2026-12-09' }, type: 'Running' });
  eq([m.summary.count, m.summary.minutes], [1, 20]);
});

/* backup */
test('backup round-trip and validation', () => {
  const state = { settings: { currency: 'USD' }, expenses: exps, categories: cats, habits: [{ id: 'h', name: 'Read', schedule: { type: 'daily' }, startDate: '2026-12-01' }], habitLogs: [{ id: 'h|2026-12-01', habitId: 'h', date: '2026-12-01' }], workouts: ws, todos: [{ id: 't', title: 'x', dueDate: null }] };
  const r = parseBackup(JSON.stringify(makeBackup(state)));
  ok(r.ok, r.error);
  eq(r.counts, { expenses: 4, categories: 2, habits: 1, habitLogs: 1, workouts: 3, todos: 1 });
  ok(!parseBackup('not json').ok);
  ok(!parseBackup('{"app":"other"}').ok);
  const broken = makeBackup(state);
  broken.data.expenses[0].amountMinor = -1;
  ok(!parseBackup(JSON.stringify(broken)).ok);
  const orphan = makeBackup({ ...state, categories: [cats[1]] });
  ok(!parseBackup(JSON.stringify(orphan)).ok, 'orphaned categories rejected');
});

/* render */
const failed = results.filter((r) => !r.ok);
const out = document.getElementById('results');
out.innerHTML = '';
const summary = document.createElement('h2');
summary.id = 'summary';
summary.textContent = `${results.length - failed.length}/${results.length} passed${failed.length ? ` — ${failed.length} FAILED` : ''}`;
summary.className = failed.length ? 'fail' : 'pass';
out.append(summary);
for (const r of results) {
  const li = document.createElement('li');
  li.className = r.ok ? 'pass' : 'fail';
  li.textContent = `${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok ? '' : ' — ' + r.msg}`;
  out.append(li);
}
window.__testResults = { total: results.length, failed: failed.length, results };
