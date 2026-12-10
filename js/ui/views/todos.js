import { h, icon } from '../dom.js';
import { pageHeader, emptyState, confirmDialog, formDialog, field, toast, fab, iconButton, badge, segmented } from '../components.js';
import { today, formatDate, relativeDay, formatTimestamp } from '../../core/dates.js';
import { validateTodo, todoStatus, sortTodos, filterTodos, PRIORITIES } from '../../core/todos.js';
import { uid, nowIso } from '../../core/validate.js';

export const title = 'To-do list';
const view = { status: 'pending', due: 'any', draft: '' };

export function openTodoForm(store, existing, preset = {}) {
  return formDialog({
    title: existing ? 'Edit task' : 'New task',
    build(body) {
      body.append(
        field({ label: 'Task', name: 'title', value: existing?.title ?? preset.title ?? '', required: true, attrs: { maxlength: 200, autofocus: true, autocomplete: 'off' } }),
        h('div', { class: 'grid-2' },
          field({ label: 'Due date', name: 'dueDate', type: 'date', value: existing?.dueDate || '', hint: 'Optional' }),
          field({ label: 'Priority', name: 'priority', type: 'select', value: existing?.priority || '', options: [{ value: '', label: 'None' }, ...PRIORITIES] })),
        field({ label: 'Notes', name: 'notes', type: 'textarea', value: existing?.notes || '', attrs: { maxlength: 2000 } }));
    },
    async onSubmit(fd) {
      const r = validateTodo(Object.fromEntries(fd));
      if (!r.ok) return { errors: r.errors };
      const now = nowIso();
      const rec = existing ? { ...existing, ...r.value, updatedAt: now } : { id: uid(), ...r.value, done: false, completedAt: null, createdAt: now, updatedAt: now };
      await store.upsert('todos', rec);
      toast(existing ? 'Task updated' : 'Task added', { type: 'success' });
    },
  });
}

export async function setDone(store, todo, done) {
  const rec = { ...todo, done, completedAt: done ? nowIso() : null, updatedAt: nowIso() };
  try {
    await store.upsert('todos', rec);
    toast(done ? `Completed “${todo.title}”` : `Reopened “${todo.title}”`, { actionLabel: 'Undo', onAction: () => store.upsert('todos', todo) });
  } catch (e) {
    toast(`Couldn’t save: ${e.message}`, { type: 'error' });
  }
}

async function remove(store, todo) {
  if (!(await confirmDialog({ title: 'Delete task?', message: `“${todo.title}” will be deleted.`, confirmLabel: 'Delete', danger: true }))) return;
  await store.remove('todos', todo.id);
  toast('Task deleted', { actionLabel: 'Undo', onAction: () => store.upsert('todos', todo) });
}

const STATUS_BADGE = { overdue: ['Overdue', 'danger'], today: ['Due today', 'warn'] };

export function todoItem(store, todo, t = today()) {
  const st = todoStatus(todo, t);
  const pr = PRIORITIES.find((p) => p.value === todo.priority);
  const cbId = `todo-${todo.id}`;
  return h('li', { class: `row todo st-${st}` },
    h('input', { type: 'checkbox', class: 'todo-check', id: cbId, checked: !!todo.done, dataset: { fk: cbId }, 'aria-label': `${todo.done ? 'Reopen' : 'Complete'}: ${todo.title}`, onchange: (e) => setDone(store, todo, e.target.checked) }),
    h('button', { type: 'button', class: 'row-main', onclick: () => openTodoForm(store, todo), 'aria-label': `Edit task: ${todo.title}` },
      h('span', { class: 'row-title' }, todo.title),
      h('span', { class: 'row-sub' },
        STATUS_BADGE[st] && badge(...STATUS_BADGE[st]),
        todo.dueDate && !todo.done && st !== 'today' && h('span', null, `Due ${relativeDay(todo.dueDate, t)}`),
        todo.done && todo.completedAt && h('span', null, `Completed ${formatTimestamp(todo.completedAt)}`),
        pr && badge(`${pr.label} priority`, `p-${pr.value}`),
        todo.notes && h('span', { class: 'truncate' }, todo.notes))),
    iconButton('trash', `Delete task: ${todo.title}`, () => remove(store, todo)));
}

export function render({ store, rerender }) {
  const s = store.state;
  const t = today();
  const counts = {
    pending: s.todos.filter((x) => !x.done).length,
    overdue: s.todos.filter((x) => todoStatus(x, t) === 'overdue').length,
    today: s.todos.filter((x) => todoStatus(x, t) === 'today').length,
    done: s.todos.filter((x) => x.done).length,
  };

  const quick = h('form', {
    class: 'quick-add',
    onsubmit: async (e) => {
      e.preventDefault();
      const input = e.target.elements.title;
      const r = validateTodo({ title: input.value });
      if (!r.ok) {
        input.setAttribute('aria-invalid', 'true');
        e.target.querySelector('.error').textContent = r.errors.title;
        input.focus();
        return;
      }
      const now = nowIso();
      await store.upsert('todos', { id: uid(), ...r.value, done: false, completedAt: null, createdAt: now, updatedAt: now });
      view.draft = '';
      toast('Task added', { type: 'success' });
    },
  },
    h('label', { for: 'quick-todo', class: 'sr-only' }, 'New task'),
    h('div', { class: 'quick-row' },
      h('input', { id: 'quick-todo', name: 'title', placeholder: 'Add a task and press Enter', autocomplete: 'off', maxlength: 200, value: view.draft, dataset: { fk: 'quick-todo' }, oninput: (e) => { view.draft = e.target.value; e.target.removeAttribute('aria-invalid'); } }),
      h('button', { type: 'submit', class: 'btn btn-primary', 'aria-label': 'Add task' }, icon('plus'), h('span', { class: 'hide-xs', 'aria-hidden': 'true' }, 'Add')),
      h('button', { type: 'button', class: 'btn', onclick: () => openTodoForm(store, null, { title: view.draft }), title: 'Add with due date, priority and notes' }, 'Details…')),
    h('p', { class: 'error', 'aria-live': 'polite' }));

  const filters = h('div', { class: 'filters inline' },
    segmented('Show', [{ value: 'pending', label: `Pending (${counts.pending})` }, { value: 'completed', label: `Completed (${counts.done})` }, { value: 'all', label: 'All' }], view.status, (v) => { view.status = v; rerender(); }),
    h('div', { class: 'field' }, h('label', { for: 'tf-due' }, 'Due'),
      h('select', { id: 'tf-due', value: view.due, dataset: { fk: 'tf-due' }, onchange: (e) => { view.due = e.target.value; rerender(); } },
        [['any', 'Any time'], ['overdue', 'Overdue'], ['today', 'Due today'], ['week', 'Next 7 days'], ['nodate', 'No due date']].map(([v, l]) => h('option', { value: v }, l)))));

  const list = sortTodos(filterTodos(s.todos, view, t), t);
  let body;
  if (!s.todos.length) body = emptyState({ iconName: 'list', title: 'Nothing to do yet', text: 'Type a task above and press Enter to add it.' });
  else if (!list.length) body = emptyState({ iconName: 'check-circle', title: view.status === 'pending' && view.due === 'any' ? 'All caught up!' : 'No tasks match', text: view.status === 'pending' && view.due === 'any' ? 'Every task is done.' : 'Try a different filter.' });
  else if (view.status === 'pending') {
    const groups = [
      ['Overdue', list.filter((x) => todoStatus(x, t) === 'overdue')],
      ['Today', list.filter((x) => todoStatus(x, t) === 'today')],
      ['Upcoming', list.filter((x) => todoStatus(x, t) === 'upcoming')],
      ['No due date', list.filter((x) => todoStatus(x, t) === 'nodate')],
    ].filter(([, items]) => items.length);
    body = h('div', null, groups.map(([label, items]) => h('section', { class: 'todo-group' },
      h('h2', { class: `group-title ${label === 'Overdue' ? 'text-danger' : ''}` }, label, h('span', { class: 'count' }, items.length)),
      h('ul', { class: 'rows card' }, items.map((x) => todoItem(store, x, t))))));
  } else body = h('ul', { class: 'rows card' }, list.map((x) => todoItem(store, x, t)));

  return h('div', { class: 'page' },
    pageHeader('To-do list'),
    (counts.overdue > 0 || counts.today > 0) && h('p', { class: 'notice' },
      counts.overdue > 0 && h('strong', { class: 'text-danger' }, `${counts.overdue} overdue`), counts.overdue > 0 && counts.today > 0 && ' · ', counts.today > 0 && h('strong', null, `${counts.today} due today`)),
    quick, filters, body,
    fab('New task', () => openTodoForm(store)));
}
