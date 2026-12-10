import { isValidDate, addDays } from './dates.js';
import { str, result } from './validate.js';

export const PRIORITIES = [
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];
const PRIORITY_RANK = { high: 0, medium: 1, low: 2 };

export function validateTodo(input) {
  const errors = {};
  const title = str(input.title);
  if (!title) errors.title = 'Enter a task.';
  else if (title.length > 200) errors.title = 'Keep the task under 200 characters.';
  const dueDate = str(input.dueDate) || null;
  if (dueDate && !isValidDate(dueDate)) errors.dueDate = 'Enter a valid date or leave it empty.';
  const priority = str(input.priority) || null;
  if (priority && !(priority in PRIORITY_RANK)) errors.priority = 'Choose a priority.';
  const notes = str(input.notes);
  if (notes.length > 2000) errors.notes = 'Keep notes under 2000 characters.';
  return result(errors, { title, dueDate, priority, notes });
}

/** 'done' | 'overdue' | 'today' | 'upcoming' | 'nodate' */
export function todoStatus(t, todayIso) {
  if (t.done) return 'done';
  if (!t.dueDate) return 'nodate';
  if (t.dueDate < todayIso) return 'overdue';
  if (t.dueDate === todayIso) return 'today';
  return 'upcoming';
}

const STATUS_RANK = { overdue: 0, today: 1, upcoming: 2, nodate: 3, done: 4 };

export function sortTodos(list, todayIso) {
  return [...list].sort((a, b) => {
    if (a.done && b.done) return (b.completedAt || '').localeCompare(a.completedAt || '');
    const sa = STATUS_RANK[todoStatus(a, todayIso)], sb = STATUS_RANK[todoStatus(b, todayIso)];
    if (sa !== sb) return sa - sb;
    if (a.dueDate !== b.dueDate) return (a.dueDate || '').localeCompare(b.dueDate || '');
    const pa = PRIORITY_RANK[a.priority] ?? 3, pb = PRIORITY_RANK[b.priority] ?? 3;
    if (pa !== pb) return pa - pb;
    return (a.createdAt || '').localeCompare(b.createdAt || '');
  });
}

/** status: 'pending' | 'completed' | 'all'; due: 'any' | 'overdue' | 'today' | 'week' | 'nodate' */
export function filterTodos(list, { status = 'pending', due = 'any' }, todayIso) {
  const weekEnd = addDays(todayIso, 6);
  return list.filter((t) => {
    if (status === 'pending' && t.done) return false;
    if (status === 'completed' && !t.done) return false;
    switch (due) {
      case 'overdue': return !!t.dueDate && t.dueDate < todayIso && !t.done;
      case 'today': return t.dueDate === todayIso;
      case 'week': return !!t.dueDate && t.dueDate >= todayIso && t.dueDate <= weekEnd;
      case 'nodate': return !t.dueDate;
      default: return true;
    }
  });
}
