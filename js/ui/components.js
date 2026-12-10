import { h, icon, nextId } from './dom.js';
import { formatMoney, sortCurrencies } from '../core/money.js';

/* ---------- Toasts ---------- */

export function toast(message, { type = 'info', actionLabel, onAction, timeout = 5000 } = {}) {
  const host = document.getElementById('toasts');
  const close = () => el.remove();
  const el = h(
    'div',
    { class: `toast toast-${type}`, role: type === 'error' ? 'alert' : 'status' },
    h('span', null, message),
    actionLabel &&
      h('button', {
        type: 'button',
        class: 'btn btn-ghost btn-sm',
        onclick: async () => {
          close();
          await onAction?.();
        },
      }, actionLabel),
    h('button', { type: 'button', class: 'icon-btn btn-sm', 'aria-label': 'Dismiss', onclick: close }, icon('x'))
  );
  host.append(el);
  if (timeout) setTimeout(close, actionLabel ? timeout + 3000 : timeout);
}

/* ---------- Dialogs ---------- */

function openDialog(dlg) {
  const opener = document.activeElement;
  document.body.append(dlg);
  dlg.showModal();
  return () => {
    if (dlg.open) dlg.close();
    dlg.remove();
    if (opener?.isConnected) opener.focus();
    else document.getElementById('main')?.focus({ preventScroll: true });
  };
}

export function confirmDialog({ title, message, confirmLabel = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    const tid = nextId('t'), mid = nextId('m');
    const dlg = h('dialog', { class: 'dlg dlg-sm', role: 'alertdialog', 'aria-labelledby': tid, 'aria-describedby': mid });
    const cancel = h('button', { type: 'button', class: 'btn', onclick: () => finish(false) }, 'Cancel');
    const ok = h('button', { type: 'button', class: `btn ${danger ? 'btn-danger' : 'btn-primary'}`, onclick: () => finish(true) }, confirmLabel);
    dlg.append(
      h('div', { class: 'dlg-body' }, h('h2', { id: tid, class: 'dlg-title' }, title), h('p', { id: mid, class: 'dlg-text' }, message)),
      h('div', { class: 'dlg-actions' }, cancel, ok)
    );
    dlg.addEventListener('cancel', (e) => {
      e.preventDefault();
      finish(false);
    });
    const close = openDialog(dlg);
    cancel.focus();
    function finish(v) {
      close();
      resolve(v);
    }
  });
}

/**
 * Modal form. `build(body, form)` adds fields. `onSubmit(formData, form)`
 * returns { errors } to keep the dialog open, or anything else to close.
 * Thrown errors (e.g. storage failures) are shown in the dialog and nothing
 * the user typed is lost.
 */
export function formDialog({ title, build, submitLabel = 'Save', onSubmit, wide = false, intro }) {
  return new Promise((resolve) => {
    const tid = nextId('t');
    const dlg = h('dialog', { class: `dlg${wide ? ' dlg-wide' : ''}`, 'aria-labelledby': tid });
    const alert = h('div', { class: 'form-alert', role: 'alert', hidden: true });
    const body = h('div', { class: 'dlg-body' }, h('h2', { id: tid, class: 'dlg-title' }, title), intro && h('p', { class: 'dlg-text' }, intro), alert);
    const submit = h('button', { type: 'submit', class: 'btn btn-primary' }, submitLabel);
    const form = h('form', { novalidate: true, class: 'dlg-form' }, body,
      h('div', { class: 'dlg-actions' }, h('button', { type: 'button', class: 'btn', onclick: () => tryClose() }, 'Cancel'), submit));
    dlg.append(form);
    build(body, form);
    let dirty = false;
    form.addEventListener('input', () => (dirty = true));
    form.addEventListener('change', () => (dirty = true));
    dlg.addEventListener('cancel', (e) => {
      e.preventDefault();
      tryClose();
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      submit.disabled = true;
      const label = submit.textContent;
      submit.textContent = 'Saving…';
      alert.hidden = true;
      try {
        const res = await onSubmit(new FormData(form), form);
        if (res?.errors) {
          showErrors(form, res.errors, alert);
          return;
        }
        close();
        resolve(res ?? true);
      } catch (err) {
        console.error(err);
        alert.textContent = `Couldn’t save: ${err?.message || err}. Your entry is still here — try again.`;
        alert.hidden = false;
        alert.focus?.();
      } finally {
        submit.disabled = false;
        submit.textContent = label;
      }
    });
    const close = openDialog(dlg);
    (form.querySelector('[autofocus]') || form.querySelector('input,select,textarea'))?.focus();

    async function tryClose() {
      if (dirty && !(await confirmDialog({ title: 'Discard changes?', message: 'You have unsaved changes in this form.', confirmLabel: 'Discard', danger: true }))) return;
      close();
      resolve(null);
    }
  });
}

/** Read-only dialog whose content re-renders whenever the store changes. */
export function liveDialog({ title, store, render, wide = true, scrollToEnd = false }) {
  const tid = nextId('t');
  const content = h('div');
  const dlg = h('dialog', { class: `dlg${wide ? ' dlg-wide' : ''}`, 'aria-labelledby': tid },
    h('div', { class: 'dlg-body' }, h('h2', { id: tid, class: 'dlg-title' }, title), content),
    h('div', { class: 'dlg-actions' }, h('button', { type: 'button', class: 'btn btn-primary', onclick: () => done() }, 'Done')));
  const paint = () => {
    const fk = document.activeElement?.dataset?.fk;
    content.replaceChildren(render(done));
    if (fk) content.querySelector(`[data-fk="${CSS.escape(fk)}"]`)?.focus();
  };
  store.addEventListener('change', paint);
  dlg.addEventListener('close', () => store.removeEventListener('change', paint));
  paint();
  const close = openDialog(dlg);
  dlg.querySelector('.dlg-actions .btn').focus();
  const body = dlg.querySelector('.dlg-body');
  if (scrollToEnd) requestAnimationFrame(() => (body.scrollTop = body.scrollHeight));
  function done() {
    store.removeEventListener('change', paint);
    close();
  }
}

/* ---------- Form fields ---------- */

export function field({ label, name, type = 'text', value = '', required, hint, options, attrs = {}, cls = '' }) {
  const id = nextId('f');
  const hintId = id + '-h', errId = id + '-e';
  let control;
  const common = { id, name, 'aria-describedby': [hint && hintId, errId].filter(Boolean).join(' '), 'aria-required': required ? 'true' : null, ...attrs };
  if (type === 'select') {
    control = h('select', common, options.map((o) => h('option', { value: o.value }, o.label)));
    control.value = value ?? '';
  } else if (type === 'textarea') {
    control = h('textarea', { rows: 3, ...common });
    control.value = value ?? '';
  } else {
    control = h('input', { type, ...common });
    control.value = value ?? '';
  }
  return h('div', { class: `field ${cls}` },
    h('label', { for: id }, label, required && h('span', { class: 'req', 'aria-hidden': 'true' }, ' *')),
    control,
    hint && h('p', { class: 'hint', id: hintId }, hint),
    h('p', { class: 'error', id: errId, 'data-error-for': name }));
}

/** Clear and display validation errors; focuses the first invalid control. */
export function showErrors(form, errors, alertEl) {
  form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
  form.querySelectorAll('[data-error-for]').forEach((el) => (el.textContent = ''));
  let first = null;
  const unplaced = [];
  for (const [name, msg] of Object.entries(errors)) {
    const errEl = form.querySelector(`[data-error-for="${CSS.escape(name)}"]`);
    const ctl = form.querySelector(`[name="${CSS.escape(name)}"]`);
    if (errEl) errEl.textContent = msg;
    else unplaced.push(msg);
    if (ctl) {
      ctl.setAttribute('aria-invalid', 'true');
      first ??= ctl;
    } else if (errEl) first ??= errEl.closest('fieldset')?.querySelector('input');
  }
  const n = Object.keys(errors).length;
  if (alertEl) {
    alertEl.textContent = (n === 1 ? 'Please fix the highlighted field.' : `Please fix the ${n} highlighted fields.`) + (unplaced.length ? ' ' + unplaced.join(' ') : '');
    alertEl.hidden = false;
  }
  first?.focus();
}

/* ---------- Layout bits ---------- */

export function pageHeader(title, ...actions) {
  return h('div', { class: 'page-head' }, h('h1', null, title), h('div', { class: 'page-actions' }, actions));
}

export function card(title, body, { action, cls = '', headingLevel = 'h2' } = {}) {
  return h('section', { class: `card ${cls}` },
    (title || action) && h('div', { class: 'card-head' }, title && h(headingLevel, null, title), action),
    body);
}

export function emptyState({ iconName = 'inbox', title, text, action }) {
  return h('div', { class: 'empty' }, icon(iconName, 'icon icon-xl'), h('p', { class: 'empty-title' }, title), text && h('p', { class: 'muted' }, text), action);
}

export function iconButton(name, label, onclick, extra = {}) {
  return h('button', { type: 'button', class: `icon-btn ${extra.cls || ''}`, 'aria-label': label, title: label, onclick, ...extra.attrs }, icon(name));
}

export function fab(label, onclick) {
  return h('button', { type: 'button', class: 'fab', 'aria-label': label, onclick }, icon('plus'), h('span', { class: 'fab-label' }, label));
}

export function segmented(label, options, value, onChange) {
  return h('div', { class: 'segmented', role: 'group', 'aria-label': label },
    options.map((o) => h('button', {
      type: 'button',
      'aria-pressed': String(o.value === value),
      dataset: { fk: `seg-${label}-${o.value}` },
      onclick: () => onChange(o.value),
    }, o.label)));
}

/** Money totals, one line per currency (never summed across currencies). */
export function moneyLines(totals, preferred, { empty = 'Nothing spent', cls = '' } = {}) {
  const codes = sortCurrencies([...totals.keys()], preferred);
  if (!codes.length) return h('p', { class: 'stat-empty' }, empty);
  return h('ul', { class: `money-lines ${cls}` }, codes.map((c) => h('li', null, h('span', { class: 'money' }, formatMoney(totals.get(c), c)), codes.length > 1 && h('span', { class: 'ccy' }, c))));
}

export function stat(label, value, sub) {
  return h('div', { class: 'stat' }, h('p', { class: 'stat-label' }, label), h('div', { class: 'stat-value' }, value), sub && h('p', { class: 'stat-sub' }, sub));
}

/** Horizontal bars with visible text values. rows: [{ label, value, display }] */
export function barList(rows, { label } = {}) {
  const max = Math.max(...rows.map((r) => r.value), 0) || 1;
  return h('ul', { class: 'bars', 'aria-label': label },
    rows.map((r) => h('li', { class: 'bar-row' },
      h('span', { class: 'bar-label' }, r.label),
      h('span', { class: 'bar-track', 'aria-hidden': 'true' }, h('span', { class: 'bar-fill', style: `width:${Math.max(2, (r.value / max) * 100)}%` })),
      h('span', { class: 'bar-value' }, r.display))));
}

export function badge(text, kind = '') {
  return h('span', { class: `badge ${kind ? 'badge-' + kind : ''}` }, text);
}

export function download(filename, text, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: filename, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export const pct = (x) => (x == null ? '—' : `${Math.round(x * 100)}%`);
