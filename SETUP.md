# HotelOps — Firebase Setup Guide

> Current for HotelOps **v772**. This guide replaces the old 12-file guide: the app now
> has many more files (all at the repo root — there is no `ibis_firebase/` folder), uses
> Firebase Authentication with roles, and ships locked-down database rules in
> `database.rules.json`.

Before you start you need a Google account (for Firebase) and a GitHub account
(for hosting). The app is a static site — plain HTML, CSS and JavaScript, no build
step — served from GitHub Pages.

---

## Step 1 — Create a Firebase project

1. Go to **https://console.firebase.google.com**
2. Click **Add project**
3. Name it (for example `ibis-ops-dubai`, or anything you like)
4. Disable Google Analytics (not needed) → **Create project**
5. Wait for it to finish → **Continue**

---

## Step 2 — Create the Realtime Database (locked mode)

1. In the left sidebar → **Build → Realtime Database**
2. Click **Create Database**
3. Choose location: **europe-west1** (closest to Dubai; the live project uses it)
4. Start in **Locked mode** — not test mode. Test mode leaves the database open to
   anyone on the internet. The rules in Step 5 are what lock it down.
5. Click **Enable**

---

## Step 3 — Enable Email/Password sign-in

1. In the left sidebar → **Build → Authentication → Sign-in method**
2. Enable **Email/Password** → **Save**

Without this, creating the first account fails with
`auth/operation-not-allowed` — the setup page tells you exactly this.

---

## Step 4 — Register the web app and put the config in `firebase-config.js`

1. Click the **gear icon ⚙️** → **Project settings**
2. Scroll down to **Your apps** → **Add app** → choose **Web (`</>`)**
3. App nickname: `ibis-ops` → **Register app**
4. Firebase shows a config block with these fields:
   `apiKey`, `authDomain`, `databaseURL`, `projectId`, `storageBucket`,
   `messagingSenderId`, `appId`
5. Open `firebase-config.js` in the repo and paste those values into
   `FIREBASE_CONFIG` (the field names match exactly).
6. `HOTEL_ID` in the same file defaults to `ibis_dubai` — change it if this
   install is for a different property. After sign-in, `tenant.js` moves each
   person to the hotel they were assigned to, so colleagues sharing one
   `HOTEL_ID` share the same live data.
7. Optional — App Check: `APP_CHECK_SITE_KEY` is empty by default, which means
   App Check is off. Only paste a reCAPTCHA v3 site key there (it is public, not
   a secret) and turn on **Enforce** in Firebase after the app works with it.

> **The web API key is public by design.** It only identifies the project. Your
> data is protected by Firebase Authentication and the database rules, not by
> hiding the key. Never put passwords or private keys in this file.
>
> **Note:** `setup-account.html` loads `firebase-config.js`, so change the
> project or hotel in that one file only — there is no second copy to keep
> in sync.

---

## Step 5 — Publish the database rules

1. In Firebase console → Realtime Database → **Rules** tab.
2. **Copy your current rules somewhere first**, so you can undo if needed.
3. Paste the entire contents of **`database.rules.json`** from this repo.
4. Before publishing, check the rules in the **Rules Playground** (simulate a
   read/write as a signed-in user, and as signed out — signed out must be denied).
5. Click **Publish**.

**Never use permissive rules** such as:

```json
{ "rules": { ".read": true, ".write": true } }
```

That would expose every hotel's data to anyone on the internet. The shipped
`database.rules.json` starts with `".read": false, ".write": false` and only
opens what each signed-in, active member of a hotel needs:

- Only signed-in members of a hotel can read or change that hotel's data.
- Only an Owner or Manager can add or change other people's accounts. Nobody
  can raise their own role or switch their own account back on, and a Manager
  can't make anyone an Owner.
- A disabled account (`active = false`) can't read or write anything.
- The person who creates a new hotel can set it up (its settings and the new
  owner's link) once.
- The very first account of a new hotel can still create itself as Owner.

---

## Step 6 — Create the first Owner account

1. Open **`setup-account.html`** from your hosted site (or locally — see
   "Run it locally" below).
2. Fill in **Full Name**, **Email**, **Password** (minimum 6 characters) and
   **Confirm Password**. The role is always **Owner** — the first account of a
   hotel is its Owner. Click **Create Account**.
3. The page creates the Firebase Auth account and writes the profile to
   `hotels/<hotel-id>/users/<uid>` (name, email, role, `active: true`) in one
   step, then signs out. Log in to the main app with those credentials.
4. After that, add further users from the admin panel in the app — do not reuse
   this page for everyday accounts.

There is no setup password: an earlier version of this page asked for one,
but the password was in plaintext in the public repo, so it protected
nothing. What protects this page is the database rules from Step 5 — only
the very first account of a hotel can create its own profile. If the hotel
already has accounts, the page refuses and tells you to sign in to the main
app or ask the Owner to add you (and it deletes the sign-in it just created,
so no stray account is left behind).

---

## Step 7 — Host on GitHub Pages

1. Push **all files** to the repo (keep them at the root, in the same folder).
2. Go to **Settings → Pages → Source → `main` branch → `/ (root)` → Save**.
3. The app is live at `https://<your-username>.github.io/Depature-Tool/`
   (this repo is served that way from `main`).
4. Share that URL with the team. Everyone uses the same URL.

---

## Step 8 — Verify it works

1. Open the Pages URL and sign in with the Owner account from Step 6.
2. Check the Home / departure board loads. If you see a persistent banner
   saying **"Changes have not all been confirmed by the database"**, Firebase
   rejected access — usually the rules (Step 5) or the sign-in (Step 3).
3. Make a change — tick a checklist step or add a shift task — reload the page
   and check it is still there. Open the app on a second device and check the
   change appears live.
4. Sign out and try the app without signing in: you should get the login
   screen, not hotel data.

---

## Run it locally (for testing a change)

```bash
python3 -m http.server 8765        # then open http://localhost:8765
node tests/run-tests.js            # regression tests (also run by GitHub Actions)
```

---

## How data sync works

| Action | What happens |
|--------|-------------|
| Load departure report | Saves to Firebase instantly |
| Check out a room | All colleagues see it update live |
| Tick checklist step | Syncs to Firebase, everyone sees it |
| Add shift task | Saved immediately |
| Colleague opens the app | Loads latest data automatically |

**No refresh needed** — Firebase pushes updates in real time. If Firebase is
unreachable, the app shell still works offline and `localStorage` holds local
data, but live sync needs a connection.

---

## Backup & restore

- Click the backup button in the top bar → downloads a full JSON backup.
- Upload a backup JSON to restore data.
- Firebase also keeps its own automatic backups.
- Keep real guest and staff names, emails, phone numbers and rosters out of
  Git — the repository is public. Test fixtures in `tests/fixtures/` use
  made-up names.

---

## What each file does (for future editing)

| File | Edit this when you want to... |
|------|-------------------------------|
| `index.html` | Change page layout, add/remove sections |
| `styles.css`, `pro.css`, `themes.css` | Change colours, fonts, card sizes, layout |
| `manifest.json`, `sw.js` | PWA install and offline cache |
| `firebase-config.js` | Change Firebase project or hotel ID |
| `setup-account.html` | Change first-account creation |
| `db.js` | Change how data is saved/loaded (structure) |
| `auth.js` | Change login, roles, admin, activity log |
| `state.js` | Change app data / default values |
| `utils.js` | Change clock format, toast messages, helper functions |
| `tenant.js`, `hotel-settings.js` | Change multi-hotel handling |
| `departures.js` | Change departure board behaviour |
| `arrivals-purpose.js`, `guest-pipeline.js` | Change arrivals / purpose of stay behaviour |
| `shifts.js` | Change shift task behaviour |
| `checklist.js` | Change night checklist behaviour |
| `reports.js` | Change nationality / audit / immigration reports |
| `roster*.js` | Change roster, team, rules, builder, holidays, swaps |
| `brain*.js` | Change the Ops Brain assistant |
| `ingauge-*.js`, `opera-*.js`, `manual-sales-*.js` | Change Opera / IN-Gauge reconciliation |
| `database.rules.json` | Change who can read/write the database (publish it too — Step 5) |
| `tests/` | Regression tests and anonymised fixtures (`tests/README.md`) |
| `docs/` | IN-Gauge, DTCM, monthly tally, Opera scan and other guides |

---

## Troubleshooting

- **`auth/operation-not-allowed`** when creating an account → Email/Password
  sign-in is disabled. See Step 3.
- **`auth/email-already-in-use`** → that email already has a Firebase Auth
  account. Use a different email, or reset the password in Firebase Console.
- **"Changes have not all been confirmed by the database" banner** → Firebase
  rejected a write. Check the account is active and the rules from Step 5 are
  published.
- **Account created but can't see any data** → the database profile write
  failed (the setup page says so on screen). Add the profile manually in
  Firebase Console under `hotels/<hotel-id>/users/<uid>`.
- **App loads an old version after an update** → the service worker refreshes
  users' cached files on the new version; hard-refresh once.
