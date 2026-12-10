export function uid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

export const nowIso = () => new Date().toISOString();

export const str = (v) => String(v ?? '').trim();

/**
 * Parse an optional non-negative number from a form value.
 * Empty input -> { ok: true, value: null }.
 */
export function parseNum(raw, { label = 'Value', integer = false, min, max, required = false } = {}) {
  const s = str(raw).replace(',', '.');
  if (!s) return required ? { ok: false, error: `Enter ${label.toLowerCase()}.` } : { ok: true, value: null };
  if (!/^\d+(\.\d+)?$/.test(s)) return { ok: false, error: `${label} must be a positive number.` };
  const v = Number(s);
  if (integer && !Number.isInteger(v)) return { ok: false, error: `${label} must be a whole number.` };
  if (min != null && v < min) return { ok: false, error: `${label} must be at least ${min}.` };
  if (max != null && v > max) return { ok: false, error: `${label} must be at most ${max}.` };
  return { ok: true, value: v };
}

export function result(errors, value) {
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value };
}
