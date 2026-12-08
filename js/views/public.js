/* Timecard — public website: landing, features, about, contact, sign in */

import { esc, ICONS, toast, currentTheme, animateCounts, initReveal, brandDial } from '../core.js?v=50';
import { login as loginUser, requestSignupCode, verifySignupCode, requestPasswordReset, resetPasswordWithCode, saveMessage, currentUser, settings as getSettings, DEPARTMENT_GROUPS, JOB_TITLES, EMPLOYMENT_TYPES, WORK_ARRANGEMENTS } from '../data.js?v=50';
import { onAction } from '../ui.js?v=50';

/* ------------------------------- Chrome ---------------------------------- */
function publicNav(active) {
  const links = [
    ['/features', 'Features'],
    ['/about', 'About'],
    ['/contact', 'Contact'],
  ];
  return `
  <header class="public-nav">
    <div class="inner">
      <a class="brand" href="#/">
        ${brandDial()}
        <span>Timecard<small>Workforce OS</small></span>
      </a>
      <div class="links">
        ${links.map(([path, label]) => `<a href="#${path}" class="hide-sm" style="${active === path ? 'color:var(--text)' : ''}">${label}</a>`).join('')}
        <button class="icon-btn" data-action="ui.theme" data-tip="Switch theme" aria-label="Switch colour theme" id="themeBtn">
          ${currentTheme() === 'dark' ? ICONS.sun : ICONS.moon}
        </button>
        <a class="btn btn-sm" href="#/login">Sign in</a>
        <a class="btn btn-primary btn-sm" href="#/signup">Get started ${ICONS.arrowRight}</a>
      </div>
    </div>
  </header>`;
}

function publicFooter() {
  return `
  <footer class="public-footer">
    <div class="inner">
      <div>
        <a class="brand" href="#/" style="margin-bottom:12px">
          ${brandDial()}
          <span>Timecard<small>Workforce OS</small></span>
        </a>
        <p class="muted" style="font-size:13px;max-width:280px;margin-top:12px">
          Attendance, scheduling and workforce insight in one place — built for teams that work on their feet and at their desks.
        </p>
        <div class="row" style="gap:8px;margin-top:14px">
          <a class="icon-btn" href="#/contact" aria-label="Contact">${ICONS.mail}</a>
          <a class="icon-btn" href="#/contact" aria-label="LinkedIn">${ICONS.linkedin}</a>
          <a class="icon-btn" href="#/contact" aria-label="Instagram">${ICONS.instagram}</a>
        </div>
      </div>
      <div>
        <h4>Platform</h4>
        <a href="#/features">Attendance</a>
        <a href="#/features">Scheduling</a>
        <a href="#/features">Leave management</a>
        <a href="#/features">Reports</a>
      </div>
      <div>
        <h4>Company</h4>
        <a href="#/about">About</a>
        <a href="#/features">Why Timecard</a>
        <a href="#/contact">Contact</a>
        <a href="#/login">Sign in</a>
      </div>
      <div>
        <h4>Get the app</h4>
        <a href="#/features">Android &amp; iOS</a>
        <a href="#/features">Installable PWA</a>
        <a href="#/contact">Request a demo</a>
      </div>
    </div>
    <div class="legal">
      <span>© ${new Date().getFullYear()} Timecard Workforce OS. Demo workspace — sample data.</span>
      <span>Built with a shared data layer for web and mobile.</span>
    </div>
  </footer>`;
}

function shellPage(active, content) {
  return `${publicNav(active)}${content}${publicFooter()}`;
}

/* ------------------------------- Landing --------------------------------- */
const FEATURES = [
  { icon: 'timer', title: 'Smart time tracking', text: 'Clock in from the web, mobile, or a QR code at the door. Breaks, overtime and late arrivals calculate themselves.' },
  { icon: 'calendar', title: 'Shift scheduling', text: 'Build weekly and monthly rosters, assign shifts, and catch overlaps before they become coverage gaps.' },
  { icon: 'leave', title: 'Leave that adds up', text: 'Balances, approvals and a shared team calendar — no more spreadsheets chasing signatures.' },
  { icon: 'chart', title: 'Workforce analytics', text: 'Department summaries, overtime trends and punctuality insight, exportable to Excel or PDF.' },
  { icon: 'sparkles', title: 'AI workforce assistant', text: 'Ask “who was late this week?” and get an answer grounded in the records you are allowed to see.' },
  { icon: 'pin', title: 'Verified attendance', text: 'Optional GPS geofencing and rotating QR codes reduce buddy-punching without slowing people down.' },
];

export function landing() {
  return shellPage('/', `
    <section class="hero">
      <span class="chrome-orb" aria-hidden="true" style="width:300px;height:300px;right:-40px;top:64px"></span>
      <div>
        <span class="chip accent reveal">${ICONS.sparkles} New · AI workforce assistant</span>
        <h1 class="reveal">Workforce management<br />that runs <span class="grad">on time.</span></h1>
        <p class="lead reveal">
          Timecard replaces paper timesheets and scattered spreadsheets with one live system for
          attendance, scheduling, leave and payroll-ready hours — for the whole team.
        </p>
        <div class="hero-cta reveal">
          <a class="btn btn-primary btn-lg" href="#/signup">Create your free account ${ICONS.arrowRight}</a>
          <a class="btn btn-lg" href="#/login">Open the demo dashboard</a>
        </div>
        <div class="hero-stats reveal">
          <div><strong data-count="98" data-count-suffix="%">98%</strong><span>Attendance visibility</span></div>
          <div><strong data-count="6" data-count-suffix="h">6h</strong><span>Saved on admin per week</span></div>
          <div><strong data-count="4" data-count-suffix=" roles">4 roles</strong><span>Granular permissions</span></div>
        </div>
      </div>
      <div class="reveal">
        <div class="app-preview" aria-hidden="true">
          <div class="ap-bar"><i></i><i></i><i></i></div>
          <div class="ap-body">
            <div class="row-between">
              <div>
                <div style="font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:var(--text-faint);font-weight:700">Today</div>
                <div style="font-family:var(--font-display);font-weight:800;font-size:19px">Workforce overview</div>
              </div>
              <span class="chip teal">Live</span>
            </div>
            <div class="mini-kpis">
              <div class="mini-kpi"><span>Present</span><strong>142</strong></div>
              <div class="mini-kpi"><span>Late</span><strong>7</strong></div>
              <div class="mini-kpi"><span>On leave</span><strong>12</strong></div>
            </div>
            <div class="mini-chart">
              ${[46, 62, 54, 78, 70, 88, 64].map((h, i) => `<i style="height:${h}%;animation-delay:${i * 70}ms"></i>`).join('')}
            </div>
            <div class="list-item" style="padding:6px 0">
              <span class="avatar sm" style="background:linear-gradient(140deg,#3f6fd8,#25407a)">AB</span>
              <span class="li-main"><strong>Aisha Bello</strong><span>Clocked in 08:58 · Engineering</span></span>
              <span class="chip teal">On time</span>
            </div>
            <div class="list-item" style="padding:6px 0">
              <span class="avatar sm" style="background:linear-gradient(140deg,#0f9d8f,#0b5f57)">SR</span>
              <span class="li-main"><strong>Sofia Marchetti</strong><span>Requested 5 days leave</span></span>
              <span class="chip amber">Pending</span>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="flipbook" data-flipbook aria-label="A working day, frame by frame">
      <div class="flipbook-sticky">
        <div class="flipbook-head">
          <span class="chip accent">Scroll to play</span>
          <h2>One shift, forty-eight frames.</h2>
          <p>Every tick is a real frame drawn from the same clock your team punches — scroll and the day moves with you.</p>
        </div>
        <img class="flipbook-img" width="560" height="360" alt="The Timecard dial turning through a working day" />
        <div class="flipbook-cap"><i></i><span data-flip-index>Frame 01 / 48</span><i></i></div>
      </div>
    </section>

    <section class="section">
      <div class="grid grid-auto stagger">
        ${FEATURES.map((f) => `
          <article class="feature-card">
            <span class="fc-icon">${ICONS[f.icon]}</span>
            <h3>${esc(f.title)}</h3>
            <p>${esc(f.text)}</p>
          </article>`).join('')}
      </div>
    </section>

    <section class="section">
      <div class="section-head">
        <span class="eyebrow">One system, two experiences</span>
        <h2>The office dashboard and the shop-floor app, finally in sync.</h2>
        <p>Administrators get depth. Employees get speed. Both read and write the same attendance records, so a clock-in on a phone appears on the dashboard instantly.</p>
      </div>
      <div class="grid grid-2 stagger">
        <div class="card hoverable">
          <div class="kpi-icon" style="width:44px;height:44px;margin-bottom:14px">${ICONS.dashboard}</div>
          <h3>Web workspace</h3>
          <p class="muted" style="font-size:13.5px">Employee records, live attendance board, rosters, leave approvals, exports and company settings — with role-aware access.</p>
          <ul class="stack-2" style="padding-left:18px;margin:14px 0 0;font-size:13px;color:var(--text-muted)">
            <li>Dashboard with live presence and alerts</li>
            <li>Filter, sort and paginate every table</li>
            <li>Export CSV, Excel and print-ready PDF</li>
          </ul>
        </div>
        <div class="card hoverable">
          <div class="kpi-icon" style="width:44px;height:44px;margin-bottom:14px;background:var(--teal-soft);color:var(--teal)">${ICONS.phone}</div>
          <h3>Mobile app &amp; PWA</h3>
          <p class="muted" style="font-size:13.5px">A thumb-first experience for the people actually on shift: one-tap clock in, QR scanning, leave requests and notifications.</p>
          <ul class="stack-2" style="padding-left:18px;margin:14px 0 0;font-size:13px;color:var(--text-muted)">
            <li>Bottom navigation and large touch targets</li>
            <li>Installable, offline-tolerant, Capacitor-ready</li>
            <li>GPS verification configurable by admins</li>
          </ul>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="cta-panel">
        <div class="row-between" style="gap:24px;flex-wrap:wrap">
          <div style="max-width:520px">
            <h2 style="font-size:clamp(22px,3vw,32px)">Ready to see your workforce clearly?</h2>
            <p style="margin:0">Sign in with a demo account and explore a fully populated workspace — every chart, table and approval is wired to the same data.</p>
          </div>
          <div class="row" style="gap:10px;flex-wrap:wrap">
            <a class="btn btn-primary btn-lg" href="#/signup">Create an account ${ICONS.arrowRight}</a>
            <a class="btn btn-lg" href="#/login">Open the demo</a>
            <a class="btn btn-lg" href="#/contact">Talk to us</a>
          </div>
        </div>
      </div>
    </section>
  `);
}

/* ------------------------------- Features -------------------------------- */
export function features() {
  const groups = [
    {
      title: 'Time & attendance',
      items: [
        ['Clock in / out', 'One tap on mobile or desktop, with duplicate clock-in prevention and timestamped logs.'],
        ['Break tracking', 'Start and end breaks; paid and unpaid time is reflected in the day total.'],
        ['Overtime & lateness', 'Automatic overtime beyond the daily standard, late arrival against shift start plus grace.'],
        ['Verified clock-ins', 'Optional GPS geofence and rotating QR token, configurable per company.'],
      ],
    },
    {
      title: 'People operations',
      items: [
        ['Employee directory', 'Profiles, employee IDs, departments, positions and status — searchable and filterable.'],
        ['Scheduling', 'Weekly and monthly rosters, shift assignment, overlap detection and swap requests.'],
        ['Leave management', 'Balances by type, approval workflow with comments, team leave calendar.'],
        ['Corrections', 'Employees request a fix; managers approve and the record updates with an audit trail.'],
      ],
    },
    {
      title: 'Insight & control',
      items: [
        ['Reports', 'Daily, weekly, monthly and per-department hours, overtime, lateness and absence.'],
        ['Exports', 'CSV/Excel downloads and a print-ready PDF view for every report.'],
        ['AI assistant', 'Ask questions in plain language; answers are scoped to your permissions.'],
        ['Roles & audit', 'Admin, HR, manager and employee roles, plus a log of sensitive actions.'],
      ],
    },
  ];
  return shellPage('/features', `
    <section class="section">
      <div class="section-head">
        <span class="eyebrow">Platform</span>
        <h2>Everything a workforce team touches, in one place.</h2>
        <p>Each capability below is implemented in this build and connected to the same data layer — no placeholder buttons.</p>
      </div>
      ${groups.map((g) => `
        <div style="margin-bottom:40px">
          <h3 style="margin-bottom:16px">${esc(g.title)}</h3>
          <div class="grid grid-4 stagger">
            ${g.items.map(([title, text]) => `
              <div class="card hoverable">
                <div class="row" style="gap:8px;margin-bottom:8px">
                  <span class="chip accent">${ICONS.check}</span>
                  <strong style="font-size:13.5px">${esc(title)}</strong>
                </div>
                <p class="muted" style="font-size:12.5px;margin:0;line-height:1.6">${esc(text)}</p>
              </div>`).join('')}
          </div>
        </div>`).join('')}
    </section>
  `);
}

/* -------------------------------- About ---------------------------------- */
export function about() {
  return shellPage('/about', `
    <section class="section">
      <div class="hero" style="padding-top:0;grid-template-columns:1fr;max-width:900px">
        <div>
          <span class="eyebrow" style="color:var(--accent);font-weight:800;font-size:11.5px;letter-spacing:.14em">ABOUT TIMECARD</span>
          <h1 style="font-size:clamp(30px,4vw,46px)">Time is the one resource a workforce can never buy back.</h1>
          <p class="lead">We built Timecard because attendance data is usually trapped in locked spreadsheets and paper sign-in sheets. That costs teams hours every week and hides the patterns that matter — chronic lateness, ballooning overtime, uncovered shifts.</p>
        </div>
      </div>

      <div class="grid grid-3 stagger" style="margin-top:32px">
        <div class="card">
          <span class="kpi-icon" style="margin-bottom:10px">${ICONS.target}</span>
          <h3>Our focus</h3>
          <p class="muted" style="font-size:13px;margin:0">Reliable, verifiable time records that employees trust and administrators can act on.</p>
        </div>
        <div class="card">
          <span class="kpi-icon" style="margin-bottom:10px;background:var(--teal-soft);color:var(--teal)">${ICONS.shield}</span>
          <h3>Privacy first</h3>
          <p class="muted" style="font-size:13px;margin:0">Role-based access, scoped queries and an audit log for every sensitive administrative action.</p>
        </div>
        <div class="card">
          <span class="kpi-icon" style="margin-bottom:10px;background:var(--violet-soft);color:var(--violet)">${ICONS.zap}</span>
          <h3>Built to be used</h3>
          <p class="muted" style="font-size:13px;margin:0">Fast clock-in on a phone, deep controls on the web. The same system, two experiences.</p>
        </div>
      </div>

      <div class="card" style="margin-top:32px">
        <h3>How the platform fits together</h3>
        <div class="grid grid-3" style="margin-top:16px">
          ${[
            ['01', 'Shared data layer', 'Attendance, shifts, leave and people records live in a single normalized store. Every screen reads from it.'],
            ['02', 'Role-based API', 'Queries are scoped before they reach the UI: employees only ever load their own data.'],
            ['03', 'Two interfaces', 'The responsive web app and the Capacitor mobile shell render the same components at different densities.'],
          ].map(([n, t, d]) => `
            <div style="padding:16px;border:1px solid var(--border);border-radius:14px;background:var(--surface-2)">
              <span class="mono" style="color:var(--accent);font-size:12px;font-weight:600">${n}</span>
              <h4 style="margin:8px 0 6px">${esc(t)}</h4>
              <p class="muted" style="font-size:12.5px;margin:0;line-height:1.6">${esc(d)}</p>
            </div>`).join('')}
        </div>
      </div>

      <div class="grid grid-2" style="margin-top:32px">
        <div class="card">
          <h3>Where we're going</h3>
          <div class="list">
            ${[
              ['Payroll integrations', 'Push approved hours into payroll providers in one step.'],
              ['Biometric & badge devices', 'Import records from on-site terminals.'],
              ['Forecasting', 'Predict coverage gaps from historical attendance.'],
            ].map(([t, d]) => `<div class="list-item"><span class="kpi-icon" style="width:30px;height:30px">${ICONS.arrowRight}</span>
              <div class="li-main"><strong>${esc(t)}</strong><span>${esc(d)}</span></div></div>`).join('')}
          </div>
        </div>
        <div class="cta-panel">
          <h3>Built for real teams</h3>
          <p style="font-size:13.5px;margin-bottom:14px">From a five-person studio to a multi-site operation, the rules that govern your day — start times, grace periods, overtime thresholds — are settings, not code.</p>
          <a class="btn" href="#/login">Explore the demo ${ICONS.arrowRight}</a>
        </div>
      </div>
    </section>
  `);
}

/* ------------------------------- Contact --------------------------------- */
export function contact() {
  return shellPage('/contact', `
    <section class="section">
      <div class="grid grid-2" style="gap:32px;align-items:start">
        <div>
          <span class="eyebrow" style="color:var(--accent);font-weight:800;font-size:11.5px;letter-spacing:.14em">CONTACT</span>
          <h1 style="font-size:clamp(28px,3.6vw,40px)">Let's talk about your team.</h1>
          <p class="muted">Questions about the platform, a rollout plan, or migrating from spreadsheets? Send a note and it lands in the workspace inbox.</p>
          <div class="stack-2" style="margin-top:24px">
            <div class="card tight"><div class="row"><span class="kpi-icon">${ICONS.mail}</span>
              <div><strong style="display:block;font-size:13.5px">Email</strong><span class="muted" style="font-size:12.5px">hello@timecard.example</span></div></div></div>
            <div class="card tight"><div class="row"><span class="kpi-icon" style="background:var(--teal-soft);color:var(--teal)">${ICONS.phone}</span>
              <div><strong style="display:block;font-size:13.5px">Phone</strong><span class="muted" style="font-size:12.5px">+1 (415) 555-0142 · Mon–Fri</span></div></div></div>
            <div class="card tight"><div class="row"><span class="kpi-icon" style="background:var(--violet-soft);color:var(--violet)">${ICONS.pin}</span>
              <div><strong style="display:block;font-size:13.5px">Office</strong><span class="muted" style="font-size:12.5px">Northwind HQ, San Francisco</span></div></div></div>
          </div>
        </div>

        <div class="card">
          <h3>Send a message</h3>
          <p class="muted" style="font-size:12.5px;margin-bottom:16px">We reply within one business day. Fields marked * are required.</p>
          <form data-form="public.contact">
            <div class="form-grid">
              <div class="field"><label for="cName">Full name *</label><input class="input" id="cName" name="name" required placeholder="Jordan Lee" /></div>
              <div class="field"><label for="cEmail">Work email *</label><input class="input" id="cEmail" name="email" type="email" required placeholder="jordan@company.com" /></div>
              <div class="field full"><label for="cCompany">Company</label><input class="input" id="cCompany" name="company" placeholder="Acme Logistics" /></div>
              <div class="field full"><label for="cMessage">How can we help? *</label>
                <textarea class="textarea" id="cMessage" name="message" rows="4" required placeholder="We have 60 staff across three sites…"></textarea></div>
            </div>
            <button class="btn btn-primary btn-block" type="submit">Send message ${ICONS.arrowRight}</button>
          </form>
        </div>
      </div>
    </section>
  `);
}

export function contactMount() { initReveal(document); }

export const onContactSubmit = true;

/* -------------------------------- Login ---------------------------------- */
const DEMO_ACCOUNTS = [
  { label: 'Administrator', user: 'admin', pw: 'admin123' },
  { label: 'HR', user: 'hr', pw: 'hr123' },
  { label: 'Manager', user: 'manager', pw: 'manager123' },
  { label: 'Employee', user: 'employee', pw: 'employee123' },
];

export function login({ query = {} } = {}) {
  if (currentUser()) {
    setTimeout(() => { location.hash = query.next || '#/dashboard'; }, 0);
  }
  return `
  <div class="auth-page">
    <div class="auth-form-side">
      <div class="auth-box">
        <a class="brand" href="#/" style="margin-bottom:28px">
          ${brandDial()}
          <span>Timecard<small>Workforce OS</small></span>
        </a>
        <h1>Welcome back</h1>
        <p class="sub">Sign in to manage attendance, schedules and your team.</p>

        <form data-form="auth.login">
          <div class="field">
            <label for="loginUser">Username or email</label>
            <input class="input" id="loginUser" name="identifier" autocomplete="username" required placeholder="e.g. admin" />
          </div>
          <div class="field">
            <label for="loginPass">Password</label>
            <div class="pos-rel">
              <input class="input" id="loginPass" name="password" type="password" autocomplete="current-password" required placeholder="••••••••" style="padding-right:44px" />
              <button type="button" class="icon-btn" data-action="auth.eye" data-target="loginPass"
                aria-label="Show password" style="position:absolute;right:3px;top:3px;height:36px;width:36px">${ICONS.eye}</button>
            </div>
          </div>
          <button class="btn btn-primary btn-block btn-lg" type="submit" id="loginSubmit">Sign in ${ICONS.arrowRight}</button>
        </form>

        <p class="faint" style="font-size:12px;margin-top:10px;text-align:right">
          <a href="#/forgot">Forgot password?</a>
        </p>

        <div class="auth-demo">
          <strong>Demo accounts</strong>
          ${DEMO_ACCOUNTS.map((a) => `<div class="demo-row">
            <span><strong>${esc(a.label)}</strong> <span class="muted">${a.user} / ${a.pw}</span></span>
            <button type="button" data-action="auth.demo" data-user="${a.user}" data-pw="${a.pw}">Use</button>
          </div>`).join('')}
        </div>

        <div class="auth-signup-cta">
          <span>New to Timecard?</span>
          <a class="btn btn-primary btn-block" href="#/signup">Create an account ${ICONS.arrowRight}</a>
          <span class="faint" style="font-size:11.5px">Signup is free — you'll verify your email with a 6-digit code.</span>
        </div>
        <p style="margin-top:18px"><a href="#/" style="font-size:12.5px">← Back to the website</a></p>
      </div>
    </div>
    <aside class="auth-aside">
      <span class="chrome-orb" aria-hidden="true" style="width:420px;height:420px;right:-130px;bottom:-150px"></span>
      <div>
        <a class="brand" href="#/" style="color:#fff;margin-bottom:38px">
          ${brandDial()}
          <span>Timecard<small style="color:rgba(255,255,255,.5)">Workforce OS</small></span>
        </a>
        <h2>One source of truth for every hour worked.</h2>
        <p>Attendance, schedules, leave and insight — shared by the office dashboard and the mobile app.</p>
        <div class="aside-list">
          ${[
            ['Clock in with QR or GPS verification', 'shield'],
            ['See your hours, overtime and leave balance', 'chart'],
            ['Approve requests in a couple of taps', 'check'],
            ['Ask the AI assistant about your teams', 'sparkles'],
          ].map(([t, ic]) => `<div>${ICONS[ic]}<span>${esc(t)}</span></div>`).join('')}
        </div>
      </div>
      <div class="quote">
        “We closed the timesheet gap in a week. Managers finally see who is actually on shift.”
        <div style="margin-top:8px;color:rgba(255,255,255,.55);font-size:12px">Operations Director · 240-person logistics team</div>
      </div>
    </aside>
  </div>`;
}

export function loginMount({ query = {} } = {}) {
  initReveal(document);
  animateCounts(document);
  const form = document.querySelector('[data-form="auth.login"]');
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('button[type="submit"]');
      btn?.classList.add('loading');
      const data = new FormData(form);
      const result = await loginUser(data.get('identifier'), data.get('password'));
      btn?.classList.remove('loading');
      if (!result.ok) { toast(result.error, 'error', 'Sign in failed'); return; }
      toast(`Welcome back, ${result.user.name.split(' ')[0]}.`, 'success');
      location.hash = query.next || '#/dashboard';
      // Force a render when the hash did not change.
      window.dispatchEvent(new CustomEvent('tc:refresh'));
    });
  }
}

/* ---------------------------- Password strength -------------------------- */
const PW_RULES = [
  { key: 'length', label: 'At least 8 characters', test: (v) => v.length >= 8 },
  { key: 'lower', label: 'One lowercase letter (a–z)', test: (v) => /[a-z]/.test(v) },
  { key: 'upper', label: 'One uppercase letter (A–Z)', test: (v) => /[A-Z]/.test(v) },
  { key: 'number', label: 'One number (0–9)', test: (v) => /[0-9]/.test(v) },
  { key: 'symbol', label: 'One symbol (!@#$%…)', test: (v) => /[^A-Za-z0-9]/.test(v) },
];
const PW_LABELS = ['Too short', 'Weak', 'Fair', 'Good', 'Strong', 'Very strong'];

export function passwordMeterHtml(id) {
  return `
  <div class="pw-meter" id="${esc(id)}" data-score="0" data-level="0">
    <div class="pw-bars" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
    <div class="pw-head">
      <span>Password strength</span>
      <strong class="pw-verdict">Add your password</strong>
    </div>
    <ul class="pw-rules">
      ${PW_RULES.map((r) => `<li data-rule="${r.key}"><span class="pw-dot" aria-hidden="true"></span>${esc(r.label)}</li>`).join('')}
    </ul>
  </div>`;
}

/* Live requirement checklist + weak→strongest meter. Returns a getter so the
   submit handler can refuse a password that is long but easy to guess. */
export function attachPasswordMeter(input, meter) {
  if (!input || !meter) return () => ({ score: 0, value: '' });
  const verdict = meter.querySelector('.pw-verdict');
  const bars = [...meter.querySelectorAll('.pw-bars i')];
  const items = [...meter.querySelectorAll('.pw-rules li')];
  let score = 0;
  let lastVerdict = '';

  function update() {
    const value = input.value || '';
    const results = PW_RULES.map((r) => r.test(value));
    score = value ? results.filter(Boolean).length : 0;
    items.forEach((li, i) => li.classList.toggle('ok', Boolean(value) && results[i]));
    const filled = value ? Math.ceil((score / PW_RULES.length) * bars.length) : 0;
    bars.forEach((bar, i) => {
      const wasOn = bar.classList.contains('on');
      const on = i < filled;
      bar.classList.toggle('on', on);
      /* Re-pop only the bar that just lit up. */
      if (on && !wasOn) {
        bar.classList.remove('pop');
        void bar.offsetWidth;
        bar.classList.add('pop');
      }
    });
    const level = value ? score : 0;
    meter.dataset.score = String(score);
    meter.dataset.level = String(level);
    meter.classList.toggle('is-empty', !value);
    const label = value ? PW_LABELS[Math.min(score, PW_LABELS.length - 1)] : 'Add your password';
    if (verdict && label !== lastVerdict) {
      verdict.textContent = label;
      verdict.classList.remove('bump');
      void verdict.offsetWidth;
      verdict.classList.add('bump');
      lastVerdict = label;
    }
  }

  input.addEventListener('input', update);
  update();
  return () => ({ score, value: input.value || '' });
}

/* --------------------------- Verification effects ------------------------ */
/* Success draws a check inside a ring with a spark burst; failure draws an X
   and shakes the card. Both dismiss themselves — the caller decides what is
   allowed to happen underneath. */
export function verificationFx(state, { title, message = '' } = {}) {
  document.querySelectorAll('.verify-fx').forEach((n) => n.remove());
  const ok = state === 'success';
  const el = document.createElement('div');
  el.className = `verify-fx is-${ok ? 'success' : 'error'}`;
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'assertive');
  el.innerHTML = `
    <div class="vf-card">
      <div class="vf-ring">
        <span class="vf-burst" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span>
        <svg viewBox="0 0 64 64" aria-hidden="true">
          <circle class="vf-track" cx="32" cy="32" r="27" pathLength="100" />
          <circle class="vf-prog" cx="32" cy="32" r="27" pathLength="100" transform="rotate(-90 32 32)" />
          <path class="vf-mark" pathLength="100" d="${ok ? 'M20.5 33 L28.5 41 L44 24' : 'M23 23 L41 41 M41 23 L23 41'}" />
        </svg>
      </div>
      <strong class="vf-title">${esc(title || (ok ? 'Email verified' : 'Verification failed'))}</strong>
      ${message ? `<p class="vf-msg">${esc(message)}</p>` : ''}
    </div>`;
  document.body.appendChild(el);
  return {
    close: () => {
      el.classList.add('is-out');
      setTimeout(() => el.remove(), 320);
    },
  };
}

export function signup({ query = {} } = {}) {
  if (currentUser()) {
    setTimeout(() => { location.hash = '#/dashboard'; }, 0);
  }
  const cfg = (getSettings && getSettings()) || {};
  const catalogItems = DEPARTMENT_GROUPS.flatMap((g) => g.items);
  const companyDepts = (cfg.departments || []).filter((d) => !catalogItems.includes(d));
  const deptOptions = [
    ...(companyDepts.length ? [`<optgroup label="Your company">${companyDepts.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join('')}</optgroup>`] : []),
    ...DEPARTMENT_GROUPS.map((g) => `<optgroup label="${esc(g.group)}">${g.items.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join('')}</optgroup>`),
  ].join('');
  return `
  <div class="auth-page">
    <div class="auth-form-side">
      <div class="auth-box wide">
        <a class="brand" href="#/" style="margin-bottom:28px">
          ${brandDial()}
          <span>Timecard<small>Workforce OS</small></span>
        </a>
        <h1>Create your account</h1>
        <p class="sub">Join your team on Timecard. We'll email you a 6-digit verification code.</p>

        <form data-form="auth.signup" id="signupForm">
          <div id="suStep1">
            <div class="field">
              <label for="suName">Full name</label>
              <input class="input" id="suName" name="name" autocomplete="name" required placeholder="e.g. Aisha Bello" />
            </div>
            <div class="form-grid">
              <div class="field">
                <label for="suUser">Username</label>
                <input class="input" id="suUser" name="username" autocomplete="username" required placeholder="aisha.bello" />
              </div>
              <div class="field">
                <label for="suEmail">Email</label>
                <input class="input" id="suEmail" name="email" type="email" autocomplete="email" required placeholder="you@company.com" />
              </div>
            </div>
            <div class="form-section">
              <h4>Where you work</h4>
              <div class="form-grid">
                <div class="field">
                  <label for="suDept">Department / team *</label>
                  <select class="input" id="suDept" name="department" required>
                    ${deptOptions}
                  </select>
                </div>
                <div class="field">
                  <label for="suTitle">Type of work / position *</label>
                  <select class="input" id="suTitle" name="title" required>
                    ${JOB_TITLES.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join('')}
                  </select>
                </div>
                <div class="field">
                  <label for="suEmployment">Employment type</label>
                  <select class="input" id="suEmployment" name="employmentType">
                    ${EMPLOYMENT_TYPES.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join('')}
                  </select>
                </div>
                <div class="field">
                  <label for="suArrangement">Work arrangement</label>
                  <select class="input" id="suArrangement" name="workArrangement">
                    ${WORK_ARRANGEMENTS.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join('')}
                  </select>
                </div>
              </div>
            </div>

            <div class="form-section">
              <h4>Shift, break &amp; pay</h4>
              <div class="form-grid">
                <div class="field">
                  <label for="suShiftStart">Shift starts</label>
                  <input class="input" id="suShiftStart" name="shiftStart" type="time" value="${esc(cfg.workStart || '09:00')}" />
                </div>
                <div class="field">
                  <label for="suShiftEnd">Shift ends</label>
                  <input class="input" id="suShiftEnd" name="shiftEnd" type="time" value="${esc(cfg.workEnd || '18:00')}" />
                </div>
                <div class="field">
                  <label for="suBreak">Break length (minutes)</label>
                  <input class="input" id="suBreak" name="breakMinutes" type="number" min="0" max="240" step="5" value="${esc(cfg.breakMinutes ?? 60)}" />
                </div>
                <div class="field">
                  <label for="suDaily">Hours you work per day</label>
                  <input class="input" id="suDaily" name="dailyHours" type="number" min="1" max="16" step="0.5" value="8" />
                  <span class="hint">A normal working day. Five of them make your week.</span>
                </div>
                <div class="field full">
                  <label for="suRate">Hourly rate (optional)</label>
                  <input class="input" id="suRate" name="hourlyRate" type="number" min="0" step="0.5" placeholder="0.00" />
                  <span class="hint">Leave blank if your pay is set by your administrator.</span>
                </div>
                <div class="field full">
                  <label>Break rules</label>
                  <div class="check-stack">
                    <label class="check"><input type="checkbox" name="breakPaid" id="suBreakPaid" />
                      <span><strong>Break time is paid</strong><span>Your company pays for break time, so it counts as worked hours.</span></span></label>
                    <label class="check"><input type="checkbox" name="overtimeEligible" id="suOT" checked />
                      <span><strong>Overtime eligible</strong><span>Hours beyond the daily standard are paid as overtime.</span></span></label>
                  </div>
                </div>
              </div>
            </div>

            <div class="field">
              <label for="suPass">Password</label>
              <div class="pos-rel">
                <input class="input" id="suPass" name="password" type="password" autocomplete="new-password" required minlength="8" placeholder="8+ characters" style="padding-right:44px" />
                <button type="button" class="icon-btn" data-action="auth.eye" data-target="suPass"
                  aria-label="Show password" style="position:absolute;right:3px;top:3px;height:36px;width:36px">${ICONS.eye}</button>
              </div>
            </div>
            ${passwordMeterHtml('suPwMeter')}
            <div class="field" style="margin-top:14px">
              <label for="suPass2">Confirm password</label>
              <input class="input" id="suPass2" name="password2" type="password" autocomplete="new-password" required placeholder="Repeat password" />
              <span class="hint pw-match" id="suPwMatch"></span>
            </div>
            <button type="button" class="btn btn-primary btn-block btn-lg" id="suSendCode">Send verification code ${ICONS.arrowRight}</button>
          </div>

          <div id="suStep2" style="display:none">
            <div class="callout" style="margin-bottom:14px">${ICONS.mail}<span>We sent a 6-digit code to <strong id="suEmailEcho"></strong>. Enter it below to finish creating your account.</span></div>
            <div id="suDevCode" class="callout amber" style="display:none;margin-bottom:14px"></div>
            <div class="field">
              <label for="suCode">Verification code</label>
              <input class="input mono" id="suCode" name="code" inputmode="numeric" maxlength="6" placeholder="123456" required />
            </div>
            <div class="row" style="gap:8px">
              <button type="button" class="btn btn-ghost" id="suBack">Back</button>
              <button type="submit" class="btn btn-primary" style="flex:1" id="signupSubmit">Verify & create account ${ICONS.arrowRight}</button>
            </div>
            <p class="faint" style="font-size:11.5px;margin-top:12px">Didn't receive it? <a href="#" id="suResend">Resend code</a>.</p>
          </div>
        </form>

        <p class="faint" style="font-size:11.5px;margin-top:16px">
          Already have an account? <a href="#/login">Sign in</a> · <a href="#/forgot">Forgot password?</a>
        </p>
        <p style="margin-top:18px"><a href="#/" style="font-size:12.5px">← Back to the website</a></p>
      </div>
    </div>
    <aside class="auth-aside">
      <span class="chrome-orb" aria-hidden="true" style="width:420px;height:420px;right:-130px;bottom:-150px"></span>
      <div>
        <a class="brand" href="#/" style="color:#fff;margin-bottom:38px">
          ${brandDial()}
          <span>Timecard<small style="color:rgba(255,255,255,.5)">Workforce OS</small></span>
        </a>
        <h2>Start tracking time in minutes.</h2>
        <p>Create your account and clock in from any device. Your administrator can assign roles and departments later.</p>
        <div class="aside-list">
          ${[
            ['Email verification with a 6-digit code', 'shield'],
            ['Personal attendance history & leave balance', 'chart'],
            ['Works on web, PWA and mobile', 'check'],
            ['No credit card required', 'sparkles'],
          ].map(([t, ic]) => `<div>${ICONS[ic]}<span>${esc(t)}</span></div>`).join('')}
        </div>
      </div>
      <div class="quote">
        “We closed the timesheet gap in a week. Managers finally see who is actually on shift.”
        <div style="margin-top:8px;color:rgba(255,255,255,.55);font-size:12px">Operations Director · 240-person logistics team</div>
      </div>
    </aside>
  </div>`;
}

export function signupMount({ query = {} } = {}) {
  initReveal(document);
  animateCounts(document);
  const form = document.getElementById('signupForm');
  const step1 = document.getElementById('suStep1');
  const step2 = document.getElementById('suStep2');
  const sendBtn = document.getElementById('suSendCode');
  const backBtn = document.getElementById('suBack');
  const resend = document.getElementById('suResend');
  const emailEcho = document.getElementById('suEmailEcho');
  const passInput = document.getElementById('suPass');
  const pass2Input = document.getElementById('suPass2');
  const matchHint = document.getElementById('suPwMatch');
  const pwScore = attachPasswordMeter(passInput, document.getElementById('suPwMeter'));
  let pendingEmail = '';

  pass2Input?.addEventListener('input', () => {
    const a = passInput?.value || '';
    const b = pass2Input.value || '';
    if (!matchHint) return;
    matchHint.classList.toggle('ok', Boolean(b) && a === b);
    matchHint.classList.toggle('bad', Boolean(b) && a !== b);
    matchHint.textContent = !b ? '' : a === b ? 'Passwords match' : 'Passwords do not match yet';
  });

  async function sendCode() {
    const data = new FormData(form);
    const p1 = data.get('password');
    const p2 = data.get('password2');
    if (p1 !== p2) { toast('Passwords do not match.', 'error', 'Sign up failed'); return; }
    if (pwScore().score < 3) {
      toast('Use 8+ characters with lower and upper case, a number or a symbol.', 'warn', 'Password too weak');
      passInput?.focus();
      return;
    }
    sendBtn?.classList.add('loading');
    const result = await requestSignupCode({
      name: data.get('name'),
      username: data.get('username'),
      email: data.get('email'),
      department: data.get('department'),
      title: data.get('title'),
      employmentType: data.get('employmentType'),
      workArrangement: data.get('workArrangement'),
      shiftStart: data.get('shiftStart'),
      shiftEnd: data.get('shiftEnd'),
      /* The account stores weekly hours; the form asks for a working day, so a
         Monday-to-Friday week is five of them. */
      weeklyHours: Math.min(80, Math.max(1, (Number(data.get('dailyHours')) || 8) * 5)),
      breakMinutes: data.get('breakMinutes'),
      breakPaid: data.get('breakPaid') === 'on',
      overtimeEligible: data.get('overtimeEligible') === 'on',
      hourlyRate: data.get('hourlyRate'),
      password: p1,
    });
    sendBtn?.classList.remove('loading');
    if (!result.ok) { toast(result.error, 'error', 'Sign up failed'); return; }
    pendingEmail = String(data.get('email')).trim().toLowerCase();
    if (emailEcho) emailEcho.textContent = pendingEmail;
    if (result.devCode) {
      const devBox = document.getElementById('suDevCode');
      if (devBox) {
        devBox.style.display = '';
        devBox.innerHTML = `${ICONS.key || ICONS.info}<span><strong>EmailJS is not configured</strong>, so no email was sent. Your verification code is <strong style="font-family:var(--font-mono);font-size:15px;letter-spacing:.14em">${esc(result.devCode)}</strong> — type it below. Add your keys in Settings → Integrations, or in <code>js/config.js</code>, to send real codes.</span>`;
      }
      toast(`Verification code: ${result.devCode}`, 'info', 'EmailJS not configured — code shown on screen');
    } else if (result.sent) {
      toast('Verification code sent to your email.', 'success');
    }
    step1.style.display = 'none';
    step2.style.display = '';
  }

  sendBtn?.addEventListener('click', sendCode);
  resend?.addEventListener('click', (e) => { e.preventDefault(); sendCode(); });
  backBtn?.addEventListener('click', () => { step2.style.display = 'none'; step1.style.display = ''; });

  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('signupSubmit');
      btn?.classList.add('loading');
      const data = new FormData(form);
      const code = data.get('code');
      const result = await verifySignupCode(pendingEmail, code);
      btn?.classList.remove('loading');
      const codeInput = document.getElementById('suCode');
      codeInput?.addEventListener('input', () => codeInput.classList.remove('is-invalid'), { once: true });
      if (!result.ok) {
        codeInput?.classList.remove('is-invalid');
        void codeInput?.offsetWidth;
        codeInput?.classList.add('is-invalid');
        codeInput?.focus();
        const fx = verificationFx('error', { title: 'That code did not work', message: result.error });
        setTimeout(() => fx.close(), 2300);
        return;
      }
      const first = result.user.name.split(' ')[0];
      const fx = verificationFx('success', {
        title: 'Email verified',
        message: `Welcome, ${first}. Opening your workspace…`,
      });
      setTimeout(() => {
        fx.close();
        location.hash = '#/dashboard';
        window.dispatchEvent(new CustomEvent('tc:refresh'));
      }, 1250);
    });
  }
}

/* --------------------------------- Forgot password ----------------------- */
export function forgot({ query = {} } = {}) {
  if (currentUser()) { setTimeout(() => { location.hash = '#/dashboard'; }, 0); }
  return `
  <div class="auth-page">
    <div class="auth-form-side">
      <div class="auth-box">
        <a class="brand" href="#/" style="margin-bottom:28px">
          ${brandDial()}
          <span>Timecard<small>Workforce OS</small></span>
        </a>
        <h1>Reset your password</h1>
        <p class="sub">Enter your account email and we'll send a verification code.</p>

        <form data-form="auth.forgot" id="forgotForm">
          <div id="fpStep1">
            <div class="field">
              <label for="fpIdent">Username or email</label>
              <input class="input" id="fpIdent" name="identifier" autocomplete="username" required placeholder="you@company.com" />
            </div>
            <button type="button" class="btn btn-primary btn-block btn-lg" id="fpSend">Send reset code ${ICONS.arrowRight}</button>
          </div>
          <div id="fpStep2" style="display:none">
            <div class="callout" style="margin-bottom:14px">${ICONS.mail}<span>We sent a 6-digit code to <strong id="fpEmailEcho"></strong>.</span></div>
            <div id="fpDevCode" class="callout amber" style="display:none;margin-bottom:14px"></div>
            <div class="field">
              <label for="fpCode">Verification code</label>
              <input class="input mono" id="fpCode" name="code" inputmode="numeric" maxlength="6" placeholder="123456" required />
            </div>
            <div class="field">
              <label for="fpPass">New password</label>
              <input class="input" id="fpPass" name="password" type="password" autocomplete="new-password" required minlength="8" placeholder="8+ characters" />
            </div>
            ${passwordMeterHtml('fpPwMeter')}
            <div class="field">
              <label for="fpPass2">Confirm new password</label>
              <input class="input" id="fpPass2" name="password2" type="password" autocomplete="new-password" required placeholder="Repeat password" />
            </div>
            <div class="row" style="gap:8px">
              <button type="button" class="btn btn-ghost" id="fpBack">Back</button>
              <button type="submit" class="btn btn-primary" style="flex:1" id="fpSubmit">Reset password ${ICONS.arrowRight}</button>
            </div>
          </div>
        </form>

        <p class="faint" style="font-size:11.5px;margin-top:16px">
          Remembered it? <a href="#/login">Sign in</a> · <a href="#/signup">Create account</a>
        </p>
        <p style="margin-top:18px"><a href="#/" style="font-size:12.5px">← Back to the website</a></p>
      </div>
    </div>
    <aside class="auth-aside">
      <span class="chrome-orb" aria-hidden="true" style="width:420px;height:420px;right:-130px;bottom:-150px"></span>
      <div>
        <a class="brand" href="#/" style="color:#fff;margin-bottom:38px">
          ${brandDial()}
          <span>Timecard<small style="color:rgba(255,255,255,.5)">Workforce OS</small></span>
        </a>
        <h2>Reset your password.</h2>
        <p>We'll send a 6-digit code to your registered email. Codes expire after 10 minutes.</p>
      </div>
    </aside>
  </div>`;
}

export function forgotMount({ query = {} } = {}) {
  initReveal(document);
  animateCounts(document);
  const form = document.getElementById('forgotForm');
  const step1 = document.getElementById('fpStep1');
  const step2 = document.getElementById('fpStep2');
  const sendBtn = document.getElementById('fpSend');
  const backBtn = document.getElementById('fpBack');
  const emailEcho = document.getElementById('fpEmailEcho');
  const passInput = document.getElementById('fpPass');
  const pwScore = attachPasswordMeter(passInput, document.getElementById('fpPwMeter'));
  let pendingEmail = '';

  async function sendCode() {
    const data = new FormData(form);
    const ident = data.get('identifier');
    sendBtn?.classList.add('loading');
    const result = await requestPasswordReset(ident);
    sendBtn?.classList.remove('loading');
    if (!result.ok) { toast(result.error, 'error', 'Reset failed'); return; }
    pendingEmail = result.email;
    if (emailEcho) emailEcho.textContent = pendingEmail;
    if (result.devCode) {
      const devBox = document.getElementById('fpDevCode');
      if (devBox) {
        devBox.style.display = '';
        devBox.innerHTML = `${ICONS.key || ICONS.info}<span><strong>EmailJS is not configured.</strong> Your reset code is <strong style="font-family:var(--font-mono);font-size:15px;letter-spacing:.14em">${esc(result.devCode)}</strong>.</span>`;
      }
      toast(`Reset code: ${result.devCode}`, 'info', 'EmailJS not configured — code shown on screen');
    } else if (result.sent) {
      toast('Reset code sent to your email.', 'success');
    }
    step1.style.display = 'none';
    step2.style.display = '';
  }

  sendBtn?.addEventListener('click', sendCode);
  backBtn?.addEventListener('click', () => { step2.style.display = 'none'; step1.style.display = ''; });

  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('fpSubmit');
      const data = new FormData(form);
      const p1 = data.get('password');
      const p2 = data.get('password2');
      if (p1 !== p2) { toast('Passwords do not match.', 'error', 'Reset failed'); return; }
      if (pwScore().score < 3) {
        toast('Use 8+ characters with lower and upper case, a number or a symbol.', 'warn', 'Password too weak');
        passInput?.focus();
        return;
      }
      btn?.classList.add('loading');
      const result = await resetPasswordWithCode(pendingEmail, data.get('code'), p1);
      btn?.classList.remove('loading');
      const codeInput = document.getElementById('fpCode');
      codeInput?.addEventListener('input', () => codeInput.classList.remove('is-invalid'), { once: true });
      if (!result.ok) {
        codeInput?.classList.remove('is-invalid');
        void codeInput?.offsetWidth;
        codeInput?.classList.add('is-invalid');
        codeInput?.focus();
        const fx = verificationFx('error', { title: 'Reset code not accepted', message: result.error });
        setTimeout(() => fx.close(), 2300);
        return;
      }
      const fx = verificationFx('success', {
        title: 'Code verified',
        message: 'Password updated. Opening your workspace…',
      });
      setTimeout(() => {
        fx.close();
        location.hash = '#/dashboard';
        window.dispatchEvent(new CustomEvent('tc:refresh'));
      }, 1250);
    });
  }
}

/* --------------------------------- Actions -------------------------------- */
onAction('auth.demo', async (ds) => {
  const userInput = document.getElementById('loginUser');
  const passInput = document.getElementById('loginPass');
  if (userInput && passInput) {
    userInput.value = ds.user;
    passInput.value = ds.pw;
    userInput.dispatchEvent(new Event('input', { bubbles: true }));
  }
  const form = document.querySelector('[data-form="auth.login"]');
  form?.requestSubmit();
});

onAction('auth.eye', (ds, btn) => {
  const input = document.getElementById(ds.target);
  if (!input) return;
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  btn.innerHTML = show ? ICONS.eyeOff : ICONS.eye;
  btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
});

onAction('form:public.contact', (data, form) => {
  if (!data.name || !data.email || !data.message) {
    toast('Please fill in your name, email and message.', 'warn');
    return;
  }
  saveMessage(data);
  toast('Thanks — your message is in the workspace inbox.', 'success', 'Message sent');
  form.reset();
});
