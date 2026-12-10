// Date helpers. Calendar dates (an expense's day, a due date) are stored as
// local "YYYY-MM-DD" strings so they never shift when the timezone changes.
// Moments in time (createdAt, completedAt) are stored as ISO-8601 UTC strings
// and formatted in the user's local timezone for display.

export const pad = (n) => String(n).padStart(2, '0');

export function toISODate(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseISODate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return dt;
}

export const isValidDate = (s) => parseISODate(s) !== null;

export const today = () => toISODate(new Date());

export function addDays(iso, n) {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

export const weekday = (iso) => parseISODate(iso).getDay(); // 0 = Sunday

export function startOfWeek(iso, weekStart = 1) {
  const diff = (weekday(iso) - weekStart + 7) % 7;
  return addDays(iso, -diff);
}

export const startOfMonth = (iso) => iso.slice(0, 8) + '01';

export function endOfMonth(iso) {
  const d = parseISODate(iso);
  return toISODate(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}

export function addMonths(iso, n) {
  const d = parseISODate(iso);
  return toISODate(new Date(d.getFullYear(), d.getMonth() + n, 1));
}

/** Whole days from a to b (b - a). */
export function daysBetween(a, b) {
  const A = parseISODate(a), B = parseISODate(b);
  return Math.round(
    (Date.UTC(B.getFullYear(), B.getMonth(), B.getDate()) -
      Date.UTC(A.getFullYear(), A.getMonth(), A.getDate())) / 864e5
  );
}

export function eachDay(from, to) {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

export const inRange = (iso, r) => iso >= r.from && iso <= r.to;

const fmtCache = new Map();
function fmt(opts) {
  const key = JSON.stringify(opts);
  if (!fmtCache.has(key)) fmtCache.set(key, new Intl.DateTimeFormat(undefined, opts));
  return fmtCache.get(key);
}

export function formatDate(iso, style = 'medium') {
  const d = parseISODate(iso);
  if (!d) return '';
  if (style === 'short') return fmt({ month: 'short', day: 'numeric' }).format(d);
  if (style === 'weekday') return fmt({ weekday: 'short', month: 'short', day: 'numeric' }).format(d);
  if (style === 'long') return fmt({ weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }).format(d);
  if (style === 'month') return fmt({ year: 'numeric', month: 'long' }).format(d);
  return fmt({ dateStyle: 'medium' }).format(d);
}

export function formatTimestamp(ts) {
  const d = new Date(ts);
  return isNaN(d) ? '' : fmt({ dateStyle: 'medium', timeStyle: 'short' }).format(d);
}

export function relativeDay(iso, todayIso = today()) {
  const diff = daysBetween(todayIso, iso);
  if (diff === 0) return 'Today';
  if (diff === -1) return 'Yesterday';
  if (diff === 1) return 'Tomorrow';
  return formatDate(iso, 'weekday');
}

/** Short weekday names indexed 0 (Sunday) – 6. */
export function weekdayNames(style = 'short') {
  const f = fmt({ weekday: style });
  return Array.from({ length: 7 }, (_, i) => f.format(new Date(2024, 0, 7 + i))); // 2024-01-07 is a Sunday
}

export function orderedWeekdays(weekStart = 1) {
  return Array.from({ length: 7 }, (_, i) => (weekStart + i) % 7);
}

export function formatRange(r) {
  if (r.from === r.to) return formatDate(r.from, 'long');
  return `${formatDate(r.from)} – ${formatDate(r.to)}`;
}

export function formatMinutes(min) {
  if (min == null) return '';
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  if (!h) return `${m} min`;
  return m ? `${h} h ${pad(m)} min` : `${h} h`;
}
