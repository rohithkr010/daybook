import { h, icon, nextId } from '../dom.js';
import { pageHeader, card, emptyState, confirmDialog, formDialog, field, toast, fab, iconButton, stat, barList } from '../components.js';
import { today, addDays, formatDate, formatMinutes, relativeDay, startOfWeek } from '../../core/dates.js';
import {
  validateWorkout, describeExercise, summarizeWorkouts, weeklyMinutes, exerciseBests, sortWorkouts, fmtNum,
  WORKOUT_TYPES, WEIGHT_UNITS, DISTANCE_UNITS,
} from '../../core/workouts.js';
import { uid, nowIso } from '../../core/validate.js';

export const title = 'Workouts';
const view = { type: '', range: '90d', limit: 30 };

export const workoutTypes = (s) => [...new Set([...WORKOUT_TYPES, ...s.workouts.map((w) => w.type)])];

function exerciseRow(ex, settings, onRemove) {
  const key = nextId('ex');
  const f = (label, name, value, attrs = {}) => field({ label, name: `${key}-${name}`, value: value ?? '', attrs: { inputmode: 'decimal', autocomplete: 'off', ...attrs }, cls: 'field-sm' });
  const unit = (label, name, value, units) => field({ label, name: `${key}-${name}`, type: 'select', value, options: units.map((u) => ({ value: u, label: u })), cls: 'field-sm' });
  const row = h('fieldset', { class: 'exercise', dataset: { key } },
    h('legend', { class: 'sr-only' }, 'Exercise'),
    h('div', { class: 'exercise-head' },
      field({ label: 'Exercise', name: `${key}-name`, value: ex.name ?? '', attrs: { maxlength: 60, autocomplete: 'off', list: 'exercise-list', placeholder: 'e.g. Squat, Run' } }),
      iconButton('trash', 'Remove exercise', () => { row.remove(); onRemove(); })),
    h('div', { class: 'exercise-grid' },
      f('Sets', 'sets', ex.sets, { inputmode: 'numeric' }),
      f('Reps', 'reps', ex.reps, { inputmode: 'numeric' }),
      f('Weight', 'weight', ex.weight),
      unit('Unit', 'weightUnit', ex.weightUnit || settings.weightUnit, WEIGHT_UNITS),
      f('Distance', 'distance', ex.distance),
      unit('Unit', 'distanceUnit', ex.distanceUnit || settings.distanceUnit, DISTANCE_UNITS)),
    h('details', { class: 'more', open: !!ex.metricLabel },
      h('summary', null, 'Other measurement'),
      h('div', { class: 'exercise-grid' },
        f('Measurement', 'metricLabel', ex.metricLabel, { inputmode: 'text', placeholder: 'e.g. Calories, Laps', maxlength: 30 }),
        f('Value', 'metricValue', ex.metricValue),
        f('Unit', 'metricUnit', ex.metricUnit, { inputmode: 'text', placeholder: 'kcal', maxlength: 12 }))));
  return row;
}

export function openWorkoutForm(store, existing) {
  const s = store.state;
  const types = workoutTypes(s);
  const exNames = [...new Set(s.workouts.flatMap((w) => (w.exercises || []).map((e) => e.name)))].sort();
  let list;
  return formDialog({
    title: existing ? 'Edit workout' : 'Log workout',
    wide: true,
    build(body) {
      list = h('div', { class: 'exercise-list' });
      const empty = h('p', { class: 'muted small' }, 'Optional: add exercises with whichever measurements apply — sets, reps, weight, distance, or anything else.');
      const sync = () => (empty.hidden = list.children.length > 0);
      for (const ex of existing?.exercises || []) list.append(exerciseRow(ex, s.settings, sync));
      sync();
      body.append(
        h('div', { class: 'grid-3' },
          field({ label: 'Date', name: 'date', type: 'date', value: existing?.date || today(), required: true }),
          field({ label: 'Type', name: 'type', value: existing?.type || '', required: true, attrs: { list: 'type-list', maxlength: 40, autofocus: true, placeholder: 'e.g. Running', autocomplete: 'off' } }),
          field({ label: 'Duration (minutes)', name: 'durationMin', value: existing?.durationMin ?? '', required: true, attrs: { inputmode: 'numeric', autocomplete: 'off', placeholder: '45' } })),
        h('datalist', { id: 'type-list' }, types.map((t) => h('option', { value: t }))),
        h('datalist', { id: 'exercise-list' }, exNames.map((t) => h('option', { value: t }))),
        h('h3', { class: 'subhead' }, 'Exercises'),
        empty,
        list,
        h('button', { type: 'button', class: 'btn btn-sm', onclick: () => {
          const row = exerciseRow({}, s.settings, sync);
          list.append(row);
          sync();
          row.querySelector('input').focus();
        } }, icon('plus'), 'Add exercise'),
        field({ label: 'Notes', name: 'notes', type: 'textarea', value: existing?.notes || '', attrs: { maxlength: 2000 } }));
    },
    async onSubmit(fd, form) {
      const rows = [...list.querySelectorAll('.exercise')];
      const keys = rows.map((r) => r.dataset.key);
      const fields = ['name', 'sets', 'reps', 'weight', 'weightUnit', 'distance', 'distanceUnit', 'metricLabel', 'metricValue', 'metricUnit'];
      const exercises = keys.map((k) => Object.fromEntries(fields.map((f) => [f, fd.get(`${k}-${f}`)])));
      const r = validateWorkout({ date: fd.get('date'), type: fd.get('type'), durationMin: fd.get('durationMin'), notes: fd.get('notes'), exercises });
      if (!r.ok) {
        // map "ex-<index>-<field>" back to this form's field names; open details holding errors
        const errors = {};
        for (const [k, v] of Object.entries(r.errors)) {
          const m = k.match(/^ex-(\d+)-(\w+)$/);
          if (m) {
            errors[`${keys[m[1]]}-${m[2]}`] = v;
            if (m[2].startsWith('metric')) rows[m[1]].querySelector('details').open = true;
          } else errors[k] = v;
        }
        return { errors };
      }
      const now = nowIso();
      const rec = existing ? { ...existing, ...r.value, updatedAt: now } : { id: uid(), ...r.value, createdAt: now, updatedAt: now };
      await store.upsert('workouts', rec);
      toast(existing ? 'Workout updated' : 'Workout logged', { type: 'success' });
    },
  });
}

export async function deleteWorkout(store, w) {
  if (!(await confirmDialog({ title: 'Delete workout?', message: `${w.type} on ${formatDate(w.date)} (${formatMinutes(w.durationMin)}) will be deleted.`, confirmLabel: 'Delete', danger: true }))) return;
  await store.remove('workouts', w.id);
  toast('Workout deleted', { actionLabel: 'Undo', onAction: () => store.upsert('workouts', w) });
}

export function workoutItem(store, w, t = today()) {
  return h('li', { class: 'row row-top' },
    h('button', { type: 'button', class: 'row-main', onclick: () => openWorkoutForm(store, w), 'aria-label': `Edit ${w.type} on ${formatDate(w.date)}` },
      h('span', { class: 'row-title' }, w.type, h('span', { class: 'muted' }, ' · ', formatMinutes(w.durationMin))),
      h('span', { class: 'row-sub' }, relativeDay(w.date, t)),
      (w.exercises || []).length > 0 && h('ul', { class: 'ex-list' }, w.exercises.map((e) => h('li', null, describeExercise(e)))),
      w.notes && h('span', { class: 'row-note' }, w.notes)),
    iconButton('trash', 'Delete workout', () => deleteWorkout(store, w)));
}

export function render({ store, rerender }) {
  const s = store.state;
  const t = today();
  const ws = s.settings.weekStart;
  const add = () => openWorkoutForm(store);

  if (!s.workouts.length) {
    return h('div', { class: 'page' },
      pageHeader('Workouts', h('button', { type: 'button', class: 'btn btn-primary hide-mobile', onclick: add }, icon('plus'), 'Log workout')),
      emptyState({ iconName: 'dumbbell', title: 'No workouts logged yet', text: 'Log a workout with its type and duration. Add exercises only when you want the detail.', action: h('button', { type: 'button', class: 'btn btn-primary', onclick: add }, icon('plus'), 'Log workout') }),
      fab('Log workout', add));
  }

  const thisWeekFrom = startOfWeek(t, ws);
  const thisWeek = summarizeWorkouts(s.workouts.filter((w) => w.date >= thisWeekFrom && w.date <= t));
  const lastWeek = summarizeWorkouts(s.workouts.filter((w) => w.date >= addDays(thisWeekFrom, -7) && w.date < thisWeekFrom));
  const weekly = weeklyMinutes(s.workouts, t, ws, 8);
  const maxW = Math.max(...weekly.map((w) => w.minutes), 1);
  const bests = exerciseBests(s.workouts).slice(0, 8);

  const chart = h('ol', { class: 'col-chart', 'aria-label': 'Minutes per week, last 8 weeks' },
    weekly.map((w) => h('li', null,
      h('span', { class: 'col-value' }, w.minutes ? `${w.minutes}` : '0'),
      h('span', { class: 'col-bar', style: `height:${Math.max(2, (w.minutes / maxW) * 100)}%`, 'aria-hidden': 'true' }),
      h('span', { class: 'col-label' }, formatDate(w.from, 'short')),
      h('span', { class: 'sr-only' }, ` week: ${w.minutes} minutes, ${w.count} workouts`))));

  const types = [...new Set(s.workouts.map((w) => w.type))].sort();
  const from = view.range === 'all' ? '' : addDays(t, view.range === '30d' ? -29 : -89);
  const filtered = sortWorkouts(s.workouts.filter((w) => (!view.type || w.type === view.type) && (!from || w.date >= from)));
  const set = (k) => (e) => { view[k] = e.target.value; view.limit = 30; rerender(); };

  return h('div', { class: 'page' },
    pageHeader('Workouts', h('button', { type: 'button', class: 'btn btn-primary hide-mobile', onclick: add }, icon('plus'), 'Log workout')),
    h('section', { class: 'stat-row', 'aria-label': 'This week' },
      stat('Workouts this week', `${thisWeek.count}`, `Last week: ${lastWeek.count}`),
      stat('Time this week', formatMinutes(thisWeek.minutes) || '0 min', `Last week: ${formatMinutes(lastWeek.minutes) || '0 min'}`),
      stat('Active days', `${thisWeek.activeDays}`, `Last week: ${lastWeek.activeDays}`)),
    h('div', { class: 'grid-cards' },
      card('Minutes per week', chart),
      card('Personal bests', bests.length
        ? h('ul', { class: 'rows compact' }, bests.map((b) => h('li', { class: 'row' }, h('span', { class: 'row-main static' },
            h('span', { class: 'row-title' }, b.name),
            h('span', { class: 'row-sub' }, [
              ...Object.entries(b.weight).map(([u, v]) => `Heaviest ${fmtNum(v.value)} ${u}`),
              ...Object.entries(b.distance).map(([u, v]) => `Longest ${fmtNum(v.value)} ${u}`),
              b.reps && `Most reps ${b.reps.value}`,
              `${b.sessions} session${b.sessions === 1 ? '' : 's'}`,
            ].filter(Boolean).join(' · '))))))
        : h('p', { class: 'muted' }, 'Add exercises to your workouts to track personal bests.')),
      card('Activity mix (last 90 days)', (() => {
        const sum = summarizeWorkouts(s.workouts.filter((w) => w.date >= addDays(t, -89)));
        return sum.count ? barList(sum.byType.map((x) => ({ label: x.type, value: x.minutes, display: `${formatMinutes(x.minutes)} · ${x.count}×` })), { label: 'Minutes by activity' }) : h('p', { class: 'muted' }, 'No workouts in the last 90 days.');
      })())),
    h('div', { class: 'section-head' }, h('h2', null, 'History'),
      h('div', { class: 'filters inline' },
        h('div', { class: 'field' }, h('label', { for: 'wf-type' }, 'Type'),
          h('select', { id: 'wf-type', value: view.type, onchange: set('type'), dataset: { fk: 'wf-type' } }, h('option', { value: '' }, 'All types'), types.map((x) => h('option', { value: x }, x)))),
        h('div', { class: 'field' }, h('label', { for: 'wf-range' }, 'Period'),
          h('select', { id: 'wf-range', value: view.range, onchange: set('range'), dataset: { fk: 'wf-range' } }, h('option', { value: '30d' }, 'Last 30 days'), h('option', { value: '90d' }, 'Last 90 days'), h('option', { value: 'all' }, 'All time'))))),
    filtered.length
      ? h('ul', { class: 'rows card' }, filtered.slice(0, view.limit).map((w) => workoutItem(store, w, t)))
      : emptyState({ iconName: 'search', title: 'No workouts match', text: 'Try another type or a longer period.' }),
    filtered.length > view.limit && h('button', { type: 'button', class: 'btn btn-block', onclick: () => { view.limit += 50; rerender(); } }, `Show more (${filtered.length - view.limit} more)`),
    h('p', { class: 'muted small' }, 'Daily, weekly, monthly and custom reports (with PDF export) are in ', h('a', { href: '#/reports' }, 'Reports'), '.'),
    fab('Log workout', add));
}
