# HotelOps — Depature-Tool

> **Repo name note:** the repository is called `Depature-Tool` (that spelling is intentional in the repo name). The app itself is called **HotelOps**.

HotelOps is a front-office operations app for daily hotel shift work, built for the team at Ibis Styles Dubai and usable for other properties in the same group. It covers departures, arrivals, night audit, shift tasks, guest tracking, reports, and a full staff roster with an automatic roster builder.

It is a single-page, no-build-step web app: plain HTML, CSS and JavaScript, installable as a PWA, served from GitHub Pages. Data syncs live between colleagues through Firebase, and the app shell keeps working offline.

**Current version: v800** (see `index.html`, `meta name="ho-version"`).

---

## Who it is for

- **Front-desk agents** — the departure board, arrivals, wake-up calls, checklists and shift tasks for the shift in progress.
- **Supervisors and managers** — handover, reports, audits, roster checking and publishing, and the IN-Gauge / Opera reconciliation work.
- **Owners / administrators** — user and role management, hotel setup, database rules, and the reviewed IN-Gauge automation.
- **Roster planners** — building next week's roster fairly, with cover, rest and holiday rules enforced.

Roles are enforced in the app (`auth.js`, `ROLES`): **Owner, Manager, Supervisor, Agent and Read only**. Each role decides which panels a person sees and whether they can export, import, delete or manage users. Every action is written to a shared activity log.

---

## What it does

### Front office — the daily board

| Module | Main files | What it is for |
|---|---|---|
| **Home** | `home.js` | Today at a glance: what is due, alerts and shortcuts |
| **Departures** | `departures.js` | Checkout follow-up board: due, late, extended, DND, balance and VIP flags, swipe gestures, overdue beeps and notifications, 7-day trend, housekeeping-copy reminder |
| **Arrivals / Purpose of stay** | `arrivals-purpose.js`, `guest-pipeline.js`, `arrivals-proc.js` | Arrivals list, booking-source grouping, nationality and origin, Opera export → package codes → daily F&B / upsell breakdown → Excel |
| **Arr vs Dep** | `arr-dep-xref.js` | “Can this guest extend?” — checks an arrival against the departure board |
| **Night checklist** | `checklist.js` | Night-audit steps with photos, notes and timestamps |
| **Shift tasks** | `shifts.js` | Morning / Afternoon / Mid / Night task lists and an activity log; opens on the shift you are working |
| **Wake-up calls** | `wakeup.js` | Wake-up call list and reminders |
| **No-shows** | `noshow.js` | No-show tracking |
| **Guest memory** | `guest-memory.js`, `natguess.js` | Remembers returning guests' details for auto-fill (locked) |
| **Rates** | `rates.js` | Rate lookup |
| **Standards / Learn** | `accor-standards.js`, `learn.js` | Brand standards and training |
| **Handover & team log** | `handover.js`, `handover-book.js`, `team-log.js` | Shift handover digest and shared team log |

Departure-board details found in `departures.js`: overdue late check-outs trigger a two-tone beep (`_depBeep`) and a browser notification (`_depCheckOverdueAlerts`), guest intent flags (May Extend / Coming Back / Returning) auto-stamp a note, and there is a balance warning on checkout attempt.

### Roster — staff scheduling

| Part | Main files | What it is for |
|---|---|---|
| **Roster page** | `roster.js` | The posted week for every hotel, swaps, and ideas to make a week kinder; “My shifts”, who is on today, full week |
| **Team** | `roster-team.js` | Each person: hotels they can work (✓ / ⚠️ only if no other option / 🚫 never), shifts, static day off, rest floor, Team Leader night tier |
| **Rules** | `roster-rules.js` | Desk cover per hotel, the **HR cut-off** (2 days off before the 15th and 2 after, never 2 in one week), **freeze** dates |
| **Builder** | `roster-build.js`, `roster-worker.js` | Builds next week automatically, checks a posted week (“What we noticed”), fixes one person, PH balances |
| **Holidays & vacation** | `roster-holidays.js`, `roster-vacation.js` | Public holidays, PH owed / taken, vacation (V) |
| **Swaps / events / health** | `roster-swap.js`, `roster-events.js`, `roster-health.js` | Shift trades, roster history, fairness and rest checks |
| **Import** | `roster-image.js`, `roster-ocr.js` | Read a roster from Excel or a photo (Tesseract OCR) |
| **Live desk & Rush Hour** | `roster-live.js`, `roster-game.js` | Live lobby view of who is on shift, plus a small mini-game with badges |

How the roster reads times and rules (from `roster.js` and `roster-build.js`):

- A shift that starts before 04:00 belongs to the **night of that date**. For example, “00:00–09:00 on Saturday” is Saturday night, ending Sunday at 09:00.
- A **posted** roster (including one written by management outside the app) is final. The builder shows it exactly as posted and builds the next week on top of it.
- A PH in a posted roster is added to that person's balance and taken at once, so the balance stays even.
- The builder learns from past rosters (usual shifts, cover needed per weekday, days off), takes the week's requests (day off, AL / ALA / SL, PH, must / can't work a shift), and builds with at least 11 hours' rest between shifts (`rbRest` in `roster-build.js`), a cap on days in a row, the same hours through a run of working days, rotating weekend offs, and borrowing cover from another hotel when one is short.
- Recent roster work (v766–v771) includes: the roster never takes a person's only day off, Count / Ignore choices saved to a stable key, a “no-member” bucket for guests with no member (v769), and a cleaner day detail showing credited vs not counted (v771).

Default shift codes in `roster.js` (`RO_DEFAULT_CODES`) include M 07:00–15:00, A/E 15:00–23:00, N 23:00–07:00, plus OFF / O / DO, AL, SL, PH, TR, V / VAC and others. Hotels can define their own codes.

### Money, packages and audits — Opera, IN-Gauge and DTCM

This is the part of the app that reconciles what Opera posted with what IN-Gauge (the upsell / package system) recorded, and what Dubai Tourism (DTCM) expects.

| Module | Main files | What it is for |
|---|---|---|
| **Package Audit** | `package-audit.js`, `opera-audit-bridge.js` | Opera Journal by Transaction Code + Reservation Detail → package codes, seller credit, daily F&B / upsell breakdown, Excel export |
| **IN-Gauge audit & automation** | `ingauge-*.js`, `scripts/ingauge-*.js`, `docs/INGAUGE-AUDIT.md` | Reviewed audit of IN-Gauge records, monthly totals, easy audit, seller pins / transfers, and — for owners/managers only — reviewed, tested, then submitted Pending additions |
| **Manual sales** | `manual-sales-core.js`, `manual-sales-automation.js`, `MANUAL-SALES.md` | Missing manual sales (e.g. early check-in 1061, late checkout 1062, breakfast 2090) found in the Opera journal and proposed as IN-Gauge Pending requests |
| **Opera scan** | `opera-scan*.js`, `opera-bridge.js`, `opera-auto-core.js` | Reading Opera exports / reports in the browser, including sign-in, balances and package evidence |
| **Rented rooms & beds** | `rented-beds.js`, `RENTED-BEDS.md` | Opera Statistics – Room Type (`statroomtype`) → rented rooms and rented beds (room-nights / bed-nights) by day, month and year, exported as a 6-sheet Excel workbook |
| **Tourism Dirham / DTCM** | `tourism-tax.js`, `td-audit.js`, `dtcm.js`, `dtcm-core.js`, `dtcm-fill.js`, `dtcm-recon.js`, `dtcm-longstay.js` | TD portal corrections, 30-day audit, DTCM reconciliation and long stays |
| **In-house tally** | `inhouse-tally.js`, `inhouse.js` | Opera in-house list vs XML export |
| **Monthly tally & reports** | `monthly-tally.js`, `monthly-reports.js`, `month-end.js`, `reports.js`, `trends.js`, `ingauge-month-close.js` | Nationality, rented rooms, PM-room compare, immigration check, month end, monthly Opera vs IN-Gauge totals |
| **Immigration fixer** | `immig-fixer*.js`, `immig-page.css` | Immigration checks and fixes from Opera / Neorcha data |

Key rules that matter when using these modules:

- **A difference is evidence to investigate, never an automatic add instruction** (`docs/MONTHLY-TALLY.md`). Opera uses the posting business date and debit minus credit, including reversals; IN-Gauge uses each record's total once, by business date, without multiplying by nights. Approved revenue and pending requests are kept separate.
- **Manual sales are reviewed, tested, then submitted — never submitted blind** (`MANUAL-SALES.md`). Owners/managers select verified additions, review the exact confirmation, seller, daily date and net amount, run **Test selected** (which submits nothing), and only a passing test unlocks **Submit selected as Pending** for the same reviewed plan for one hour. Changing a financial detail, report or selection invalidates the review/test.
- **Duplicate and write guards apply.** Only selected, uniquely matched, note-credited AED one-off additions can enter a reviewed plan. A same-product request on that booking — Pending, Approved, Reviewed, Denied or unidentified — blocks another automatic addition. Each successful addition must be read back as exactly one matching Pending record; uncertain outcomes stop the run and block automatic resubmission.
- **Rented beds are bed-nights, not beds.** Beds = each room type's rented rooms × its configured beds per room (e.g. 100 king rooms × 1 + 20 twin rooms × 2 = 120 rooms, 140 beds). Monthly and annual totals add daily counts. Missing dates stay blank and are excluded, not converted to zero; conflicting copies exclude that date until the source files are corrected.
- **Neorcha / guest pipeline:** `neorcha.js`, `neorcha-scraper.js` and `guest-pipeline.js` collect registration cards / arrivals from Neorcha for enrolment and Purpose of Stay. Collection retains registration/contact fields used by HotelOps and excludes passport, document, birth and payment fields (see `docs/INGAUGE-AUDIT.md`).

### Ops Brain — the in-app assistant

`brain*.js` is an on-device assistant. It answers hotel questions (pool, gym, bar…), understands plain requests like “freeze days off from the 1st to the 15th”, and takes you to the right page. It suggests the next step from what is loaded right now and from your own usage habits, and the team can teach it answers (“remember: question = answer”).

Since v773 it also opens as its own full window — **AI Chat** (menu → AI Chat, or **Full chat** at the top of the Assistant) — the same chat, just full-screen, with Back returning you to the page you came from. Sending a message no longer gets stuck: an online answer gives up after 20 seconds with a Try again button, and the message leaves the box the moment you send (v775).

**Privacy boundary (v768):** the assistant sends only allow-listed context (page, date, role) to an external AI — no photos and no guest names. The core Brain runs locally and calls no paid AI services for its on-device answers.

### Across the whole app

- **Global search:** `Ctrl+K` (`global-search.js`)
- **Undo toasts** for destructive actions (`undo.js`)
- **Keyboard:** `1`–`0` to switch panels, `?` for the cheat sheet, `/` to search, `T` to change theme, `Esc` to close anything
- **Themes and languages:** multiple themes (including Night Ops, Opera, Midnight, Nord, Dracula, Sakura) and several languages and fonts (`i18n.js`, under Settings; themes in `themes.css` / `themes-pro.css`)
- **What's new** after every update (`whats-new.js`)
- **PWA:** installable, and the app shell works offline (`manifest.json`, `sw.js`)

---

## How it works

### Architecture — no build step

```
index.html            Shell: nav, panels, modals, login
styles.css pro.css themes.css design-system.css   Styling and themes (design-system.css loads last: one card, button, form and type system)
manifest.json sw.js   PWA install and offline cache
setup-account.html    First Owner account
firebase-config.js    Firebase web config (public by design; rules protect data)

db.js state.js utils.js tenant.js hotel-settings.js hotel-setup.js brand.js
                      Core: data, state, helpers, hotels, logos
auth.js               Login, roles, admin, activity log
i18n.js settings.js   Languages, fonts, user settings
global-search.js handover.js team-log.js whats-new.js install-prompt.js file-router.js

home.js departures.js arrivals-*.js arr-dep-xref.js guest-*.js noshow.js wakeup.js
checklist.js shifts.js reports.js month-end.js trends.js history.js rates.js
tourism-tax.js td-audit.js dtcm*.js inhouse-tally.js package-audit.js smart-fill.js
natguess.js nat-extra.js accor-standards.js learn.js skip-clean.js neorcha-scraper.js

roster.js roster-*.js  Roster, team, rules, builder, holidays, swaps, import, live desk, game
brain*.js             Ops Brain assistant (on device, with the v768 privacy boundary)
ingauge-*.js opera-*.js manual-sales-*.js rented-beds.js immig-*.js
                      Audits, Opera / IN-Gauge reconciliation, rented beds, immigration

tests/                run-tests.js + anonymised fixtures
docs/                 IN-Gauge, DTCM, monthly tally, Opera scan, enrolment and other guides
database.rules.json   Firebase Realtime Database rules (paste in the Firebase console)
scripts/              Cloud-run helpers (IN-Gauge, Opera, Neorcha, manual sales)
```

- **Frontend:** vanilla JavaScript, HTML and CSS. No framework, no bundler.
- **Backend:** Firebase Realtime Database and Firebase Authentication (`db.js`, `firebase-config.js`). All colleagues share the same live data for their hotel (`hotels/<HOTEL_ID>` in `db.js`, `dbInit`).
- **Offline:** `localStorage` fallback in `db.js`; the service worker caches the app shell. If Firebase rejects access, the app shows a persistent banner (“Changes have not all been confirmed by the database”) instead of silently keeping yesterday's cache.
- **Libraries (CDN):** SheetJS (Excel), PDF.js (PDF), Tesseract (photo OCR) — loaded in `index.html`.
- **Multi-hotel:** `tenant.js` / `hotel-settings.js` move a signed-in person to the hotel they were assigned to; `HOTEL_ID` defaults to `ibis_dubai`.

### How data is stored and loaded

- Hotel data lives in Firebase Realtime Database under `hotels/<hotel-id>`; roster data under `roster/days/<YYYY-MM-DD>/<name-key>`, `roster/staff/`, `roster/codes/` and `roster/me/<uid>` (`roster.js` header).
- Reports (Opera, IN-Gauge, DTCM, Neorcha) are **uploaded as files in the browser** and processed locally; source files stay in the current session unless a module explicitly saves a result (for example, room setup for rented beds is saved on the device, and reviewed IN-Gauge plans are stored in the hotel database).
- Backup: the top-bar backup button downloads a full JSON backup; uploading a backup JSON restores data. Firebase also keeps its own automatic backups.
- **Nothing real lives in Git.** Test fixtures in `tests/fixtures/` use made-up names (see `tests/README.md`).

---

## How to use it

### Run it locally (for testing a change)

```bash
python3 -m http.server 8765        # then open http://localhost:8765
node tests/run-tests.js            # regression tests (also run by GitHub Actions)
```

### Set it up for a hotel

1. Create a Firebase project and enable **Realtime Database** and **Authentication (Email/Password)**. `SETUP.md` has step-by-step instructions, rewritten for the current app.
2. Put your project's web config in **`firebase-config.js`**. A Firebase *web* API key is not a secret: it only identifies the project. Your data is protected by the **database rules** below, not by hiding the key. Do not put passwords or private keys in this file.
3. Create the first Owner account with `setup-account.html`. After that, add users from the admin panel.
4. Host the folder on any static host. This repo is served by GitHub Pages from `main`.

### Realtime Database rules

`database.rules.json` holds rules made for this app:

- Only signed-in members of a hotel can read or change that hotel's data.
- Only an Owner or Manager can add or change other people's accounts. Nobody can raise their own role or switch their own account back on, and a Manager can't make anyone an Owner.
- A disabled account (`active = false`) can't read or write anything.
- The person who creates a new hotel can set it up (its settings and the new owner's link) once.
- The very first account of a new hotel can still create itself as Owner.

To use them, open Firebase console → Realtime Database → **Rules**. **Copy your current rules somewhere first** (to undo if needed), paste the file, then try it in the **Rules Playground** and click **Publish**. Then sign in to the app and check that pages load and saving works.

### IN-Gauge automation setup (owners/managers only)

Only set this up if you use the reviewed manual-sales automation (`MANUAL-SALES.md`):

1. In the repository's **Settings → Secrets and variables → Actions**, configure `INGAUGE_EMAIL` and `INGAUGE_PASS`. Reuse `HOTELOPS_EMAIL` and `HOTELOPS_PASS` for an active owner or manager belonging to the current hotel. Do not put passwords into chat, report files or the application.
2. Set up the existing GitHub Actions start key through Neorcha's cloud-run setup. Manual sales reuses that device's key.
3. Upload the reports, select the reviewed additions, open **Review selected**, confirm the details and choose **Test selected** (submits nothing). A passing test unlocks **Submit selected as Pending** for one hour.
4. Approve or reject existing Pending requests in IN-Gauge. Upload a fresh export to reconcile the new status.

The runner connects only to `https://app.fpg-ingauge.com/`. Interactive verification, CAPTCHA, changed forms or unknown quantity/date conventions stop the test for review.

### Shipping a version

1. Bump `APP_VERSION` in `utils.js`.
2. Add an entry at the top of `WHATS_NEW` in `whats-new.js`, written in plain words.
3. Run the tests, then commit and push to `main`.

The service worker sees the new version and refreshes users' cached files.

---

## Data & privacy

- **Hotel data lives in Firebase, never in this repository.** The repository is public and holds only the app's code (`SECURITY.md`).
- **Never commit real staff names, guest names, emails, phone numbers or rosters.** Real data lives only in the app (Firebase / the browser), never in Git. Test fixtures use made-up names.
- **Firebase web config is public by design.** Access is controlled by Firebase Authentication and the Realtime Database rules, not by hiding the web API key.
- **Ops Brain privacy boundary (v768):** only allow-listed context (page, date, role) is sent to an external AI — no photos, no guest names.
- **IN-Gauge / Opera credentials are GitHub Actions secrets** (`INGAUGE_EMAIL`, `INGAUGE_PASS`, `HOTELOPS_EMAIL`, `HOTELOPS_PASS`). They must never go into chat, report files or application code. Public workflow logs contain only operational summaries.
- **Report files are processed locally in the browser** where the module says so (for example, rented beds); source files remain in the current session and only the module's saved settings/results are stored.
- If you find a security problem, do **not** open a public issue. Use **Security → Report a vulnerability** on this repository (private advisory) instead.

---

## Security checklist (for the repo owner)

- Turn on **2FA** (or a passkey) for the GitHub account.
- **Settings → Code security**: enable *Secret scanning*, *Push protection* and *Dependabot alerts*.
- **Settings → Branches / Rules**: protect `main` by blocking force-pushes and deletion, and requiring the *Tests* check.
- **Settings → Collaborators / Deploy keys / GitHub Apps**: remove anything you don't recognise.
- **Firebase**: publish `database.rules.json` (see Setup); never leave the rules in *test mode*. In Google Cloud → Credentials, restrict the web API key to your site (`https://<user>.github.io/*`).
- Keep real people's data out of commits. If something private was committed, removing it in a new commit is not enough, because it stays in history. Rotate any leaked secret first, then clean history.

---

## Current status & known limitations

- **Actively developed** — v776 at the time of this rewrite, with frequent small version bumps, tests, and “What's new” entries after every update.
- **Since v772:**
  - **v776 — one clean design:** `design-system.css` (loaded last) gives every panel the same cards, buttons, forms and text. Assistant tabs read in full — they size to their words and scroll instead of cutting “Fix requests” to “Fix” — the Departures tray sits above the bottom nav, KPI numbers shrink instead of clipping, modal forms stack to one column, and buttons are 44px tall on phones.
  - **v775 — the message leaves the box when you send it:** the composer clears the moment you send, before the answer is looked up — including after roster questions, which used to leave the question sitting in the box.
  - **v774 — a pro loading screen:** a glowing logo, a percent that counts up smoothly, a shimmering progress bar, and live steps (a spinning ring while a step runs, a green tick when it is done, the file count — “70 of 170” — as a chip). It respects reduced-motion settings.
  - **v773 — AI Chat gets its own window:** the Assistant opens full-screen from the menu (AI Chat) or the Full chat button — the same chat, not a second copy. Sending no longer gets stuck: online answers give up after 20 seconds with a Try again button, and “Who's working today” is answered from the roster instead of looping “Did you mean”.
- **Tests:** `node tests/run-tests.js` runs the real app code against anonymised fixtures and checks answers verified by hand (DTCM month-end tally, which rooms need fixing, hotel TD settings, nationality spellings). Tests also run on every push via GitHub Actions. When you fix a bug, add a check for it so it cannot come back (`tests/README.md`).
- **Live sync needs a connection;** offline mode covers the app shell and local data only.
- **Trend history starts from first use** and cannot be backfilled.
- **IN-Gauge automation is reviewed-only and account-dependent:** the authenticated workflow must be tested using the configured account before production use; public application structure and synthetic portal scenarios do not establish that the account can sign in or submit. Batches contain at most 100 selected changes; snapshots expire after six hours and reviewed plans after one hour.
- **Rented-beds reports are only as good as their source exports:** conflicting copies, missing dates and unlabelled / multi-property files are excluded or labelled **Partial / checks required** until corrected.
- **Licence:** MIT — see `LICENSE`.

---

## Where to learn more

- `MANUAL-SALES.md` — manual sales and the reviewed IN-Gauge automation
- `RENTED-BEDS.md` — rented rooms & beds reports
- `SETUP.md` — Firebase setup
- `SECURITY.md` — reporting a vulnerability, what protects the data
- `docs/` — IN-Gauge audit, monthly tally, DTCM, Opera scan, enrolment, Neorcha, purpose of stay, and other guides, including `docs/INGAUGE-AUDIT.md`, `docs/MONTHLY-TALLY.md` and `docs/INGAUGE-RECONCILIATION.md`
- `tests/README.md` — how the tests and anonymised fixtures work
