# Photographer Booking Queue — Build Spec

A public booking page for a solo photographer. Customers pick a date, see hourly slots, book one with name + phone. Bookings land as rows in a Google Sheet. The Sheet **is** the admin panel — there is no admin UI to build.

**Lane:** Google Apps Script bound to a Google Sheet (HtmlService web app). **Not** Cloudflare, no Vite, no build step, no npm dependencies in the app itself.

## Non-Negotiable Scope Rules

1. **Do NOT add:** payment/deposit of any kind, email/LINE/SMS notifications, customer accounts or login, an admin page, cancellation/reschedule UI, multi-photographer support, Google Calendar sync. If any of these seem "easy to add," they are still out of scope.
2. **The Sheet is the only store and the only admin surface.** The photographer manages everything by editing rows. Do not build UI for anything the photographer can do in the Sheet.
3. **Slots are computed, never stored.** There is no slots table. A slot is taken iff a row exists in `Bookings` for that date+time. Availability = generated slot grid minus booked rows.
4. **One `Code.gs` file** for the entire backend, organized with comment banners:
   `// ===== CONFIG =====`, `// ===== WEB APP (doGet) =====`, `// ===== SERVER API =====`, `// ===== SHEET HELPERS =====`, `// ===== DOMAIN LOGIC =====`.
   UI is **one `Index.html`** (inline `<style>` and `<script>`). No other files besides `appsscript.json`.
5. No frameworks in `Index.html`. Vanilla JS + `google.script.run`. No CDN imports.
6. Stay in Thai for all user-facing UI text; code identifiers and comments in English.

## Locked Stack

| Piece | Choice | Notes |
|---|---|---|
| Backend | Google Apps Script (V8 runtime), Sheet-bound | Created with `clasp create --type sheets` — never standalone |
| Store | The bound Google Sheet, tab `Bookings` | `SpreadsheetApp.getActiveSpreadsheet()` — no spreadsheet ID plumbing |
| UI | HtmlService + `Index.html` | Same origin, `google.script.run`, no CORS |
| Concurrency | `LockService.getScriptLock()` | Mandatory around every write |
| Local dev / deploy | `@google/clasp` 3.x (`npm i -g @google/clasp`) | `clasp push`, `clasp create-deployment` |
| Secrets | **None.** | This app has no API keys. Do not introduce Script Properties. |

## appsscript.json (must exist before the FIRST deployment)

```json
{
  "timeZone": "Asia/Bangkok",
  "exceptionLogging": "STACKDRIVER",
  "runtimeVersion": "V8",
  "webapp": {
    "access": "ANYONE_ANONYMOUS",
    "executeAs": "USER_DEPLOYING"
  }
}
```

**Deliberate lane override:** this page is customer-facing, so access is `ANYONE_ANONYMOUS` (truly public, no Google sign-in) instead of the lane default `ANYONE`. Do not "fix" this to `ANYONE`.

If the `webapp` block is missing at first deploy, clasp silently creates a Library deployment and the `/exec` URL 404s. It is already in place from the prebuild — do not remove it.

## CONFIG (top of Code.gs)

```js
// ===== CONFIG (edit these to make it yours) =====
const CONFIG = {
  STUDIO_NAME: 'CQ Studio',        // shown in the page header
  OPEN_HOUR: 10,                   // first slot starts 10:00
  CLOSE_HOUR: 18,                  // last slot is 17:00–18:00
  SLOT_MINUTES: 60,                // fixed hourly slots
  DAYS_AHEAD: 14,                  // booking window from today
  CLOSED_WEEKDAYS: [1],            // 0=Sun … 6=Sat; 1 = closed Mondays
  BOOKINGS_TAB: 'Bookings',
};
```

Everything a copier would tweak lives here. No other constants scattered in the file.

## Data Model — `Bookings` tab

Columns (row 1 headers, exactly): `Timestamp | Date | Time | Name | Phone | Note | Ref`

- `Date` is a plain string `YYYY-MM-DD`; `Time` is a plain string `HH:00`. **Write strings, read with `getDisplayValues()`, compare as strings.** Never compare Date objects against strings — Sheets' auto-date-coercion is the classic bug here.
- `Ref` format: `BK-` + timestamp base36 uppercased (e.g. `BK-LX2K9F`). Generated server-side.
- The photographer blocks a slot by manually adding a row with any name (e.g. `ปิด`) for that date+time; the app treats any row as "taken." This is a feature — document it in code comments, don't build UI for it.

## Server API (the only public functions besides doGet)

```
doGet()                → HtmlService template from Index.html
getInitData()          → { studioName, dates: [{date:'YYYY-MM-DD', label:'อา. 19 ก.ค.'}] }
                         (next DAYS_AHEAD days, minus CLOSED_WEEKDAYS; Thai labels)
getSlots(dateStr)      → [{ time:'10:00', available:true }, ...] for that date
bookSlot(payload)      → { ok:true, ref } | { ok:false, reason:'taken'|'invalid' }
                         payload = { date, time, name, phone, note }
```

`bookSlot` MUST: (1) validate date/time is a legitimate generated slot (server-side, never trust the client), (2) require non-empty name and phone, (3) take `LockService.getScriptLock().waitLock(10000)`, (4) re-check the sheet for date+time **inside the lock**, (5) append + return ref, (6) `releaseLock()` in a `finally`.

Private helpers get a trailing underscore (`getSheet_`, `generateSlots_`, `isBooked_`).

## Checkpoints

**Prebuild (already done off-camera — do not redo):** clasp installed + logged in, Apps Script API enabled, project created with `clasp create --type sheets --title "Photographer Booking"`, `appsscript.json` webapp block in place, `Bookings` headers created via a DEV SETUP function (run once, section deleted), first `clasp create-deployment` done so the authorize screen is out of the way, one-line README stub committed.

1. **Slot engine.** `CONFIG` + `generateSlots_(dateStr)` + `getSlots(dateStr)` + `getInitData()`. No UI yet.
   ✅ Verify: run a temp test in the editor logging `getSlots` for today — correct hours appear; a closed weekday returns no date in `getInitData()`; a hand-added booking row flips that slot to `available:false`.
2. **Booking page renders real data.** `Index.html`: header with `STUDIO_NAME`, horizontal date picker from `getInitData()`, tapping a date loads the slot grid via `google.script.run.getSlots`. Available = tappable, taken = disabled with "เต็ม".
   ✅ Verify: open the `/dev` URL, switch dates, see the grid update; the hand-added row from checkpoint 1 shows as เต็ม.
3. **Booking works end-to-end.** Tapping a free slot opens a form (ชื่อ, เบอร์โทร, โน้ตถึงช่างภาพ) → `bookSlot` → success state with the `Ref`.
   ✅ Verify: book a slot on `/dev`; the row appears in the Sheet; reloading shows that slot as เต็ม.
4. **Race protection.** LockService + in-lock re-check wired into `bookSlot`; UI handles `{ok:false, reason:'taken'}` with a "คิวนี้เพิ่งถูกจองไปครับ" message and refreshes the grid.
   ✅ Verify: open two browser tabs on the same slot, submit both — exactly one gets a ref, the other gets the taken message, and the Sheet has exactly one row.
5. **Polish.** Mobile-first styling (this will be used from phones), a proper success screen showing date/time/ref, basic phone-format hint, loading states on grid + submit. Keep it clean and fast — no CSS framework.
   ✅ Verify: usable one-handed on a phone-width viewport; no layout jumps while loading.
6. **Deploy — the camera moment.** `clasp push` then `clasp create-deployment --description "v1"`. Open the `/exec` URL on a real phone, book a slot, watch the row appear live in the Sheet.
   ✅ Verify: booking from the phone on `/exec` (not `/dev`) lands in the Sheet within seconds; incognito (no Google login) also works — proving `ANYONE_ANONYMOUS`.

## Deploy

- Iterate against the **`/dev`** test-deployment URL (reflects latest push, no redeploy needed).
- Ship: `clasp push` → `clasp create-deployment --description "..."` → the **`/exec`** URL is production. Redeploying to the same deploymentId keeps the URL stable.
- Remember: saving/pushing code does **not** update `/exec` — only a redeploy does.

## Pre-flight (test off-camera before recording)

1. **The race demo (checkpoint 4) is the fragile piece.** Rehearse the two-tab double-submit once; make sure the lock timeout (10s) and the taken-message path both behave. Apps Script cold starts can make the first submit slow — warm it up before recording.
2. Confirm the first deployment shows as a **Web app** (not Library) in Manage deployments, and `/exec` opens in an incognito window with no sign-in prompt.
3. Confirm `Date`/`Time` columns display as plain text after a manual row add — if Sheets auto-converts `10:00` to a time value, format the columns as Plain text in the DEV SETUP step.

## Anti-Patterns (build-specific)

- ❌ Reading booking cells with `getValues()` and comparing to strings — Date/time coercion will silently break availability. Use `getDisplayValues()`.
- ❌ Checking availability *before* taking the lock only. The re-check must happen **inside** the lock.
- ❌ A slots tab in the Sheet, or writing "available" rows. Slots are computed from CONFIG.
- ❌ Trailing underscore on any function that must be run from the editor's Run dropdown (they get hidden).
- ❌ `ANYONE` access — customers would hit a Google sign-in wall.
- ❌ Introducing Script Properties, external APIs, or npm packages. This app needs none.

## When Stuck

If a checkpoint's verify fails twice for the same reason, STOP. Report: what you changed, what you observed (exact error / wrong value), and your best hypothesis. Do not refactor working checkpoints to chase a bug in the current one.
