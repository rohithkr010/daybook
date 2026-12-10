import { isValidDate, addDays, weekday, today, weekdayNames, orderedWeekdays } from './dates.js';
import { str, result } from './validate.js';

/** schedule: { type: 'daily' } | { type: 'weekdays', days: number[] (0 = Sunday) } */
export function validateHabit(input) {
  const errors = {};
  const name = str(input.name);
  if (!name) errors.name = 'Enter a habit name.';
  else if (name.length > 80) errors.name = 'Keep the name under 80 characters.';
  let schedule;
  if (input.scheduleType === 'weekdays') {
    const days = [...new Set((input.days || []).map(Number))].filter((d) => d >= 0 && d <= 6).sort();
    if (!days.length) errors.days = 'Pick at least one day.';
    schedule = { type: 'weekdays', days };
  } else schedule = { type: 'daily' };
  const startDate = str(input.startDate);
  if (!isValidDate(startDate)) errors.startDate = 'Enter a valid start date.';
  else if (startDate > today()) errors.startDate = 'Start date can’t be in the future.';
  return result(errors, { name, schedule, startDate });
}

export function isScheduled(habit, iso) {
  if (habit.startDate && iso < habit.startDate) return false;
  if (habit.schedule?.type === 'weekdays') return habit.schedule.days.includes(weekday(iso));
  return true;
}

export function describeSchedule(habit, weekStart = 1) {
  if (habit.schedule?.type !== 'weekdays') return 'Every day';
  const names = weekdayNames('short');
  const days = orderedWeekdays(weekStart).filter((d) => habit.schedule.days.includes(d));
  if (days.length === 7) return 'Every day';
  if (days.length === 5 && ![0, 6].some((d) => days.includes(d))) return 'Weekdays';
  if (days.length === 2 && days.includes(0) && days.includes(6)) return 'Weekends';
  return days.map((d) => names[d]).join(', ');
}

/** Build Map<habitId, Set<isoDate>> from completion logs. */
export function logsByHabit(logs) {
  const m = new Map();
  for (const l of logs) {
    if (!m.has(l.habitId)) m.set(l.habitId, new Set());
    m.get(l.habitId).add(l.date);
  }
  return m;
}

/**
 * Consecutive scheduled days completed, counting back from today.
 * Today being incomplete doesn't break the streak (the day isn't over yet).
 * Unscheduled days are skipped.
 */
export function currentStreak(habit, done, todayIso = today()) {
  let d = todayIso;
  if (isScheduled(habit, d) && !done.has(d)) d = addDays(d, -1);
  let streak = 0;
  for (let i = 0; i < 3700; i++) {
    if (habit.startDate && d < habit.startDate) break;
    if (isScheduled(habit, d)) {
      if (!done.has(d)) break;
      streak++;
    }
    d = addDays(d, -1);
  }
  return streak;
}

export function longestStreak(habit, done, todayIso = today()) {
  let best = 0, run = 0;
  let d = habit.startDate || todayIso;
  for (let i = 0; d <= todayIso && i < 3700; i++, d = addDays(d, 1)) {
    if (!isScheduled(habit, d)) continue;
    if (done.has(d)) best = Math.max(best, ++run);
    else if (d !== todayIso) run = 0;
  }
  return best;
}

/**
 * Completion rate over [from, to] counting only scheduled days on/after the
 * start date. Today counts only if it's already done.
 */
export function completionRate(habit, done, from, to, todayIso = today()) {
  let scheduled = 0, completed = 0;
  const end = to > todayIso ? todayIso : to;
  let d = habit.startDate && from < habit.startDate ? habit.startDate : from;
  for (let i = 0; d <= end && i < 3700; i++, d = addDays(d, 1)) {
    if (!isScheduled(habit, d)) continue;
    const isDone = done.has(d);
    if (d === todayIso && !isDone) continue;
    scheduled++;
    if (isDone) completed++;
  }
  return { scheduled, completed, rate: scheduled ? completed / scheduled : null };
}

export function habitStats(habit, done, todayIso = today()) {
  return {
    current: currentStreak(habit, done, todayIso),
    longest: longestStreak(habit, done, todayIso),
    last30: completionRate(habit, done, addDays(todayIso, -29), todayIso, todayIso),
    last90: completionRate(habit, done, addDays(todayIso, -89), todayIso, todayIso),
    total: [...done].filter((d) => d <= todayIso).length,
  };
}

export const logId = (habitId, date) => `${habitId}|${date}`;
