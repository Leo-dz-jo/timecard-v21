/* Timecard — shared UI helpers, action registry and view state */

import { esc, initials, icon, ICONS, fmtDur, $ } from './core.js?v=50';

/* ------------------------------ Action bus ------------------------------- */
export const actions = {};

export function onAction(name, fn) { actions[name] = fn; }

export function initActionDelegation() {
  document.addEventListener('click', (e) => {
    const target = e.target.closest('[data-action]');
    if (!target) return;
    const fn = actions[target.dataset.action];
    if (!fn) return;
    if (target.tagName === 'A' && target.getAttribute('href')) return;
    e.preventDefault();
    fn(target.dataset, target, e);
  });

  document.addEventListener('submit', (e) => {
    const form = e.target.closest('[data-form]');
    if (!form) return;
    e.preventDefault();
    const fn = actions[`form:${form.dataset.form}`];
    if (!fn) return;
    const data = Object.fromEntries(new FormData(form).entries());
    form.querySelectorAll('input[type="checkbox"]').forEach((c) => { data[c.name] = c.checked; });
    fn(data, form);
  });

  document.addEventListener('change', (e) => {
    const target = e.target.closest('[data-change]');
    if (!target) return;
    const fn = actions[target.dataset.change];
    if (fn) fn(target.dataset, target, e);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('[data-enter]')) {
      e.preventDefault();
      const fn = actions[e.target.dataset.enter];
      if (fn) fn(e.target.dataset, e.target, e);
    }
  });
}

export function refreshApp() {
  window.dispatchEvent(new CustomEvent('tc:refresh'));
}

/* ------------------------------ View state ------------------------------- */
export const state = {
  attendance: { page: 1, q: '', dept: 'all', status: 'all', range: 'week', sort: 'date', dir: 'desc', who: 'all' },
  employees: { page: 1, q: '', dept: 'all', status: 'all', sort: 'name', dir: 'asc' },
  leave: { tab: null, status: 'all' },
  reports: { range: 'month', dept: 'all' },
  payroll: { period: '15', dept: 'all', taxRate: 10, otMultiplier: 1.25, lateDeduction: 1 },
  schedule: { weekOffset: 0, view: 'week', dept: 'all', employeeId: null },
  notifications: { filter: 'all' },
  assistant: { messages: [] },
  settings: { tab: 'company' },
  users: { page: 1, q: '' },
  clock: { tab: 'today' },
};

export function resetViewState() {
  state.attendance.page = 1;
  state.employees.page = 1;
  state.users.page = 1;
}

/* ------------------------------- Helpers --------------------------------- */
export function hueFor(name) {
  let h = 0;
  for (let i = 0; i < String(name).length; i++) h = (h * 31 + String(name).charCodeAt(i)) % 360;
  return h;
}

export function avatarHtml(user, cls = '') {
  if (!user) return `<span class="avatar ${cls}">?</span>`;
  if (user.avatar) {
    /* A GIF plays itself; a clip loops muted, like a live photo. */
    const media = /^data:video\//i.test(user.avatar)
      ? `<video class="avatar-clip" src="${esc(user.avatar)}" muted loop autoplay playsinline preload="metadata" aria-hidden="true" onerror="this.remove()"></video>`
      : `<img src="${esc(user.avatar)}" alt="" loading="lazy" decoding="async" />`;
    return `<span class="avatar ${cls} has-photo" title="${esc(user.name)}">${media}</span>`;
  }
  const h = hueFor(user.name);
  const style = `background:linear-gradient(140deg, hsl(${h} 62% 42%), hsl(${(h + 42) % 360} 64% 30%))`;
  return `<span class="avatar ${cls}" style="${style}" title="${esc(user.name)}">${esc(initials(user.name))}</span>`;
}

/* The cover is a CSS-driven scene: three layers the stylesheet animates per
   preset. A photo cover paints the image instead and leaves the layers still. */
export function coverHtml(user, { preset = '', motion = null, image = null, cls = '' } = {}) {
  const cover = user?.cover || {};
  const chosen = preset || cover.preset || 'aurora';
  const animated = motion === null ? cover.motion !== false : !!motion;
  const photo = image === null ? (cover.type === 'image' ? cover.image || '' : '') : image;
  const clip = /^data:video\//i.test(photo);
  const attrs = [
    `class="cover-media ${cls}"`,
    `data-preset="${esc(chosen)}"`,
    `data-motion="${animated ? 'on' : 'off'}"`,
    clip ? 'data-clip="1"' : '',
    photo && !clip ? `style="background-image:url('${esc(photo)}')"` : '',
    'aria-hidden="true"',
  ].filter(Boolean).join(' ');
  const video = clip
    ? `<video class="cv-clip" src="${esc(photo)}" muted loop autoplay playsinline preload="metadata" onerror="this.remove()"></video>`
    : '';
  return `<div ${attrs}>${video}<i class="cv-layer cv-a"></i><i class="cv-layer cv-b"></i><i class="cv-layer cv-c"></i></div>`;
}

const STATUS_MAP = {
  present: ['teal', 'Present'],
  working: ['accent', 'On the clock'],
  late: ['amber', 'Late'],
  absent: ['red', 'Absent'],
  leave: ['violet', 'On leave'],
  pending: ['amber', 'Pending'],
  approved: ['teal', 'Approved'],
  rejected: ['red', 'Declined'],
  active: ['teal', 'Active'],
  suspended: ['amber', 'Suspended'],
  inactive: ['red', 'Inactive'],
};

export function statusChip(status) {
  const [tone, label] = STATUS_MAP[status] || ['', status || 'Unknown'];
  return `<span class="chip ${tone}">${esc(label)}</span>`;
}

export function roleChip(role) {
  const map = { admin: 'navy', hr: 'violet', manager: 'accent', employee: '' };
  const label = { admin: 'Admin', hr: 'HR', manager: 'Manager', employee: 'Employee' }[role] || role;
  return `<span class="chip ${map[role] || ''} role-pill">${esc(label)}</span>`;
}

export function kpiCard({ label, value, icon: iconName = 'chart', tone = '', foot = '', count = null, decimals = 0, suffix = '', prefix = '' }) {
  const numeric = count !== null && Number.isFinite(Number(count));
  return `
  <div class="kpi ${tone}">
    <div class="kpi-head">
      <span class="kpi-label">${esc(label)}</span>
      <span class="kpi-icon">${ICONS[iconName] || ICONS.chart}</span>
    </div>
    <div class="kpi-value">${numeric
      ? `<span data-count="${count}" data-count-decimals="${decimals}" data-count-prefix="${esc(prefix)}" data-count-suffix="${esc(suffix)}">${esc(prefix)}0${esc(suffix)}</span>`
      : value}</div>
    ${foot ? `<div class="kpi-foot">${foot}</div>` : ''}
  </div>`;
}

export function pageHead({ eyebrow = '', title, sub = '', actionsHtml = '' }) {
  return `
  <div class="page-head reveal">
    <div>
      ${eyebrow ? `<span class="eyebrow">${esc(eyebrow)}</span>` : ''}
      <h1>${title}</h1>
      ${sub ? `<p class="sub">${sub}</p>` : ''}
    </div>
    ${actionsHtml ? `<div class="page-actions">${actionsHtml}</div>` : ''}
  </div>`;
}

export function emptyState({ iconName = 'info', title, text = '', actionHtml = '' }) {
  return `<div class="empty-state">
    <span class="icon">${icon(iconName)}</span>
    <strong>${esc(title)}</strong>
    ${text ? `<p>${esc(text)}</p>` : ''}
    ${actionHtml}
  </div>`;
}

export function pager(total, page, perPage, actionName) {
  const pages = Math.max(1, Math.ceil(total / perPage));
  const from = total === 0 ? 0 : (page - 1) * perPage + 1;
  const to = Math.min(total, page * perPage);
  const buttons = [];
  const start = Math.max(1, Math.min(page - 2, pages - 4));
  const end = Math.min(pages, start + 4);
  for (let p = start; p <= end; p++) {
    buttons.push(`<button data-action="${actionName}" data-page="${p}" class="${p === page ? 'is-active' : ''}" aria-label="Page ${p}">${p}</button>`);
  }
  return `<div class="pager">
    <span>Showing <strong>${from}–${to}</strong> of <strong>${total}</strong></span>
    <div class="pager-btns">
      <button data-action="${actionName}" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''} aria-label="Previous page">${'‹'}</button>
      ${buttons.join('')}
      <button data-action="${actionName}" data-page="${page + 1}" ${page >= pages ? 'disabled' : ''} aria-label="Next page">${'›'}</button>
    </div>
  </div>`;
}

export function sortHeader(label, key, currentKey, dir, actionName) {
  const active = currentKey === key;
  return `<th class="sortable ${active ? 'is-sorted' : ''}" data-action="${actionName}" data-sort="${key}" scope="col">
    ${esc(label)}<span class="sort-arrow">${active ? (dir === 'asc' ? '▲' : '▼') : '↕'}</span></th>`;
}

export function barRows(items, { max, format = (v) => v } = {}) {
  const top = max || Math.max(...items.map((i) => i.value), 1);
  return items.map((i) => `
    <div class="bar-row">
      <span class="truncate" title="${esc(i.label)}">${esc(i.label)}</span>
      <span class="br-track"><span class="br-fill" style="width:${Math.max(2, (i.value / top) * 100).toFixed(1)}%;${i.color ? `background:${i.color}` : ''}"></span></span>
      <span class="br-val">${esc(format(i.value))}</span>
    </div>`).join('');
}

export function avatarWithName(user, sub = '') {
  if (!user) return '—';
  return `<div class="row" style="gap:9px;min-width:0">
    ${avatarHtml(user, 'sm')}
    <div style="min-width:0">
      <div class="cell-main truncate">${esc(user.name)}</div>
      ${sub ? `<div class="cell-sub truncate">${esc(sub)}</div>` : ''}
    </div>
  </div>`;
}

export function durationCell(mins) {
  return `<span class="mono tnum">${fmtDur(mins)}</span>`;
}

export const DEPT_TONE = {
  Engineering: 'accent', Sales: 'teal', Operations: 'amber', Finance: 'violet', Support: 'navy', People: 'accent',
};
export function deptChip(dept) {
  return `<span class="chip ${DEPT_TONE[dept] || ''}">${esc(dept)}</span>`;
}
