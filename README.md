# Daybook

A personal tracker for **expenses, habits, workouts and to-dos**, built as an installable Progressive Web App (PWA). It works on desktop (Chrome, Edge, Firefox, Safari) and on Android phones (Chrome), and keeps working offline.

- **No account and no server.** All data stays on the device, in the browser's IndexedDB.
- **No dependencies or build step.** It is plain HTML, CSS and JavaScript (ES modules).
- **No analytics, no tracking, no network calls** apart from loading the app's own files.

## Why this stack

The project folder was empty, and this machine has no Node or Python installed. A buildless PWA was the smallest choice that covers both targets with one codebase:

- It runs in any modern browser. Chrome and Edge can install it as a desktop app, and Chrome on Android can install it to the home screen.
- IndexedDB gives durable local storage, and a service worker makes it work offline.
- PDF export uses the browser's built-in "Save as PDF" print target, so no PDF library is needed.
- With no dependencies there is nothing to install or update, and no third-party code handles your data.

## Run it locally

From the `daybook` folder, in PowerShell:

```powershell
powershell -ExecutionPolicy Bypass -File tools/serve.ps1
```

Then open <http://localhost:5173/>. Any static file server works too, for example `npx serve` or `python -m http.server`.

> The app must be served over **http://localhost** or **https://**. Opening `index.html` straight from disk (`file://`) won't work, because ES modules and service workers need a real origin.

**Tests:** with the server running, open <http://localhost:5173/tests/index.html>. They are 18 unit tests covering money parsing, dates, streaks, summaries, reports and backup validation.

**Icons:** `tools/make-icons.ps1` regenerates the PNG icons.

## Install on desktop

Open the app in Chrome or Edge, then click **Install app** in the top bar (or the install icon in the address bar). It then runs in its own window and works offline.

## Install on Android

A phone can only install a PWA served over **HTTPS**; plain `http://<your-PC-IP>` is not enough. Two options:

1. **Host the folder over HTTPS (recommended).** The `daybook` folder is static files, so any static host works: GitHub Pages, Netlify, Cloudflare Pages, and so on. Open the URL in Chrome on the phone, then choose **⋮ → Install app** (or **Add to Home screen**). After the first load it works offline, and your data stays only on that phone.
2. **USB testing without hosting.** Connect the phone with USB debugging on, open `chrome://inspect/#devices` on the PC, and add port forwarding `5173 → localhost:5173`. The phone can then open `http://localhost:5173`, which counts as secure.

App shortcuts (long-press the icon): **Add expense**, **Log workout**, **New task**.

## Architecture

```
daybook/
  index.html            App shell: sidebar (desktop), bottom tabs (phone), icon sprite
  manifest.webmanifest  PWA metadata, icons, shortcuts
  sw.js                 Service worker: precache plus network-first, offline fallback
  css/app.css           Design tokens, light/dark themes, responsive layout, print styles
  js/
    app.js              Bootstrap, hash router, save-status indicator, install/update prompts
    core/               Pure business logic: no DOM, no storage (unit-tested)
      dates.js            Local calendar dates, ranges, formatting
      money.js            Integer minor units, parsing, per-currency formatting
      validate.js         Shared validation helpers, ids
      expenses.js  habits.js  workouts.js  todos.js
      reports.js          Range resolution and report models
      backup.js           Backup format and strict restore validation
    data/
      db.js               IndexedDB wrapper; atomic multi-store transactions
      store.js            In-memory state, write-through to IndexedDB, change/status events,
                          cross-tab sync (BroadcastChannel)
    ui/
      dom.js              Tiny element builder (text only, never innerHTML)
      components.js       Dialogs, forms, toasts, bars, stat tiles, etc.
      views/              dashboard, expenses, habits, workouts, todos, reports, settings
  tests/                Browser-run unit tests for js/core
  tools/                serve.ps1 (dev server), make-icons.ps1
```

The flow is: **views** call **core** functions to validate input and compute summaries, then call **store** to persist. The store writes to IndexedDB first. Only after the write succeeds does it update memory and re-render. A failed write shows **"Not saved"** plus an error, and the form stays open with your input intact.

## Data and storage

| Topic | Details |
|---|---|
| Where | IndexedDB database `daybook`, in this browser profile on this device |
| Account / internet | Not required. Internet is needed only for the first visit, or to fetch updates |
| Sync | **None.** Phone and computer each have separate data. To move data, use a backup file |
| Money | Stored as integer minor units plus an ISO currency code. Totals are **always kept per currency**; nothing is converted or combined |
| Dates | Calendar dates (expense day, due date, habit day) are stored as local `YYYY-MM-DD`, so they never shift between timezones. Timestamps (`createdAt`, `completedAt`) are UTC ISO strings, displayed in local time |
| Backup | Settings → **Export backup** downloads a JSON file of everything |
| Restore | Settings → **Restore from backup** validates the whole file first, shows what will be replaced, downloads a safety copy of the current data, then replaces everything in one transaction (all or nothing) |
| Eviction | Settings shows whether the browser granted *persistent storage*. Installed apps usually get it. Clearing site data or uninstalling deletes your data, so export backups regularly |

## Features

- **Dashboard:** today's habit checklist, overdue/due-today/pending tasks, spending today/week/month (per currency), recent workouts, and quick-add buttons.
- **Expenses:** amount, currency, date, category, merchant/description and notes. Add, edit, delete (with Undo), and merchant autocomplete. Default categories can be added, renamed or deleted; deleting a category moves its expenses to another. Totals for today, this week and this month. Filters for date range (presets or custom), category and currency. Category breakdown bars.
- **Habits:** daily or selected-weekday schedules, with a start date. Tick days from a 7-day strip. A 12-week history grid lets you correct any past day. Shows current and longest streak, plus 30- and 90-day completion rates. Habits can be archived or deleted.
- **Workouts:** date, type (suggested or custom), duration and notes. Each optional exercise can record any mix of sets, reps, weight (kg/lb), distance (km/mi/m) and a free-form measurement (e.g. "Calories 300 kcal"). Shows weekly summary vs last week, minutes per week (8 weeks), personal bests (per unit, never mixed) and activity mix. History can be filtered.
- **To-do list:** quick add with Enter, or full details (due date, priority, notes). Complete or reopen with Undo. Pending tasks are grouped Overdue / Today / Upcoming / No date and marked by colour. Completed tasks show when they were done. Filters for status and due date.
- **Reports:** Expenses or Workouts. Day / Week / Month (with previous/next) or Custom range, plus category, currency or type filters. Expense reports show per-currency totals, average per day, a category table, daily totals and an itemized list. Workout reports show sessions, time, active days, average duration, distance per unit, strength volume per unit, an activity table and a full log. **Export PDF** prints exactly the previewed report.
- **Settings:** main currency, week start, default units, theme (system/light/dark), categories, backup/restore, storage status, and erase all.

### Quality

- Labelled form controls, field-level error messages linked with `aria-describedby`, and focus moves to the first invalid field.
- Visible focus rings, a skip link, keyboard-operable dialogs (Esc closes them, and asks first if a form has unsaved changes), and `aria-pressed` on habit toggles.
- Touch targets are at least 44px, and colors meet WCAG AA contrast in both themes.
- Loading, empty, validation and error states. Deletes ask for confirmation and offer Undo. The top bar shows save status.

## PDF export notes

**Export PDF** opens the browser's print dialog with a print-only layout: black on white, with the date range, filters, currency and units in the header. Choose **Save as PDF** as the destination.

- **Desktop Chrome/Edge/Firefox:** works. The suggested file name includes the date range.
- **Android Chrome:** ⋮ → *Print* → *Save as PDF* works. In some Android versions, `window.print()` is ignored inside an *installed* PWA window. If nothing happens, open Daybook in a normal Chrome tab and export from there.
- **iOS Safari** is not a target, but printing to PDF works through the share sheet.

## Known limitations / next steps

- **No sync between devices.** Moving data means exporting a backup and restoring it on the other device. Real sync would need a backend or a user-chosen cloud file plus conflict handling.
- **No currency conversion.** This is deliberate; totals are per currency.
- **No reminders or notifications** for habits or due tasks.
- **No recurring tasks or expenses.**
- Lists show recent items first with "Show more". Very large histories (tens of thousands of records) are kept in memory, which is fine for personal use but not designed for bulk data.
- Possible additions: CSV export, charts inside PDF reports, a habit heatmap year view, and editing workout templates.
