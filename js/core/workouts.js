import { isValidDate, addDays, today, startOfWeek } from './dates.js';
import { str, parseNum, result } from './validate.js';

export const WORKOUT_TYPES = [
  'Strength', 'Running', 'Walking', 'Cycling', 'Swimming', 'Yoga', 'HIIT', 'Sports', 'Stretching', 'Hiking', 'Other',
];
export const WEIGHT_UNITS = ['kg', 'lb'];
export const DISTANCE_UNITS = ['km', 'mi', 'm'];

const DISTANCE_MAX = { km: 1000, mi: 650, m: 100000 };

/**
 * input: { date, type, durationMin, notes, exercises: [{ name, sets, reps, weight, weightUnit,
 *          distance, distanceUnit, metricLabel, metricValue, metricUnit }] } (raw strings)
 * Exercise measurements are all optional — workouts don't share one shape.
 * Errors for exercise fields are keyed "ex-<index>-<field>".
 */
export function validateWorkout(input) {
  const errors = {};
  const date = str(input.date);
  if (!isValidDate(date)) errors.date = 'Enter a valid date.';
  else if (date > addDays(today(), 1)) errors.date = 'Workouts can’t be logged for future dates.';
  const type = str(input.type);
  if (!type) errors.type = 'Enter a workout type.';
  else if (type.length > 40) errors.type = 'Keep the type under 40 characters.';
  const dur = parseNum(input.durationMin, { label: 'Duration', integer: true, min: 1, max: 1440, required: true });
  if (!dur.ok) errors.durationMin = dur.error;
  const notes = str(input.notes);
  if (notes.length > 2000) errors.notes = 'Keep notes under 2000 characters.';

  const exercises = [];
  (input.exercises || []).forEach((raw, i) => {
    const k = (f) => `ex-${i}-${f}`;
    const vals = [raw.name, raw.sets, raw.reps, raw.weight, raw.distance, raw.metricLabel, raw.metricValue].map(str);
    if (vals.every((v) => !v)) return; // ignore a completely blank row
    const ex = { name: str(raw.name) };
    if (!ex.name) errors[k('name')] = 'Name this exercise.';
    else if (ex.name.length > 60) errors[k('name')] = 'Keep the name under 60 characters.';
    const fields = [
      ['sets', { label: 'Sets', integer: true, min: 1, max: 100 }],
      ['reps', { label: 'Reps', integer: true, min: 1, max: 10000 }],
      ['weight', { label: 'Weight', min: 0, max: 2000 }],
    ];
    for (const [f, opts] of fields) {
      const r = parseNum(raw[f], opts);
      if (!r.ok) errors[k(f)] = r.error;
      else ex[f] = r.value;
    }
    ex.weightUnit = WEIGHT_UNITS.includes(raw.weightUnit) ? raw.weightUnit : 'kg';
    ex.distanceUnit = DISTANCE_UNITS.includes(raw.distanceUnit) ? raw.distanceUnit : 'km';
    const dist = parseNum(raw.distance, { label: 'Distance', max: DISTANCE_MAX[ex.distanceUnit] });
    if (!dist.ok) errors[k('distance')] = dist.error;
    else if (dist.value === 0) errors[k('distance')] = 'Distance must be greater than 0.';
    else ex.distance = dist.value;
    ex.metricLabel = str(raw.metricLabel);
    ex.metricUnit = str(raw.metricUnit).slice(0, 12);
    const mv = parseNum(raw.metricValue, { label: 'Value', max: 1e7 });
    if (!mv.ok) errors[k('metricValue')] = mv.error;
    else ex.metricValue = mv.value;
    if (ex.metricLabel && ex.metricValue == null) errors[k('metricValue')] = 'Enter a value for this measurement.';
    if (!ex.metricLabel && ex.metricValue != null) errors[k('metricLabel')] = 'Name this measurement (e.g. Calories).';
    if (ex.metricLabel.length > 30) errors[k('metricLabel')] = 'Keep this under 30 characters.';
    exercises.push(ex);
  });

  return result(errors, { date, type, durationMin: dur.value, notes, exercises });
}

const n1 = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
export const fmtNum = (v) => n1.format(v);

export function describeExercise(ex) {
  let load = '';
  if (ex.sets && ex.reps) load = `${ex.sets} × ${ex.reps}`;
  else if (ex.sets) load = `${ex.sets} sets`;
  else if (ex.reps) load = `${ex.reps} reps`;
  if (ex.weight != null) load += `${load ? ' @ ' : ''}${fmtNum(ex.weight)} ${ex.weightUnit}`;
  const parts = [load,
    ex.distance != null && `${fmtNum(ex.distance)} ${ex.distanceUnit}`,
    ex.metricLabel && `${ex.metricLabel} ${fmtNum(ex.metricValue)}${ex.metricUnit ? ' ' + ex.metricUnit : ''}`,
  ].filter(Boolean);
  return parts.length ? `${ex.name} — ${parts.join(' · ')}` : ex.name;
}

/** Strength volume for one exercise = sets × reps × weight (sets default 1). */
export const exerciseVolume = (ex) => (ex.reps && ex.weight ? (ex.sets || 1) * ex.reps * ex.weight : 0);

export function summarizeWorkouts(list) {
  const byType = new Map();
  const days = new Set();
  const distance = {}, volume = {};
  let minutes = 0, sets = 0, exercises = 0;
  for (const w of list) {
    minutes += w.durationMin;
    days.add(w.date);
    const t = byType.get(w.type) || { type: w.type, count: 0, minutes: 0 };
    t.count++;
    t.minutes += w.durationMin;
    byType.set(w.type, t);
    for (const ex of w.exercises || []) {
      exercises++;
      sets += ex.sets || 0;
      if (ex.distance != null) distance[ex.distanceUnit] = (distance[ex.distanceUnit] || 0) + ex.distance;
      const v = exerciseVolume(ex);
      if (v) volume[ex.weightUnit] = (volume[ex.weightUnit] || 0) + v;
    }
  }
  return {
    count: list.length,
    minutes,
    activeDays: days.size,
    avgMinutes: list.length ? minutes / list.length : 0,
    byType: [...byType.values()]
      .map((t) => ({ ...t, share: minutes ? t.minutes / minutes : 0 }))
      .sort((a, b) => b.minutes - a.minutes),
    distance,
    volume,
    sets,
    exercises,
  };
}

/** Minutes per week for the last `weeks` weeks (oldest first). */
export function weeklyMinutes(list, todayIso, weekStart, weeks = 8) {
  const thisWeek = startOfWeek(todayIso, weekStart);
  const out = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const from = addDays(thisWeek, -7 * i), to = addDays(from, 6);
    const ws = list.filter((w) => w.date >= from && w.date <= to);
    out.push({ from, to, minutes: ws.reduce((s, w) => s + w.durationMin, 0), count: ws.length });
  }
  return out;
}

/** Best results per exercise name + unit (units are never mixed). */
export function exerciseBests(list) {
  const m = new Map();
  for (const w of list) {
    for (const ex of w.exercises || []) {
      const key = ex.name.toLowerCase();
      const b = m.get(key) || { name: ex.name, sessions: 0, lastDate: '', weight: {}, distance: {}, reps: null };
      b.sessions++;
      if (w.date > b.lastDate) b.lastDate = w.date;
      if (ex.weight != null && (b.weight[ex.weightUnit]?.value ?? -1) < ex.weight) {
        b.weight[ex.weightUnit] = { value: ex.weight, date: w.date };
      }
      if (ex.distance != null && (b.distance[ex.distanceUnit]?.value ?? -1) < ex.distance) {
        b.distance[ex.distanceUnit] = { value: ex.distance, date: w.date };
      }
      if (ex.reps != null && (b.reps?.value ?? -1) < ex.reps) b.reps = { value: ex.reps, date: w.date };
      m.set(key, b);
    }
  }
  return [...m.values()].sort((a, b) => b.lastDate.localeCompare(a.lastDate) || b.sessions - a.sessions);
}

export const sortWorkouts = (list) =>
  [...list].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''));
