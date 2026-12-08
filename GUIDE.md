# Timecard — Run, Access & Use Guide

Timecard is a zero-build workforce management platform. There are two deliverables:

- **Application version** (`/` root): a responsive SPA that runs as a web app, PWA and (later) Capacitor mobile app. Desktop admin/HR/manager dashboard + employee mobile UI, one shared data layer.
- **Website version** (`/site`): a public marketing site with a Three.js 3D hero and GSAP scroll animations.

Everything is free and runs locally. No paid services, no API keys, no build step.

---

## 1. Prerequisites

- A modern browser (Chrome, Edge, Safari, Firefox). Chrome/Edge recommended for PWA install.
- One of: Python 3, Node 18+, or any static file server.
- (Optional) Git, for cloning.
- Internet access the first time, to load Google Fonts, Three.js and GSAP from CDN. After that the app shell works offline.

## 2. Get the files

Option A — download the provided zip `timecard-project.zip` and extract it.

Option B — clone:
```bash
git clone https://github.com/Leo-dz-jo/timecard.git
cd timecard
```
(If you are using the rebuilt version, use the provided zip instead — it contains the new design, website and guide.)

## 3. Run the Application version

From the project root (the folder containing `index.html`):

Using the bundled server (recommended — it prints the exact URLs to open):
```bash
npm start
```
Using Python:
```bash
python3 -m http.server 3000
```
Using PHP:
```bash
php -S 0.0.0.0:3000
```

Then open:
- Local machine: `http://localhost:3000`
- Another device on the same network: `http://<your-computer-ip>:3000`
- Mobile phone: open the network URL in the phone browser.

> **Do not open `http://0.0.0.0:3000`.** `0.0.0.0` is the address the server *listens on*
> (it means "all network interfaces"), not an address a browser can visit — that is why
> it says "site can't be reached". Use `localhost` or `127.0.0.1`.
> Double-clicking `index.html` (a `file://` URL) also will not work: browsers block
> ES modules there. The app now shows an explanation instead of a blank page.

The app boots straight into the public landing page. Sign in from there.

### Demo accounts (password for all is shown next to the username on the login screen)

| Username | Password | Role | Access |
|---|---|---|---|
| admin | admin123 | Administrator | Everything |
| hr | hr123 | HR | People, leave, reports, settings |
| manager | manager123 | Manager | Team, attendance, schedule, leave |
| employee | employee123 | Employee | Own clock, attendance, leave, profile |
| employee2 … employeeN | employee123 | Employee | Own data only |

You can also click a demo row on the sign-in screen to auto-fill.

### Key routes (hash-based, e.g. `/#/dashboard`)

Public: `/`, `/about`, `/features`, `/contact`, `/login`
App: `/dashboard`, `/clock`, `/profile`, `/attendance`, `/schedule`, `/employees`, `/leave`, `/users`, `/reports`, `/assistant`, `/notifications`, `/settings`

### Install as an app (PWA)

1. Open the app in Chrome/Edge.
2. After a few seconds an **Install app** button appears bottom-right (or use the browser menu → Install).
3. On mobile (Android Chrome / iOS Safari → Share → Add to Home Screen) it installs as a standalone app with its own icon and splash.
4. Works offline: the service worker caches the app shell; an offline banner appears when the network drops, changes are saved locally and a pending marker is kept, so everything is pushed to the shared workspace automatically the moment the connection returns.

### Mobile / Capacitor (optional, later)

The project is Capacitor-ready. To wrap as a native app:
```bash
npm init -y
npm install @capacitor/core @capacitor/cli
npx cap init Timecard com.example.timecard --web-dir .
npx cap add android   # or ios (requires macOS + Xcode)
npx cap sync
npx cap open android
```
The same HTML/CSS/JS is reused; no rewrite needed.

## 4. Run the Website version

The website lives in the `site/` folder and is a static page using Three.js and GSAP from CDN.

```bash
cd site
python3 -m http.server 3001 --bind 0.0.0.0
```
Open `http://localhost:3001`. The 3D hero (rotating torus knot + particle field) and scroll animations load from CDN; an internet connection is required the first time.

To deploy it for free: drop the `site/` folder onto Netlify, Vercel, Cloudflare Pages or GitHub Pages. No build command needed.

## 5. How to use the application

### Signing in
1. Open the app → landing page → click **Sign in** (or go to `/#/login`).
2. Enter username + password, or click a demo account row.
3. You land on your dashboard based on role.

### Creating an account (sign up)
1. Landing page → **Get started** (top right) or **Create your free account** in the hero → `/#/signup`.
2. Fill in name, username, email, department, type of work, employment type, shift, break rules and password (twice) → **Send verification code**. The password meter lists every requirement (8+ characters, upper case, lower case, number, symbol) and labels the password from Too short → Weak → Fair → Good → Strong → Very strong; a password below **Fair** is refused.
3. A 6-digit code is emailed through EmailJS. **If EmailJS is not configured**, the code is shown on screen in an amber panel (and in a toast) so signup still works locally.
4. Enter the code → **Verify & create account**. A green check animation confirms the email; a wrong or expired code shows a red X and shakes the input. New accounts get the `employee` role; an admin can promote them in Users & roles.

#### Turning on real EmailJS verification emails
1. Create a free account at emailjs.com, add an email service, and create a template.
2. In the template's **To Email** field use `{{to_email}}`; in the subject/body use `{{passcode}}` (or `{{verification_code}}`), plus optionally `{{message}}`, `{{purpose}}`, `{{app_name}}` and `{{expires_in}}`.
3. Put that template's **Service ID**, **Template ID** and your **Public Key** (Account → General) in **Settings → Integrations → EmailJS** and press **Save EmailJS**, then use **Send test email** to confirm it arrives.
   - Keys saved there apply to the browser you saved them in. To make emailed codes work for **every visitor on every device**, paste the same three values into `js/config.js` (`EMAILJS.serviceId`, `.templateId`, `.publicKey`) before shipping the app.
   - The public key is meant to be public; anything else (private keys, SMTP passwords) must never go into the front-end.
4. With keys present, in-app codes are no longer displayed — the code only arrives by email.

Forgot password works the same way: `/#/forgot` → code → new password (same strength meter and success/failure animations).

### Employee flow
- **Clock in/out**: open Time clock (`/clock` or the raised Clock button on mobile). Press **Clock in**. Press **Start break** / **End break** during the day. Press **Clock out** when done. Lateness, break time and overtime are calculated automatically.
- **Attendance history**: `/attendance` shows your records with status chips (Present, Late, Absent, On leave).
- **Request a correction**: on `/clock` click **Request correction** if a punch was wrong; a manager/HR reviews it.
- **Leave**: `/leave` → **Request leave**. Types: annual, sick, personal, emergency, fit-to-work clearance, unpaid. Choosing **sick** or **fit-to-work** reveals a medical certificate/reference field and a **Fit to work** checkbox; a reason is required. Balance and allowance are shown, and balance-free types (emergency, fit-to-work, unpaid) are labelled as such.
- **Schedule**: `/schedule` shows your weekly shifts. Employees can add or edit **their own** shift with **Add my shift** (or the Add button on any day); the manager and HR are notified automatically. **Request swap** sends a swap request to your manager.
- **Salary**: the dashboard shows a **My salary** card (15-day and monthly base pay); click it for `/salary` with the full salary breakdown. `/payroll` also lists earnings, overtime, deductions and net pay.
- **Profile**: `/profile` — view info, change password.

### Manager / HR / Admin flow
- **Dashboard** (`/dashboard`): organisation or team overview — present today, late arrivals, on leave, overtime, hours chart, late-arrivals table, presence donut, approvals, quick actions.
- **Attendance** (`/attendance`): filter by person, department, status, date range; sort columns; paginate; export CSV.
- **Schedule** (`/schedule`): weekly roster grid; manage shifts (admins/managers).
- **Employees** (`/employees`): directory with search and filters.
- **Leave** (`/leave`): approve or decline pending requests; see balances.
- **Users & roles** (`/users`): create/suspend users, change roles (admin).
- **Reports** (`/reports`): attendance summaries, department hours, export CSV.
- **AI assistant** (`/assistant`): plain-language questions answered from the workspace records you are allowed to see — lateness, absences, overtime by department, missing clock-outs, leave, headcount, coverage gaps, monthly summaries, personal hours. It runs as a deterministic on-device engine by default (no API key, nothing leaves the device). Optionally connect any OpenAI-compatible endpoint in Settings → Assistant to have an LLM phrase the answers; only aggregate figures inside your permission scope are sent. It does not create, edit or approve records.
- **Notifications** (`/notifications`): in-app alerts with filters.
- **Settings** (`/settings`): company name, working hours, leave policy, theme.
- **Audit log**: tracked in data layer; visible where relevant.

### Keyboard shortcuts (frequency of use)
- `⌘K` or `/` — focus search
- `g` then `d` — dashboard
- `g` then `c` — clock
- `g` then `a` — attendance
- `g` then `s` — schedule
- `g` then `l` — leave
- `g` then `r` — reports
- `t` — toggle light/dark theme
- `?` — show shortcuts help
- `Esc` — close modal/menu

### Theme
Click the sun/moon icon in the top bar, or press `t`. Choice is saved locally and respects system preference on first visit.

### Search
Type in the search box (top right) or press `/` (or `⌘K`). Search people by name, department, title or employee ID, and pages by title. Results appear in a dropdown. The box no longer shows a shortcut badge — the shortcuts still work (press `?` for the list).

### Export data
Attendance and reports pages have CSV export buttons. Files download as `.csv` and open in Excel/Sheets.

### Profile photo & live cover
Open **My profile** (avatar in the top bar → My profile, or `/profile`).

- **Profile photo** — *Upload photo* picks a file, *Take photo* opens the phone camera (`capture`), *Remove photo* goes back to your coloured initials. The image is centre-cropped square, resized to 256 px and compressed to JPEG before it is stored, so it stays around 15–30 KB. It then appears everywhere you do: the top bar, the profile menu, the clock page, tables, approvals and the directory.
- **Cover** — six looks, all animated with CSS so they cost no download weight: **Aurora** (drifting colour bloom), **Mesh drift** (rotating gradient field), **Orbits** (drifting light spheres), **Waves** (rolling signal bands), **Signal grid** (pulsing data grid) and **Plain** (a still gradient). Click a preset to apply it immediately — the banner updates at once.
- **Your own cover photo** — *Cover photo, GIF or clip* crops a still to 1200×420 and compresses it (≈40–60 KB). A GIF or a short video is stored exactly as picked and plays on loop, muted, behind your name — the nearest thing to a live photo in a browser (Apple's HEIC stills cannot be decoded, so export the motion as a clip instead). The same files work for the profile picture: a GIF animates in every avatar, a clip loops. *Use saved photo* switches back to it later, *Delete photo* removes the file and returns to the presets.
- **Motion** — untick *Motion* to freeze the cover. Visitors whose device asks for reduced motion always get the still version, and nothing animates on low-power saves.
- Everything is stored in the `users` table (`avatar`, `cover.type`, `cover.preset`, `cover.image`, `cover.motion`), so it survives export/import and syncs to Convex.

**Storage is bounded so photos can never break saving.** A still image is capped at 250 KB after compression, an animated GIF or clip at 700 KB (they are not recompressed, so the motion survives), and all profile files together share a 2.5 MB budget (the browser gives roughly 5 MB per origin). The customiser shows the running total. A change that would exceed the budget is refused with a message telling you to remove a cover photo, so the workspace keeps saving. As a last line of defence, if the browser quota is ever hit anyway, the workspace is still written to IndexedDB and the app shows a "Storage full" notice instead of pretending the save worked.

### The database (whole-system data model)
Everything the system knows lives in one versioned workspace, described in `js/schema.js` (schema v4, 12 tables):

| Table | What it holds |
| --- | --- |
| `departments` | Every team, with its own shift window, break rules, overtime rule and manager |
| `users` | All accounts — employees, managers, HR, admins — with contract, shift, break and pay details, profile photo and cover |
| `attendance` | One row per person per day: clock-in/out, breaks, source, notes |
| `shifts` | Roster entries, including self-added shifts and swaps |
| `leave` | Requests, decisions, balances, fit-to-work and certificates |
| `corrections` | Missed or wrong punches awaiting a decision |
| `swaps` | Shift swap offers between two people |
| `notifications` | Per-person in-app alerts |
| `announcements` | Company posts |
| `messages` | Contact form enquiries |
| `audit` | Who changed what |
| `verifications` | Pending sign-up and reset codes (expired ones are pruned) |

- **Storage.** One workspace object, mirrored three ways: `localStorage` (`tc_db_v4`), IndexedDB (`timecard_db`, with one object store per table plus indexes on `userId`, `date`, `status`, `at`) and the cloud — your own Convex deployment when a URL is set, otherwise the site's built-in `/api/workspace` endpoint (an R2 object) when the app is hosted. On load the most recently updated copy wins, so a slow write can never resurrect old data.
- **Sync.** Saves are debounced into one push; a device that is offline keeps a `tc_sync_pending` marker and retries with backoff, then pushes on `online`, on focus and on boot. A newer cloud copy is adopted (with the replaced local copy kept as `tc_local_backup`, restorable from Settings → Data), and a device that opens with nothing stored joins the cloud workspace instead of seeding demo data.
- **Convex tables.** Your own deployment stores real rows, not one blob: `users`, `attendance`, `shifts`, `leave`, `corrections`, `swaps`, `notifications`, `announcements`, `messages`, `audit`, `verifications`, `departments`, plus `meta` and `settings`. Each row carries the full record in `doc` and the useful fields as their own columns (`users.name`, `attendance.userId/date`, `leave.status`, …) with indexes, so the dashboard is readable and the data is queryable. `convex/workspace.ts` holds the three functions the app calls: `get` (assemble the workspace), `apply` (write only the rows that changed) and `replace` (write everything). `npx convex deploy` (or `npm run convex:deploy`) publishes them; the first device to connect then writes its local workspace into the tables.
- **Upgrades.** `migrateDatabase()` upgrades v2/v3 workspaces in place: it adds missing tables, fills account/work fields, turns department strings into department records, normalises leave dates, and prunes expired codes. Old `tc_db_v3`/`tc_session_v3` keys are still read, and passwords keep working.
- **Integrity.** **Settings → Data & storage → Database** shows the schema version, every table with its row count, and any integrity problem: missing ids, missing required fields, duplicate ids, rows pointing at a deleted person, people in a department with no record, duplicate attendance days.
- **Repair.** The **Repair database** button generates missing ids, renames duplicates, creates missing department records, refills account defaults and recalculates leave days. Rows that point at a missing person are reported to you, never deleted.
- **Shift precedence.** Personal shift → department shift rules → company defaults. So setting a department's shift in the database changes everyone's expected hours without touching each person.
- **Backups.** Export/Import JSON in the same panel; exports carry the schema version so an older file is upgraded on import.

## 6. Weaknesses evaluated and fixed

- **No offline support** → added `sw.js` service worker caching the app shell + offline banner.
- **No install prompt** → added `beforeinstallprompt` handling with an Install button.
- **Small touch targets** → raised buttons/icon/bottom-nav to ≥44px (Fitts's law).
- **No keyboard shortcuts** → added g-sequences, `/`, `?`, `t`.
- **No reduced-motion respect** → global `prefers-reduced-motion` handling already present; new animations also covered.
- **Color contrast in dark mode** → re-tuned tokens for WCAG AA on text/muted/faint.
- **Inconsistent radii** → tightened to a 4/6/8/10/12 scale.
- **Missing `.stat-line` rule** (clock page labels ran together) → fixed.
- **No 404 handling** → unknown routes fall back to dashboard.
- **No focus management in modals** → first focusable element is focused on open.
- **XSS safety** → all user data passed through `esc()`.
- **Washed-out light mode** → every text/background pair in light mode is now checked with a contrast script (`tests/light-contrast.mjs`, run against a live URL); secondary ink, chips, table headers and chart axes meet WCAG AA (4.5:1), and the old "staging" effect that faded every card to 82% opacity is gone.
- **No error boundary for storage** → storage-unavailable screen shown if localStorage is blocked.
- **Manifest theme color** → updated to match new dark surface.
- **No skip link** → skip-to-main link present.

## 7. The 20 animation principles — where each is applied

1. Squash & stretch — button/icon/nav press scale (CSS `:active`).
2. Anticipation — modals wind up from below before settling (anticipate-in).
3. Staging & focus — `.staging-focus` dims non-hovered cards.
4. Pose to pose — stepped timing utility (`.pose-step`).
5. Follow through — elastic easing on interactive elements (`.follow-through`).
6. Slow in & slow out — cubic-bezier easing tokens used everywhere.
7. Moving in arcs — toasts/dropdowns enter on curved paths (arc-in).
8. Secondary action — brand dial hands + icons animate while primary moves.
9. Snappy timing — `--t-snappy` (120ms) for tabs, pagers, chips.
10. Exaggerated feedback — count pop, toast icon pop, pulse rings.
11. Solid drawing in 3D — perspective + preserve-3d on previews/cards.
12. Overall appeal — brand dial breathing animation + serif type.
13. Fitts's law — larger targets for frequent actions.
14. Bigger hit areas — min 44px touch targets.
15. Hick's law — grouped navigation (8 top + 5 bottom + "More").
16. Miller's law — KPIs chunked into 4, lists paginated ≤ 6.
17. Doherty threshold — all feedback under 400ms; loading spinners.
18. Postel's law — tolerant inputs (trim, fallbacks, empty states).
19. Jakob's law — familiar patterns (top nav, bottom tab bar, modals).
20. Frequency of use — keyboard shortcuts for common actions.

## 8. Project structure

```
/
├── index.html              # app shell
├── manifest.json           # PWA manifest
├── sw.js                   # service worker
├── css/app.css             # design system + motion
├── js/
│   ├── app.js              # router, shell, nav, shortcuts
│   ├── core.js             # utils, icons, charts, overlays, motion
│   ├── schema.js           # database schema: tables, migration, integrity, repair
│   ├── db.js               # IndexedDB layer (snapshot + one object store per table)
│   ├── config.js           # EmailJS Service/Template/Public key for shipped builds
│   ├── data.js             # store, seed, auth, attendance maths
│   ├── ui.js               # action bus, state, helpers
│   └── views/              # public, dashboard, attendance, people, insights
├── site/
│   └── index.html          # marketing website (Three.js + GSAP)
├── legacy/                 # original build, preserved untouched
├── artifacts/              # screenshots from verification
├── GUIDE.md                # this file
└── timecard-project.zip    # downloadable bundle
```

## 9. Troubleshooting

- **Blank page**: you opened `index.html` directly via `file://`. Use a local server (section 3).
- **Fonts not loading**: no internet on first load; the app still works with system fonts.
- **PWA install not offered**: requires HTTPS or localhost; use `http://localhost:3000` locally, or deploy to a host with HTTPS.
- **Service worker stale**: DevTools → Application → Service Workers → Unregister, then reload.
- **Data reset**: clear site data in DevTools, or remove `tc_db_v3` / `tc_session_v3` from localStorage. Demo data re-seeds automatically.
- **Mobile bottom nav missing**: only shows below 860px width; resize or use device emulation.
- **Website 3D scene blank**: check console for CDN load errors; needs internet for Three.js/GSAP.

## 10. Free deployment options

- **App**: Netlify / Vercel / Cloudflare Pages / GitHub Pages — upload the root folder, no build command. Ensure HTTPS for PWA install.
- **Website**: deploy the `site/` folder the same way.
- **Native APK**: the Tauri 2 shell in `src-tauri/` builds a real Android `.apk` from the same web code — see **MOBILE.md** for the toolchain, signing, a GitHub Actions build and how to bake your Convex URL into the build so the app ships connected to your database.

No paid services are required at any step.