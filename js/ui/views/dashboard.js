import { h, icon } from '../dom.js';
import { card, moneyLines, emptyState } from '../components.js';
import { today, formatDate, formatMinutes, startOfWeek, addDays } from '../../core/dates.js';
import { isScheduled, logsByHabit, currentStreak } from '../../core/habits.js';
import { periodTotals } from '../../core/expenses.js';
import { sortTodos, todoStatus } from '../../core/todos.js';
import { sortWorkouts, summarizeWorkouts } from '../../core/workouts.js';
import { openExpenseForm } from './expenses.js';
import { openWorkoutForm, workoutItem } from './workouts.js';
import { openTodoForm, todoItem } from './todos.js';
import { openHabitForm, dayToggle } from './habits.js';

export const title = 'Dashboard';

export function render({ store }) {
  const s = store.state;
  const t = today();
  const ws = s.settings.weekStart;
  const pref = s.settings.currency;
  const logs = logsByHabit(s.habitLogs);

  // Habits due today
  const dueHabits = s.habits.filter((x) => !x.archived && isScheduled(x, t)).sort((a, b) => a.name.localeCompare(b.name));
  const doneCount = dueHabits.filter((x) => logs.get(x.id)?.has(t)).length;
  const habitsBody = dueHabits.length
    ? h('ul', { class: 'rows compact' }, dueHabits.map((x) => {
        const done = logs.get(x.id) || new Set();
        const streak = currentStreak(x, done, t);
        return h('li', { class: 'row' },
          dayToggle(store, x, t, done.has(t), { label: '' }),
          h('span', { class: 'row-main static' }, h('span', { class: `row-title${done.has(t) ? ' is-done' : ''}` }, x.name),
            h('span', { class: 'row-sub' }, streak ? `${streak}-day streak` : 'Start a streak today')));
      }))
    : emptyState({
        iconName: 'check-circle',
        title: s.habits.some((x) => !x.archived) ? 'No habits scheduled today' : 'No habits yet',
        action: !s.habits.some((x) => !x.archived) && h('button', { type: 'button', class: 'btn btn-sm', onclick: () => openHabitForm(store) }, icon('plus'), 'New habit'),
      });

  // To-dos: overdue + today first, then the next few
  const pending = sortTodos(s.todos.filter((x) => !x.done), t);
  const urgent = pending.filter((x) => ['overdue', 'today'].includes(todoStatus(x, t)));
  const shown = pending.slice(0, Math.max(5, urgent.length));
  const todosBody = shown.length
    ? h('ul', { class: 'rows compact' }, shown.map((x) => todoItem(store, x, t)))
    : emptyState({ iconName: 'list', title: s.todos.length ? 'All caught up!' : 'No tasks yet' });

  // Spending
  const pt = periodTotals(s.expenses, t, ws);
  const spendBody = h('div', { class: 'spend-grid' },
    h('div', null, h('p', { class: 'stat-label' }, 'Today'), moneyLines(pt.today, pref, { empty: '—' })),
    h('div', null, h('p', { class: 'stat-label' }, 'This week'), moneyLines(pt.week, pref, { empty: '—' })),
    h('div', null, h('p', { class: 'stat-label' }, 'This month'), moneyLines(pt.month, pref, { empty: '—' })));

  // Workouts
  const recent = sortWorkouts(s.workouts).slice(0, 3);
  const wk = summarizeWorkouts(s.workouts.filter((w) => w.date >= startOfWeek(t, ws) && w.date <= addDays(startOfWeek(t, ws), 6)));
  const workoutBody = recent.length
    ? h('div', null, h('p', { class: 'muted' }, `This week: ${wk.count} workout${wk.count === 1 ? '' : 's'} · ${formatMinutes(wk.minutes) || '0 min'}`),
        h('ul', { class: 'rows compact' }, recent.map((w) => workoutItem(store, w, t))))
    : emptyState({ iconName: 'dumbbell', title: 'No workouts yet' });

  const more = (href, label) => h('a', { class: 'link-more', href }, label, icon('chevron-right'));

  return h('div', { class: 'page' },
    h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Today'), h('p', { class: 'muted' }, formatDate(t, 'long')))),
    h('div', { class: 'quick-actions', role: 'group', 'aria-label': 'Quick add' },
      h('button', { type: 'button', class: 'qa', onclick: () => openExpenseForm(store) }, icon('wallet'), 'Expense'),
      h('button', { type: 'button', class: 'qa', onclick: () => openWorkoutForm(store) }, icon('dumbbell'), 'Workout'),
      h('button', { type: 'button', class: 'qa', onclick: () => openTodoForm(store) }, icon('list'), 'Task'),
      h('button', { type: 'button', class: 'qa', onclick: () => openHabitForm(store) }, icon('check-circle'), 'Habit')),
    h('div', { class: 'dash-grid' },
      card(dueHabits.length ? `Habits · ${doneCount}/${dueHabits.length} done` : 'Habits', habitsBody, { action: more('#/habits', 'All habits') }),
      card(urgent.length ? `To-do · ${urgent.length} due` : 'To-do', todosBody, { action: more('#/todos', `${pending.length} pending`) }),
      card('Spending', spendBody, { action: more('#/expenses', 'Expenses') }),
      card('Recent workouts', workoutBody, { action: more('#/workouts', 'Workouts') })));
}
