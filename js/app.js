/* Timecard — application shell, router and top icon navigation */

import {
  $, $$, ICONS, esc, icon, toast, openModal, confirmDialog, toggleTheme, currentTheme,
  initReveal, animateCounts, initTooltips, debounce, closeModal, brandDial,
} from './core.js?v=50';
import {
  initDB, restoreSession, currentUser, can, endSession, unreadCount,
  allUsers, roleLabel, notificationsFor, visibleUsers, storageIsFull, syncNow,
} from './data.js?v=50';
import {
  actions, onAction, initActionDelegation, state, refreshApp, avatarHtml, roleChip,
} from './ui.js?v=50';
import { initMotion, applyMotion } from './motion.js?v=50';
import * as publicViews from './views/public.js?v=50';
import * as dashboardView from './views/dashboard.js?v=50';
import * as attendanceView from './views/attendance.js?v=50';
import * as peopleView from './views/people.js?v=50';
import * as insightsView from './views/insights.js?v=50';

const root = $('#app');

/* -------------------------------- Routes --------------------------------- */
const routes = {
  '/': { view: publicViews, key: 'landing', public: true, title: 'Workforce management, simplified' },
  '/about': { view: publicViews, key: 'about', public: true, title: 'About Timecard' },
  '/features': { view: publicViews, key: 'features', public: true, title: 'Platform features' },
  '/contact': { view: publicViews, key: 'contact', public: true, title: 'Contact' },
  '/login': { view: publicViews, key: 'login', public: true, title: 'Sign in' },
  '/signup': { view: publicViews, key: 'signup', public: true, title: 'Create account' },
  '/forgot': { view: publicViews, key: 'forgot', public: true, title: 'Reset password' },

  '/dashboard': { view: dashboardView, key: 'dashboard', title: 'Dashboard' },
  '/clock': { view: dashboardView, key: 'clock', title: 'Time clock' },
  '/profile': { view: dashboardView, key: 'profile', title: 'My profile' },

  '/attendance': { view: attendanceView, key: 'attendance', title: 'Attendance' },
  '/schedule': { view: attendanceView, key: 'schedule', title: 'Schedule' },

  '/employees': { view: peopleView, key: 'employees', perm: 'employees.view', title: 'Employees' },
  '/leave': { view: peopleView, key: 'leave', title: 'Leave' },
  '/users': { view: peopleView, key: 'users', perm: 'users.view', title: 'Users & roles' },

  '/reports': { view: insightsView, key: 'reports', perm: 'reports.view', title: 'Reports' },
  '/payroll': { view: insightsView, key: 'payroll', title: 'Payroll & salary' },
  '/salary': { view: insightsView, key: 'payroll', title: 'My salary' },
  '/assistant': { view: insightsView, key: 'assistant', title: 'AI assistant' },
  '/notifications': { view: insightsView, key: 'notifications', title: 'Notifications' },
  '/settings': { view: insightsView, key: 'settings', perm: 'settings.manage', title: 'Settings' },
  '/setup': { view: insightsView, key: 'setup', perm: 'settings.manage', title: 'Start your workspace' },
};

export const NAV_ITEMS = [
  { path: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { path: '/clock', label: 'Clock', icon: 'timer' },
  { path: '/attendance', label: 'Attendance', icon: 'clipboard' },
  { path: '/schedule', label: 'Schedule', icon: 'calendar' },
  { path: '/employees', label: 'Employees', icon: 'users', perm: 'employees.view' },
  { path: '/leave', label: 'Leave', icon: 'leave' },
  { path: '/reports', label: 'Reports', icon: 'chart', perm: 'reports.view' },
  { path: '/payroll', label: 'Payroll', icon: 'briefcase' },
  { path: '/assistant', label: 'Assistant', icon: 'sparkles' },
];

const MORE_ITEMS = [
  { path: '/notifications', label: 'Notifications', icon: 'bell' },
  { path: '/profile', label: 'My profile', icon: 'user' },
  { path: '/employees', label: 'Employees', icon: 'users', perm: 'employees.view' },
  { path: '/reports', label: 'Reports', icon: 'chart', perm: 'reports.view' },
  { path: '/salary', label: 'My salary', icon: 'briefcase' },
  { path: '/assistant', label: 'AI assistant', icon: 'sparkles' },
  { path: '/users', label: 'Users & roles', icon: 'shield', perm: 'users.view' },
  { path: '/settings', label: 'Settings', icon: 'settings', perm: 'settings.manage' },
];

function currentPath() {
  return (location.hash.replace(/^#/, '') || '/').split('?')[0];
}

export function navigate(path) {
  if (currentPath() === path.split('?')[0]) route();
  else location.hash = path;
}

/* --------------------------------- Shell --------------------------------- */
function brandMark() {
  return brandDial();
}

function navHtml(activePath) {
  const user = currentUser();
  const unread = unreadCount(user);
  return NAV_ITEMS.filter((item) => !item.perm || can(item.perm, user)).map((item) => `
    <a class="nav-link ${activePath === item.path ? 'is-active' : ''}" href="#${item.path}"
       data-tip="${esc(item.label)}" aria-label="${esc(item.label)}" ${activePath === item.path ? 'aria-current="page"' : ''}>
      ${ICONS[item.icon]}
      <span class="nav-label">${esc(item.label)}</span>
      ${item.path === '/notifications' && unread ? `<span class="nav-badge">${unread > 9 ? '9+' : unread}</span>` : ''}
    </a>`).join('');
}

function bottomNavHtml(activePath) {
  const item = (path, label, iconName) => `
    <a class="bn-item ${activePath === path ? 'is-active' : ''}" href="#${path}">
      ${ICONS[iconName]}<span>${label}</span></a>`;
  return `<div class="bn-inner">
    ${item('/dashboard', 'Home', 'dashboard')}
    ${item('/attendance', 'Attendance', 'clipboard')}
    <a class="bn-item bn-center ${activePath === '/clock' ? 'is-active' : ''}" href="#/clock" aria-label="Time clock">
      ${ICONS.timer}<span>Clock</span></a>
    ${item('/schedule', 'Schedule', 'calendar')}
    <button class="bn-item" data-action="ui.more" aria-label="More navigation">${ICONS.more}<span>More</span></button>
  </div>`;
}

function shell(activePath, contentHtml) {
  const user = currentUser();
  const unread = unreadCount(user);
  const theme = currentTheme();
  const isEmployee = !can('employees.view', user);
  return `
  <div class="shell">
    <header class="topbar" id="topbar">
      <div class="topbar-inner">
        <a class="brand" href="#/dashboard" aria-label="Timecard home">
          ${brandMark()}
          <span>Timecard<small>Workforce OS</small></span>
        </a>

        <nav class="nav" aria-label="Primary">${navHtml(activePath)}</nav>

        <div class="topbar-right">
          <div class="search-wrap pos-rel">
            <div class="search-box">
              ${ICONS.search}
              <input id="globalSearch" type="search" placeholder="Search people…" aria-label="Search employees" autocomplete="off" />
            </div>
            <div id="searchResults" class="dropdown hidden" style="width:330px;right:0;left:auto"></div>
          </div>

          <a class="icon-btn" href="#/notifications" data-tip="Notifications" aria-label="Notifications">
            ${ICONS.bell}${unread ? '<span class="dot"></span>' : ''}
          </a>

          <button class="icon-btn" data-action="ui.theme" data-tip="Switch theme" aria-label="Switch colour theme" id="themeBtn">
            ${theme === 'dark' ? ICONS.sun : ICONS.moon}
          </button>

          <div class="profile-wrap pos-rel">
            <button class="profile-btn" data-action="ui.menu" aria-haspopup="menu" aria-expanded="false">
              ${avatarHtml(user)}
              <span class="who"><strong>${esc(user.name)}</strong><span>${esc(roleLabel(user.role))}</span></span>
              ${ICONS.chevronDown}
            </button>
            <div class="dropdown hidden" id="profileMenu" role="menu">
              <div class="dropdown-head">
                <strong>${esc(user.name)}</strong>
                <span>${esc(user.email)}</span>
              </div>
              <a class="dropdown-item" href="#/profile" role="menuitem">${ICONS.user}<span>My profile</span></a>
              <a class="dropdown-item" href="#/notifications" role="menuitem">${ICONS.bell}<span>Notifications ${unread ? `<span class="chip accent" style="margin-left:auto">${unread}</span>` : ''}</span></a>
              ${isEmployee ? '' : `<a class="dropdown-item" href="#/employees" role="menuitem">${ICONS.users}<span>Employees</span></a>`}
              ${can('reports.view', user) ? `<a class="dropdown-item" href="#/reports" role="menuitem">${ICONS.chart}<span>Reports</span></a>` : ''}
              ${can('users.view', user) ? `<a class="dropdown-item" href="#/users" role="menuitem">${ICONS.shield}<span>Users & roles</span></a>` : ''}
              ${can('settings.manage', user) ? `<a class="dropdown-item" href="#/settings" role="menuitem">${ICONS.settings}<span>Settings</span></a>` : ''}
              <div class="dropdown-sep"></div>
              <button class="dropdown-item danger" data-action="ui.logout" role="menuitem">${ICONS.logout}<span>Sign out</span></button>
            </div>
          </div>
        </div>
      </div>
    </header>

    <main id="main" class="page page-fade">${contentHtml}</main>

    <nav class="bottom-nav" aria-label="Mobile">${bottomNavHtml(activePath)}</nav>
  </div>`;
}

/* -------------------------------- Router --------------------------------- */
let rendering = false;

function route() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = raw.split('?');
  const query = Object.fromEntries(new URLSearchParams(qs || ''));
  const entry = routes[path] || routes['/dashboard'];
  const actualPath = routes[path] ? path : '/dashboard';

  if (entry.public) {
    document.body.classList.remove('is-app');
    root.innerHTML = entry.view[entry.key]({ query });
    if (typeof entry.view[`${entry.key}Mount`] === 'function') entry.view[`${entry.key}Mount`]({ query });
    document.title = `${entry.title} · Timecard`;
    window.scrollTo({ top: 0 });
    applyMotion(root);
    initReveal(root);
    animateCounts(root);
    return;
  }

  const user = currentUser();
  if (!user) {
    history.replaceState(null, '', `#/login?next=${encodeURIComponent(actualPath)}`);
    root.innerHTML = publicViews.login({ query: { next: actualPath } });
    publicViews.loginMount?.({ query: { next: actualPath } });
    document.title = 'Sign in · Timecard';
    return;
  }

  if (entry.perm && !can(entry.perm, user)) {
    toast('You do not have access to that page.', 'error', 'Restricted');
    navigate('/dashboard');
    return;
  }

  rendering = true;
  const content = entry.view[entry.key]({ query, user });
  root.innerHTML = shell(actualPath, content);
  if (typeof entry.view[`${entry.key}Mount`] === 'function') entry.view[`${entry.key}Mount`]({ query, user });
  document.title = `${entry.title} · Timecard`;
  applyMotion(root);
  initReveal(root);
  animateCounts(root);
  mountShell();
  rendering = false;
  window.scrollTo({ top: 0, behavior: 'auto' });
}

window.addEventListener('hashchange', route);
window.addEventListener('tc:refresh', route);

/* ------------------------------ Cloud sync ------------------------------- */
/* Reconnect is the moment offline work goes up, and the minute timer is what
   pulls in what other devices did while this one sat open. */
function syncQuietly() { syncNow().catch(() => {}); }
window.addEventListener('online', () => {
  toast('Back online — sending what changed here.', 'info', 'Reconnecting');
  syncQuietly();
});
window.addEventListener('offline', () => toast('Offline — your work is saved on this device and will sync later.', 'info', 'Offline'));
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncQuietly(); });
setInterval(syncQuietly, 60000);

/* ------------------------------ Shell actions ---------------------------- */
onAction('ui.theme', () => {
  const next = toggleTheme();
  const btn = $('#themeBtn');
  if (btn) btn.innerHTML = next === 'dark' ? ICONS.sun : ICONS.moon;
});

onAction('ui.menu', (ds, el) => {
  const menu = $('#profileMenu');
  if (!menu) return;
  const open = menu.classList.toggle('hidden') === false;
  el.setAttribute('aria-expanded', String(open));
});

onAction('ui.more', () => {
  const user = currentUser();
  const items = MORE_ITEMS.filter((i) => !i.perm || can(i.perm, user));
  openModal({
    title: 'All pages',
    subtitle: 'Jump to any part of the workspace',
    size: 'narrow',
    body: `<div class="list">
      ${items.map((i) => `<a class="list-item" href="#${i.path}" data-modal-close style="text-decoration:none;color:inherit">
        <span class="kpi-icon" style="width:34px;height:34px">${ICONS[i.icon]}</span>
        <span class="li-main"><strong>${esc(i.label)}</strong></span>
        <span class="faint">${ICONS.chevronRight}</span>
      </a>`).join('')}
      <button class="list-item" data-action="ui.logout" style="border:0;background:transparent;text-align:left">
        <span class="kpi-icon" style="width:34px;height:34px;background:var(--red-soft);color:var(--red)">${ICONS.logout}</span>
        <span class="li-main"><strong>Sign out</strong></span>
      </button>
    </div>`,
  });
});

onAction('ui.logout', () => {
  confirmDialog({
    title: 'Sign out of Timecard?',
    message: 'Your data stays saved on this device. You can sign back in at any time.',
    confirmText: 'Sign out',
    danger: false,
    onConfirm: () => {
      endSession();
      toast('You have been signed out.', 'success');
      navigate('/');
    },
  });
});

/* ------------------------------- Search ---------------------------------- */
function renderSearchResults(term) {
  const box = $('#searchResults');
  if (!box) return;
  const q = term.trim().toLowerCase();
  if (!q) { box.classList.add('hidden'); return; }
  const user = currentUser();
  const people = visibleUsers(user).filter((u) => (
    u.name.toLowerCase().includes(q)
    || u.department.toLowerCase().includes(q)
    || (u.title || '').toLowerCase().includes(q)
    || u.employeeId.toLowerCase().includes(q)
  )).slice(0, 5);
  const pages = Object.entries(routes)
    .filter(([path, entry]) => !entry.public && entry.title.toLowerCase().includes(q))
    .filter(([, entry]) => !entry.perm || can(entry.perm, user))
    .slice(0, 3);

  if (!people.length && !pages.length) {
    box.innerHTML = `<div style="padding:14px;font-size:12.5px" class="muted">No matches for “${esc(term)}”</div>`;
  } else {
    box.innerHTML = `
      ${people.map((p) => `<a class="dropdown-item" href="#/employees?q=${encodeURIComponent(p.name)}">
        ${avatarHtml(p, 'sm')}
        <span style="min-width:0"><strong style="display:block;font-size:13px" class="truncate">${esc(p.name)}</strong>
        <span style="font-size:11px;color:var(--text-faint)">${esc(p.title || p.department)}</span></span>
      </a>`).join('')}
      ${people.length && pages.length ? '<div class="dropdown-sep"></div>' : ''}
      ${pages.map(([path, entry]) => `<a class="dropdown-item" href="#${path}">${ICONS.arrowRight}<span>Go to ${esc(entry.title)}</span></a>`).join('')}`;
  }
  box.classList.remove('hidden');
}

function mountShell() {
  const search = $('#globalSearch');
  if (search) {
    const onInput = debounce(() => renderSearchResults(search.value), 120);
    search.addEventListener('input', onInput);
    search.addEventListener('focus', () => { if (search.value) renderSearchResults(search.value); });
    search.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { search.value = ''; $('#searchResults')?.classList.add('hidden'); search.blur(); }
    });
  }
  const topbar = $('#topbar');
  if (topbar) {
    const onScroll = () => topbar.classList.toggle('is-scrolled', window.scrollY > 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }
}

/* Close menus when clicking elsewhere */
document.addEventListener('click', (e) => {
  if (!e.target.closest('.profile-wrap')) {
    $('#profileMenu')?.classList.add('hidden');
    document.querySelector('.profile-btn')?.setAttribute('aria-expanded', 'false');
  }
  if (!e.target.closest('.search-wrap')) $('#searchResults')?.classList.add('hidden');
});

document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    const s = $('#globalSearch');
    if (s) { s.focus(); s.select(); }
    return;
  }
  if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
    const active = document.activeElement;
    if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT')) return;
    e.preventDefault();
    const s = $('#globalSearch');
    if (s) { s.focus(); s.select(); }
    return;
  }
  if (e.key === '?' && !e.metaKey && !e.ctrlKey && !e.altKey) {
    const active = document.activeElement;
    if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT')) return;
    e.preventDefault();
    openModal({
      title: 'Keyboard shortcuts',
      size: 'narrow',
      body: `<div class="list">
        <div class="list-item"><kbd>⌘K</kbd><div class="li-main"><strong>Focus search</strong></div></div>
        <div class="list-item"><kbd>/</kbd><div class="li-main"><strong>Focus search</strong></div></div>
        <div class="list-item"><kbd>g d</kbd><div class="li-main"><strong>Go to dashboard</strong></div></div>
        <div class="list-item"><kbd>g c</kbd><div class="li-main"><strong>Go to clock</strong></div></div>
        <div class="list-item"><kbd>g a</kbd><div class="li-main"><strong>Go to attendance</strong></div></div>
        <div class="list-item"><kbd>t</kbd><div class="li-main"><strong>Toggle theme</strong></div></div>
        <div class="list-item"><kbd>?</kbd><div class="li-main"><strong>Show this help</strong></div></div>
        <div class="list-item"><kbd>Esc</kbd><div class="li-main"><strong>Close modal / menu</strong></div></div>
      </div>`,
    });
  }
  if (e.key === 't' && !e.metaKey && !e.ctrlKey && !e.altKey) {
    const active = document.activeElement;
    if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT')) return;
    toggleTheme();
    const btn = $('#themeBtn');
    if (btn) btn.innerHTML = currentTheme() === 'dark' ? ICONS.sun : ICONS.moon;
  }
});

// g-key navigation sequences
let gPending = false;
let gTimer = null;
document.addEventListener('keydown', (e) => {
  const active = document.activeElement;
  if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT')) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (gPending) {
    gPending = false; clearTimeout(gTimer);
    if (e.key === 'd') navigate('/dashboard');
    if (e.key === 'c') navigate('/clock');
    if (e.key === 'a') navigate('/attendance');
    if (e.key === 's') navigate('/schedule');
    if (e.key === 'l') navigate('/leave');
    if (e.key === 'r') navigate('/reports');
    return;
  }
  if (e.key === 'g') { gPending = true; gTimer = setTimeout(() => { gPending = false; }, 900); }
});

/* --------------------------------- Boot ---------------------------------- */
/* The browser quota is a shared resource: if a write ever fails, say so once
   instead of letting the app look like it saved. */
let storageWarned = false;
function notifyStorageFull() {
  if (storageWarned) return;
  storageWarned = true;
  toast('Browser storage is full, so changes are kept in the offline database. Export a backup and remove a cover photo to free space.', 'error', 'Storage full');
}

async function boot() {
  initActionDelegation();
  initTooltips(document);
  window.addEventListener('tc:storage-full', notifyStorageFull);

  // PWA: service worker + install prompt + offline banner
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    // On mobile, let the browser show its native install prompt instead of
    // our floating button, which overlaps the bottom navigation and content.
    if (window.matchMedia('(max-width: 860px)').matches) return;
    e.preventDefault();
    window.__tcInstallPrompt = e;
    const btn = document.createElement('button');
    btn.className = 'btn btn-primary btn-sm';
    btn.textContent = 'Install app';
    btn.style.position = 'fixed';
    btn.style.bottom = '92px';
    btn.style.right = '16px';
    btn.style.zIndex = '120';
    btn.addEventListener('click', async () => {
      const p = window.__tcInstallPrompt;
      if (!p) return;
      p.prompt();
      await p.userChoice;
      window.__tcInstallPrompt = null;
      btn.remove();
    });
    document.body.appendChild(btn);
    setTimeout(() => btn.remove(), 12000);
  });
  const updateOffline = () => {
    let banner = document.getElementById('offlineBanner');
    if (!navigator.onLine) {
      if (!banner) {
        banner = document.createElement('div');
        banner.id = 'offlineBanner';
        banner.className = 'notice-bar';
        banner.style.position = 'fixed';
        banner.style.top = '84px';
        banner.style.left = '50%';
        banner.style.transform = 'translateX(-50%)';
        banner.style.zIndex = '110';
        banner.innerHTML = `${ICONS.wifiOff}<span>You are offline. Changes are saved locally.</span>`;
        document.body.appendChild(banner);
      }
    } else if (banner) banner.remove();
  };
  window.addEventListener('online', updateOffline);
  window.addEventListener('offline', updateOffline);
  updateOffline();
  root.innerHTML = `<div class="splash" id="splash">
    <div class="splash-inner">
      <div class="splash-dial">${brandDial()}</div>
      <div class="splash-name">Timecard</div>
      <div class="splash-tag">Workforce OS</div>
      <div class="splash-bar"><span></span></div>
    </div>
  </div>`;
  try {
    // Never let a slow or blocked storage backend leave the splash on screen forever.
    await Promise.race([
      initDB(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Database initialisation timed out')), 10000)),
    ]);
  } catch (e) {
    console.error(e);
    const splashEl = document.getElementById('splash');
    if (splashEl) splashEl.remove();
    root.innerHTML = `<div class="page"><div class="card">
      <h2>${/timed out/i.test(e?.message || '') ? 'Storage is taking too long' : 'Storage unavailable'}</h2>
      <p class="muted">${esc(e?.message || 'Timecard needs local storage to run. Enable it and reload.')}</p>
      <button class="btn btn-primary" onclick="location.reload()">Retry</button>
    </div></div>`;
    return;
  }
  const splash = document.getElementById('splash');
  if (splash) { splash.classList.add('splash-out'); setTimeout(() => splash.remove(), 240); }
  if (storageIsFull()) notifyStorageFull();
  restoreSession();
  if (!location.hash) location.hash = currentUser() ? '#/dashboard' : '#/';
  initMotion();
  route();
  mountShell();
  /* Push anything left over from a previous offline session, then pull. */
  syncQuietly();
}

boot();

export { route };
