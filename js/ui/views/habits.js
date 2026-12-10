import { h, icon, nextId } from '../dom.js';
import { pageHeader, emptyState, confirmDialog, formDialog, field, toast, fab, iconButton, liveDialog, stat, pct } from '../components.js';
import { today, addDays, formatDate, weekdayNames, orderedWeekdays, startOfWeek, parseISODate } from '../../core/dates.js';
import { validateHabit, isScheduled, describeSchedule, logsByHabit, habitStats } from '../../core/habits.js';
import { uid, nowIso } from '../../core/validate.js';

export const title = 'Habits';
const view = { showArchived: false };

export function openHabitForm(store, existing) {
  const ws = store.state.settings.weekStart;
  const names = weekdayNames('long');
  const sched = existing?.schedule || { type: 'daily' };
  const gid = nextId('sched');
  return formDialog({
    title: existing ? 'Edit habit' : 'New habit',
    build(body) {
      const daysBox = h('fieldset', { class: 'fieldset', hidden: sched.type !== 'weekdays' },
        h('legend', null, 'On these days'),
        h('div', { class: 'check-row' }, orderedWeekdays(ws).map((d) =>
          h('label', { class: 'check-pill' }, h('input', { type: 'checkbox', name: 'days', value: String(d), checked: sched.type === 'weekdays' && sched.days.includes(d) }), names[d].slice(0, 3)))),
        h('p', { class: 'error', 'data-error-for': 'days' }));
      const onSched = (e) => { daysBox.hidden = e.target.value !== 'weekdays'; };
      body.append(
        field({ label: 'Habit', name: 'name', value: existing?.name || '', required: true, attrs: { maxlength: 80, autofocus: true, placeholder: 'e.g. Read 20 pages', autocomplete: 'off' } }),
        h('fieldset', { class: 'fieldset' }, h('legend', null, 'Schedule'),
          h('div', { class: 'check-row' },
            h('label', { class: 'check-pill' }, h('input', { type: 'radio', name: 'scheduleType', value: 'daily', checked: sched.type !== 'weekdays', onchange: onSched, id: gid }), 'Every day'),
            h('label', { class: 'check-pill' }, h('input', { type: 'radio', name: 'scheduleType', value: 'weekdays', checked: sched.type === 'weekdays', onchange: onSched }), 'Selected days'))),
        daysBox,
        field({ label: 'Tracking starts on', name: 'startDate', type: 'date', value: existing?.startDate || today(), attrs: { max: today() }, hint: 'Days before this aren’t counted in streaks or rates.' })
      );
    },
    async onSubmit(fd) {
      const r = validateHabit({ name: fd.get('name'), scheduleType: fd.get('scheduleType'), days: fd.getAll('days'), startDate: fd.get('startDate') });
      if (!r.ok) return { errors: r.errors };
      const now = nowIso();
      const rec = existing ? { ...existing, ...r.value, updatedAt: now } : { id: uid(), ...r.value, archived: false, createdAt: now, updatedAt: now };
      await store.upsert('habits', rec);
      toast(existing ? 'Habit updated' : 'Habit created', { type: 'success' });
    },
  });
}

async function toggle(store, habit, date, done) {
  try {
    await store.setHabitDone(habit.id, date, done);
  } catch (e) {
    toast(`Couldn’t save: ${e.message}`, { type: 'error' });
  }
}

/** A single day toggle (used on cards, dashboard and history). */
export function dayToggle(store, habit, date, done, { label, compact = false } = {}) {
  const t = today();
  const scheduled = isScheduled(habit, date);
  const future = date > t;
  const name = `${habit.name}, ${formatDate(date, 'weekday')}`;
  if (future || (!scheduled && !done)) {
    return h('span', { class: `day-cell off${compact ? ' compact' : ''}`, title: future ? 'Future day' : 'Not scheduled' }, label ?? '');
  }
  return h('button', {
    type: 'button',
    class: `day-cell${done ? ' done' : ''}${date === t ? ' is-today' : ''}${compact ? ' compact' : ''}`,
    'aria-pressed': String(done),
    'aria-label': `${name}: ${done ? 'done' : 'not done'}`,
    title: `${formatDate(date, 'weekday')} — ${done ? 'done (click to undo)' : 'mark done'}`,
    dataset: { fk: `hd-${habit.id}-${date}` },
    onclick: () => toggle(store, habit, date, !done),
  }, done ? icon('check') : (label ?? ''));
}

export function openHistory(store, habitId) {
  const ws = store.state.settings.weekStart;
  const names = weekdayNames('narrow');
  liveDialog({
    title: 'Habit history',
    store,
    scrollToEnd: true,
    render(done) {
      const s = store.state;
      const habit = s.habits.find((x) => x.id === habitId);
      if (!habit) {
        done();
        return h('div');
      }
      const doneSet = logsByHabit(s.habitLogs).get(habitId) || new Set();
      const t = today();
      const st = habitStats(habit, doneSet, t);
      const weeks = 12;
      const first = addDays(startOfWeek(t, ws), -7 * (weeks - 1));
      const rows = [];
      for (let w = 0; w < weeks; w++) {
        const ws0 = addDays(first, 7 * w);
        const cells = [];
        for (let d = 0; d < 7; d++) {
          const date = addDays(ws0, d);
          cells.push(h('td', null, dayToggle(store, habit, date, doneSet.has(date), { label: String(parseISODate(date).getDate()), compact: true })));
        }
        rows.push(h('tr', null, h('th', { scope: 'row', class: 'week-label' }, formatDate(ws0, 'short')), cells));
      }
      return h('div', null,
        h('p', { class: 'history-name' }, habit.name, h('span', { class: 'muted' }, ' · ', describeSchedule(habit, ws))),
        h('div', { class: 'stat-row' },
          stat('Current streak', `${st.current}`, st.current === 1 ? 'day' : 'days'),
          stat('Longest streak', `${st.longest}`, st.longest === 1 ? 'day' : 'days'),
          stat('Last 30 days', pct(st.last30.rate), `${st.last30.completed} of ${st.last30.scheduled} scheduled`),
          stat('Last 90 days', pct(st.last90.rate), `${st.last90.completed} of ${st.last90.scheduled} scheduled`)),
        h('p', { class: 'muted small' }, 'Tap any past scheduled day to mark it done or undo it.'),
        h('div', { class: 'table-scroll' },
          h('table', { class: 'habit-grid' },
            h('caption', { class: 'sr-only' }, `Last ${weeks} weeks for ${habit.name}`),
            h('thead', null, h('tr', null, h('th', { scope: 'col' }, h('span', { class: 'sr-only' }, 'Week of')), orderedWeekdays(ws).map((d) => h('th', { scope: 'col' }, names[d])))),
            h('tbody', null, rows))));
    },
  });
}

async function archive(store, habit, archived) {
  await store.upsert('habits', { ...habit, archived, updatedAt: nowIso() });
  toast(archived ? `“${habit.name}” archived` : `“${habit.name}” restored`, archived ? { actionLabel: 'Undo', onAction: () => store.upsert('habits', habit) } : {});
}

async function remove(store, habit) {
  const n = store.state.habitLogs.filter((l) => l.habitId === habit.id).length;
  const ok = await confirmDialog({
    title: 'Delete habit?',
    message: `“${habit.name}” and its ${n} completion${n === 1 ? '' : 's'} will be permanently deleted. To keep the history, archive it instead.`,
    confirmLabel: 'Delete',
    danger: true,
  });
  if (!ok) return;
  await store.deleteHabit(habit.id);
  toast('Habit deleted');
}

export function render({ store, rerender }) {
  const s = store.state;
  const t = today();
  const ws = s.settings.weekStart;
  const logs = logsByHabit(s.habitLogs);
  const active = s.habits.filter((x) => !x.archived).sort((a, b) => a.name.localeCompare(b.name));
  const archived = s.habits.filter((x) => x.archived).sort((a, b) => a.name.localeCompare(b.name));
  const add = () => openHabitForm(store);
  const days = Array.from({ length: 7 }, (_, i) => addDays(t, i - 6));
  const dn = weekdayNames('narrow');

  const habitCard = (habit) => {
    const done = logs.get(habit.id) || new Set();
    const st = habitStats(habit, done, t);
    return h('li', { class: `card habit-card${habit.archived ? ' archived' : ''}` },
      h('div', { class: 'habit-top' },
        h('div', null, h('h2', { class: 'habit-name' }, habit.name), h('p', { class: 'muted small' }, describeSchedule(habit, ws), habit.archived && ' · Archived')),
        h('div', { class: 'habit-stats' },
          h('span', { class: 'streak', title: 'Current streak' }, icon('flame'), `${st.current}`, h('span', { class: 'sr-only' }, ' day streak')),
          h('span', { class: 'muted small' }, `${pct(st.last30.rate)} · 30d`))),
      !habit.archived && h('div', { class: 'week-strip', role: 'group', 'aria-label': `Last 7 days for ${habit.name}` },
        days.map((d) => h('div', { class: 'week-day' }, h('span', { class: 'week-day-name', 'aria-hidden': 'true' }, dn[parseISODate(d).getDay()]), dayToggle(store, habit, d, done.has(d), { label: String(parseISODate(d).getDate()) })))),
      h('div', { class: 'card-actions' },
        h('button', { type: 'button', class: 'btn btn-sm', onclick: () => openHistory(store, habit.id) }, icon('calendar'), 'History'),
        h('button', { type: 'button', class: 'btn btn-sm', onclick: () => openHabitForm(store, habit) }, icon('edit'), 'Edit'),
        h('button', { type: 'button', class: 'btn btn-sm', onclick: () => archive(store, habit, !habit.archived) }, icon('archive'), habit.archived ? 'Unarchive' : 'Archive'),
        iconButton('trash', `Delete ${habit.name}`, () => remove(store, habit))));
  };

  return h('div', { class: 'page' },
    pageHeader('Habits', h('button', { type: 'button', class: 'btn btn-primary hide-mobile', onclick: add }, icon('plus'), 'New habit')),
    active.length
      ? h('ul', { class: 'grid-cards plain' }, active.map(habitCard))
      : emptyState({ iconName: 'check-circle', title: 'No habits yet', text: 'Create a habit, choose which days it applies, and tick it off each day.', action: h('button', { type: 'button', class: 'btn btn-primary', onclick: add }, icon('plus'), 'New habit') }),
    archived.length > 0 && h('div', { class: 'section' },
      h('button', { type: 'button', class: 'btn btn-ghost', 'aria-expanded': String(view.showArchived), dataset: { fk: 'show-arch' }, onclick: () => { view.showArchived = !view.showArchived; rerender(); } },
        icon(view.showArchived ? 'chevron-down' : 'chevron-right'), `Archived habits (${archived.length})`),
      view.showArchived && h('ul', { class: 'grid-cards plain' }, archived.map(habitCard))),
    fab('New habit', add));
}
