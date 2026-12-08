/* Timecard — dashboard, time clock and profile views */

import {
  esc, ICONS, toast, openModal, closeModal, confirmDialog,
  fmtDur, fmtTime12, fmtDay, relDay, todayISO, addDays, startOfWeek,
  clock12, fmtLong, barChart, donutChart, imageToDataUrl, fileToDataUrl,
} from '../core.js?v=50';
import {
  currentUser, can, allUsers, userById, settings, todayRecord, recordStats, shiftWindow,
  onBreak, clockIn, clockOut, toggleBreak, leaveBalance, LEAVE_TYPES, notificationsFor,
  announcements, recordsFor, recordsInRange, shiftsFor, attendanceSummary, visibleUsers, visibleUserIds,
  todaySnapshot, departmentBreakdown, requestCorrection, updateEmployee, changePassword,
  logAudit, save, unreadCount, leaveAll, correctionsAll, setProfileMedia, profileMediaUsage, COVER_PRESETS,
  MEDIA_ANIM_LIMIT, MEDIA_LIMIT,
} from '../data.js?v=50';
import {
  onAction, state, pageHead, kpiCard, avatarHtml, statusChip, emptyState, barRows,
  deptChip, refreshApp, sortHeader, pager, roleChip, coverHtml,
} from '../ui.js?v=50';
import { photoSet, photoGet } from '../db.js?v=50';

/* ------------------------------- Helpers --------------------------------- */
function coverLabel(id) {
  return COVER_PRESETS.find((p) => p.id === id)?.label || 'Aurora';
}

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

/* Salary basis for the employee dashboard card (Mon–Fri working days). */
function salarySnapshot(user) {
  const hourly = Number(user.hourlyRate) || 0;
  const daily = hourly * (Number(settings().standardHours) || 8);
  const t = todayISO();
  const [y, m] = t.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  const from = `${y}-${String(m).padStart(2, '0')}-01`;
  const to = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  let monthDays = 0;
  let semiDays = 0;
  for (let d = 1; d <= lastDay; d++) {
    const wd = new Date(y, m - 1, d).getDay();
    if (wd === 0 || wd === 6) continue;
    monthDays += 1;
    if (d <= 15) semiDays += 1;
  }
  const money = (n) => `₱${Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return { hourly, daily, monthBase: daily * monthDays, semiBase: daily * semiDays, from, to, monthDays };
}

function weekMinutes(user, from = startOfWeek(todayISO())) {
  return recordsFor(user.id, from, todayISO()).reduce((sum, rec) => {
    const st = recordStats(rec, user, rec.date);
    return sum + (st.status === 'present' || st.status === 'late' ? st.worked : 0);
  }, 0);
}

function monthOvertime(user) {
  const from = todayISO().slice(0, 7) + '-01';
  return recordsFor(user.id, from, todayISO()).reduce((sum, rec) => sum + recordStats(rec, user, rec.date).overtime, 0);
}

function attendanceRate(user, days = 30) {
  const from = addDays(todayISO(), -days);
  const recs = recordsFor(user.id, from, todayISO()).filter((r) => r.type !== 'leave');
  if (!recs.length) return 0;
  const present = recs.filter((r) => recordStats(r, user, r.date).status !== 'absent').length;
  return Math.round((present / recs.length) * 100);
}

export function startClockTicker() {
  stopClockTicker();
  const tick = () => {
    const { time, ampm } = clock12();
    document.querySelectorAll('[data-live-clock]').forEach((n) => { n.textContent = time; });
    document.querySelectorAll('[data-live-ampm]').forEach((n) => { n.textContent = ampm; });
    document.querySelectorAll('[data-live-worked]').forEach((n) => {
      const inTime = n.dataset.in;
      if (!inTime) return;
      const [h, m] = inTime.split(':').map(Number);
      const now = new Date();
      const mins = Math.max(0, (now.getHours() * 60 + now.getMinutes()) - (h * 60 + m) - Number(n.dataset.break || 0));
      n.textContent = fmtDur(mins);
    });
  };
  tick();
  window.__tcClockTimer = setInterval(tick, 1000);
}
export function stopClockTicker() {
  if (window.__tcClockTimer) { clearInterval(window.__tcClockTimer); window.__tcClockTimer = null; }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopClockTicker();
  else if (document.querySelector('[data-live-clock]')) startClockTicker();
});

/* ------------------------------ Clock card ------------------------------- */
function clockCard(user, { compact = false } = {}) {
  const rec = todayRecord(user.id);
  const st = recordStats(rec, user, todayISO());
  const win = shiftWindow(user, todayISO());
  const working = !!(rec && rec.in && !rec.out);
  const onBreakNow = onBreak(rec);
  const standard = (settings().standardHours || 8) * 60;
  const pct = Math.min(1, st.worked / standard);
  const circ = 2 * Math.PI * 54;
  const statusLabel = working ? (onBreakNow ? 'On break' : 'On the clock') : rec?.out ? 'Day complete' : 'Not clocked in';

  return `
  <div class="clock-card ${compact ? 'compact' : ''}">
    <div>
      <div class="cc-top">
        <span class="cc-label">${fmtLong(todayISO())}</span>
        <span class="clock-status"><span class="pulse" style="${working && !onBreakNow ? '' : 'background:#f0b357'}"></span>${esc(statusLabel)}</span>
      </div>
      <div class="clock-time"><span data-live-clock>--:--:--</span><span class="ampm" data-live-ampm>--</span></div>
      <div class="clock-date">
        ${esc(win.shiftLabel || `${fmtTime12(win.start)} – ${fmtTime12(win.end)}`)} shift
        ${st.in ? ` · in at <strong style="color:inherit">${esc(fmtTime12(st.in))}</strong>` : ''}
        ${st.out ? ` · out at <strong style="color:inherit">${esc(fmtTime12(st.out))}</strong>` : ''}
      </div>
    </div>
    <div class="cc-foot">
      <div class="clock-actions">
        ${working
          ? `<button class="btn btn-danger" data-action="clock.out">${ICONS.logout} Clock out</button>
             <button class="btn" data-action="clock.break">${ICONS.coffee} ${onBreakNow ? 'End break' : 'Start break'}</button>`
          : `<button class="btn btn-primary" data-action="clock.in">${ICONS.timer} ${rec?.out ? 'Clock in again' : 'Clock in'}</button>`}
        <a class="btn" href="#/attendance">${ICONS.clipboard} My attendance</a>
      </div>
      <div class="clock-ring">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle cx="60" cy="60" r="54" fill="none" stroke="currentColor" stroke-opacity=".14" stroke-width="8"/>
          <circle cx="60" cy="60" r="54" fill="none" stroke="url(#ringGrad)" stroke-width="8" stroke-linecap="round"
            stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${(circ * (1 - pct)).toFixed(1)}" transform="rotate(-90 60 60)"
            style="transition:stroke-dashoffset 900ms var(--ease-out)"/>
          <defs><linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#85aeff"/><stop offset="100%" stop-color="#35c9b6"/>
          </linearGradient></defs>
        </svg>
        <div class="cr-val">
          <strong data-live-worked data-in="${esc(st.in || '')}" data-break="${st.breakMin || 0}">${fmtDur(st.worked)}</strong>
          <span>of ${settings().standardHours}h</span>
        </div>
      </div>
    </div>
  </div>`;
}

/* ------------------------------- Employee -------------------------------- */
function employeeDashboard(user) {
  const week = weekMinutes(user);
  const ot = monthOvertime(user);
  const balance = leaveBalance(user, 'annual');
  const rate = attendanceRate(user);
  const rec = todayRecord(user.id);
  const st = recordStats(rec, user, todayISO());
  const upcoming = shiftsFor(user.id, todayISO(), addDays(todayISO(), 7));
  const recent = recordsFor(user.id, addDays(todayISO(), -14), todayISO())
    .filter((r) => r.date !== todayISO())
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 6);
  const weekDays = Array.from({ length: 7 }).map((_, i) => addDays(startOfWeek(todayISO()), i));
  const weekValues = weekDays.map((d) => {
    const r = recordsFor(user.id, d, d)[0];
    return r ? Math.round(recordStats(r, user, d).worked / 60 * 10) / 10 : 0;
  });
  const notes = announcements().slice(0, 2);

  return `
  ${pageHead({
    eyebrow: 'My workspace',
    title: `${greeting()}, ${esc(user.name.split(' ')[0])}`,
    sub: `${esc(user.title)} · ${esc(user.department)} · ${esc(user.employeeId)}`,
    actionsHtml: `<a class="btn btn-sm" href="#/leave">${ICONS.leave} Request leave</a>
      <a class="btn btn-sm btn-primary" href="#/clock">${ICONS.timer} Time clock</a>`,
  })}

  <div class="split">
    <div class="stack-2">
      ${clockCard(user)}
      <div class="grid grid-2 stagger" style="gap:12px">
        ${kpiCard({ label: 'Hours this week', value: fmtDur(week), icon: 'chart', tone: 'teal', foot: `<span class="trend up">${esc(settings().standardHours * 5)}h target</span>` })}
        ${kpiCard({ label: 'Overtime this month', value: fmtDur(ot), icon: 'zap', tone: 'amber', foot: '<span class="muted">Beyond the daily standard</span>' })}
        ${kpiCard({ label: 'Annual leave left', value: `${balance.remaining} days`, icon: 'leave', tone: 'violet', foot: `<span class="muted">of ${balance.allowance} allowance</span>` })}
        ${kpiCard({ label: 'Attendance rate', value: `${rate}%`, icon: 'target', foot: '<span class="muted">Last 30 days</span>' })}
      </div>

      ${notes.length ? `<div class="card">
        <div class="card-title">Announcements</div>
        ${notes.map((n) => `<div style="padding:10px 0;border-bottom:1px solid var(--border)">
          <strong style="font-size:13px">${esc(n.title)}</strong>
          <p class="muted" style="font-size:12px;margin:4px 0 0">${esc(n.body)}</p>
        </div>`).join('')}
      </div>` : ''}
    </div>

    <div class="stack-2">
      ${(() => {
        const sal = salarySnapshot(user);
        return `<a href="#/salary" class="card hoverable salary-mini" style="text-decoration:none;color:inherit;display:block">
          <div class="row-between">
            <div class="card-title" style="margin:0">My salary <span class="hint">base pay, before overtime</span></div>
            <span class="chip accent">${ICONS.briefcase} Details →</span>
          </div>
          <div class="grid grid-2" style="gap:12px;margin-top:12px">
            <div><div class="kpi-label">15 days (1–15)</div><div class="kpi-value" style="font-size:22px">₱${sal.semiBase.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div><div class="cell-sub">semi-monthly base</div></div>
            <div><div class="kpi-label">Monthly (${sal.monthDays} working days)</div><div class="kpi-value" style="font-size:22px">₱${sal.monthBase.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div><div class="cell-sub">₱${sal.daily.toFixed(2)}/day · ₱${sal.hourly.toFixed(2)}/h</div></div>
          </div>
        </a>`;
      })()}
      <div class="card">
        <div class="card-title">Today's shift <a class="hint" href="#/schedule">Schedule →</a></div>
        ${(() => {
          const win = shiftWindow(user, todayISO());
          return `<div class="row" style="gap:12px">
            <span class="kpi-icon" style="width:42px;height:42px">${ICONS.calendar}</span>
            <div>
              <strong style="display:block;font-family:var(--font-display);font-size:17px">${esc(fmtTime12(win.start))} – ${esc(fmtTime12(win.end))}</strong>
              <span class="muted" style="font-size:12px">${esc(win.shift?.note || 'Regular shift')} · ${esc(user.department)}</span>
            </div>
          </div>
          <div class="divider"></div>
          <div class="row-between" style="font-size:12.5px">
            <span class="muted">Status</span>
            ${statusChip(st.status === 'absent' && !rec ? 'absent' : st.status)}
          </div>
          <div class="row-between" style="font-size:12.5px;margin-top:8px">
            <span class="muted">Break taken</span><span class="mono">${fmtDur(st.breakMin)}</span>
          </div>
          <div class="row-between" style="font-size:12.5px;margin-top:8px">
            <span class="muted">Overtime today</span><span class="mono">${fmtDur(st.overtime)}</span>
          </div>`;
        })()}
      </div>

      <div class="card">
        <div class="card-title">Upcoming shifts</div>
        ${upcoming.length ? `<div class="list">${upcoming.slice(0, 4).map((s) => `
          <div class="list-item">
            <span class="chip">${esc(fmtDay(s.date))}</span>
            <div class="li-main"><strong>${esc(fmtTime12(s.start))} – ${esc(fmtTime12(s.end))}</strong>
            <span>${esc(s.note || user.department)}</span></div>
          </div>`).join('')}</div>`
          : emptyState({ iconName: 'calendar', title: 'No shifts scheduled', text: 'Your next roster will appear here.' })}
      </div>

    </div>
  </div>

  <div class="grid grid-2 mt-4 stagger">
    <div class="card">
      <div class="card-title">Hours this week <span class="hint">${esc(fmtDur(week))} total</span></div>
      ${week
        ? barChart(weekDays.map((d) => fmtDay(d).split(' ')[0]), weekValues, { height: 250, format: (v) => `${v}h` })
        : emptyState({ iconName: 'chart', title: 'No hours yet this week', text: 'Clock in and each day fills in here.' })}
    </div>
    <div class="card">
      <div class="card-title">Recent days <a class="hint" href="#/attendance">View all →</a></div>
      ${recent.length ? `<div class="list">${recent.map((r) => {
        const s = recordStats(r, user, r.date);
        return `<div class="list-item">
          <div class="li-main"><strong>${esc(fmtDay(r.date))}</strong>
          <span>${r.type === 'leave' ? 'Approved leave' : r.in ? `${esc(fmtTime12(r.in))} – ${r.out ? esc(fmtTime12(r.out)) : 'in progress'}` : 'No record'}</span></div>
          ${statusChip(s.status)}
          <span class="mono tnum" style="width:64px;text-align:right">${r.type === 'leave' ? '—' : fmtDur(s.worked)}</span>
        </div>`;
      }).join('')}</div>` : emptyState({ iconName: 'clipboard', title: 'No attendance yet', text: 'Clock in to start building your record.' })}
    </div>
  </div>`;
}

/* --------------------------- Manager / admin ----------------------------- */
function managerDashboard(user) {
  const ids = visibleUserIds(user);
  const snap = todaySnapshot(ids);
  const users = visibleUsers(user);
  const from = startOfWeek(todayISO());
  const summary = attendanceSummary(users, from, todayISO());
  const monthOT = users.reduce((sum, u) => sum + monthOvertime(u), 0);
  const pendingLeave = leaveAll().filter((l) => l.status === 'pending' && ids.includes(l.userId)).length;
  const pendingCorrections = correctionsAll().filter((c) => c.status === 'pending' && ids.includes(c.userId)).length;
  const depts = departmentBreakdown(ids, from, todayISO());
  const lateToday = recordsInRange(ids, todayISO(), todayISO())
    .map((r) => ({ rec: r, user: userById(r.userId), st: recordStats(r, userById(r.userId), r.date) }))
    .filter((x) => x.st.late > 0)
    .sort((a, b) => b.st.late - a.st.late);
  const presentShare = snap.present;
  const donutItems = [
    { label: 'Present', value: snap.present - snap.late, color: 'var(--teal)' },
    { label: 'Late', value: snap.late, color: 'var(--amber)' },
    { label: 'On leave', value: snap.leave, color: 'var(--violet)' },
    { label: 'Absent', value: snap.absent, color: 'var(--red)' },
    { label: 'Not clocked', value: snap.unaccounted, color: 'var(--border-strong)' },
  ].filter((i) => i.value > 0);

  const dayLabels = [];
  const dayValues = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDays(todayISO(), -i);
    dayLabels.push(fmtDay(d).split(' ')[0]);
    const recs = recordsInRange(ids, d, d);
    dayValues.push(Math.round(recs.reduce((s, r) => s + recordStats(r, userById(r.userId), r.date).worked, 0) / 60));
  }

  return `
  ${pageHead({
    eyebrow: can('settings.manage', user) ? 'Organisation overview' : 'Team overview',
    title: `${greeting()}, ${esc(user.name.split(' ')[0])}`,
    sub: `${esc(fmtLong(todayISO()))} · ${users.length} people in scope · ${esc(roleLabelOf(user))}`,
    actionsHtml: `<a class="btn btn-sm" href="#/reports">${ICONS.download} Export report</a>
      ${can('schedule.manage', user) ? `<a class="btn btn-sm btn-primary" href="#/schedule">${ICONS.calendar} Manage schedule</a>` : ''}`,
  })}

  <div class="grid grid-4 stagger staging-focus">
    ${kpiCard({ label: 'Present today', value: `${snap.present}<small>/${snap.total}</small>`, icon: 'users', tone: 'teal',
      foot: snap.present === 0
        ? '<span class="muted">No one has clocked in yet</span>'
        : `<span class="trend up">${Math.round((snap.present / Math.max(1, snap.total)) * 100)}%</span><span class="muted">attendance</span>` })}
    ${kpiCard({ label: 'Late arrivals', value: String(snap.late), icon: 'timer', tone: 'amber', foot: `<span class="muted">${snap.unaccounted} not clocked in</span>` })}
    ${kpiCard({ label: 'On leave today', value: String(snap.leave), icon: 'leave', tone: 'violet', foot: `<span class="muted">${snap.absent} absent</span>` })}
    ${kpiCard({ label: 'Overtime this month', value: `${(monthOT / 60).toFixed(1)}h`, icon: 'zap', foot: `<span class="muted">${(summary.worked / 60).toFixed(0)}h logged this week</span>` })}
  </div>

  <div class="card-cols mt-4 staging-focus">
      <div class="card">
        <div class="card-title">Hours logged · last 7 days <span class="hint">all departments</span></div>
        ${barChart(dayLabels, dayValues, { height: 210, format: (v) => `${v}h`, altColor: 'var(--teal)' })}
      </div>

      <div class="card">
        <div class="card-title">Late arrivals today
          <a class="hint" href="#/attendance?status=late">View all →</a></div>
        ${lateToday.length ? `<div class="table-wrap"><table class="data">
          <thead><tr><th>Employee</th><th>Department</th><th>Clock in</th><th class="num">Late by</th></tr></thead>
          <tbody>${lateToday.slice(0, 5).map(({ user: u, st, rec }) => `
            <tr>
              <td>${avatarHtml(u) ? `<div class="row" style="gap:8px">${avatarHtml(u, 'sm')}<span class="cell-main">${esc(u.name)}</span></div>` : ''}</td>
              <td>${deptChip(u.department)}</td>
              <td class="mono">${esc(fmtTime12(rec.in))}</td>
              <td class="num"><span class="chip amber">+${st.late}m</span></td>
            </tr>`).join('')}</tbody>
        </table></div>` : emptyState({ iconName: 'check', title: 'Everyone is on time', text: 'No late arrivals recorded today.' })}
      </div>

      ${(() => {
        const onClock = recordsInRange(ids, todayISO(), todayISO())
          .filter((r) => r.in && !r.out)
          .map((r) => ({ r, u: userById(r.userId) }))
          .filter((x) => x.u);
        return `<div class="card">
          <div class="card-title">On the clock now <span class="hint">${onClock.length} active</span></div>
          ${onClock.length ? `<div class="list">${onClock.slice(0, 4).map(({ r, u }) => `<div class="list-item">
            ${avatarHtml(u, 'sm')}
            <div class="li-main"><strong>${esc(u.name)}</strong><span>Clocked in at ${esc(fmtTime12(r.in))} · ${esc(u.department)}</span></div>
            <span class="chip teal">Working</span></div>`).join('')}</div>` : `<p class="muted" style="font-size:12.5px;margin:0">Nobody is on the clock right now.</p>`}
        </div>`;
      })()}

      <div class="card">
        <div class="card-title">Department hours this week</div>
        ${barRows(depts.map((d) => ({ label: d.department, value: Math.round(d.worked / 60) })), { format: (v) => `${v}h` })}
      </div>

      <div class="card">
        <div class="card-title">Today's presence</div>
        <div class="row" style="gap:18px;align-items:center;flex-wrap:wrap">
          ${donutChart(donutItems, { size: 158, thickness: 16, centerValue: `${Math.round((presentShare / Math.max(1, snap.total)) * 100)}%`, centerLabel: 'present' })}
          <div class="stack-2" style="flex:1;min-width:130px">
            ${donutItems.map((d) => `<div class="row-between" style="font-size:12.5px">
              <span class="row" style="gap:6px"><i style="width:8px;height:8px;border-radius:3px;background:${d.color};display:inline-block"></i>${esc(d.label)}</span>
              <strong class="mono">${d.value}</strong></div>`).join('')}
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-title">Approvals <span class="hint">${pendingLeave + pendingCorrections} waiting</span></div>
        <div id="dashApprovals">
          <div class="list-item"><span class="kpi-icon" style="width:32px;height:32px">${ICONS.leave}</span>
            <div class="li-main"><strong>Leave requests</strong><span>Pending decisions</span></div>
            <span class="chip ${pendingLeave ? 'amber' : ''}">${pendingLeave}</span></div>
          <div class="list-item"><span class="kpi-icon" style="width:32px;height:32px;background:var(--violet-soft);color:var(--violet)">${ICONS.edit}</span>
            <div class="li-main"><strong>Attendance corrections</strong><span>Awaiting review</span></div>
            <span class="chip ${pendingCorrections ? 'amber' : ''}">${pendingCorrections}</span></div>
        </div>
        <a class="btn btn-sm btn-block mt-3" href="#/leave">Review requests ${ICONS.arrowRight}</a>
      </div>

      <div class="card">
        <div class="card-title">Quick actions</div>
        <div class="grid grid-2 stagger" style="gap:8px">
          ${[
            ['#/attendance', 'Attendance', 'clipboard'],
            ['#/schedule', 'Roster', 'calendar'],
            ['#/employees', 'Directory', 'users'],
            ['#/reports', 'Reports', 'chart'],
          ].filter(([href]) => href !== '#/employees' || can('employees.view', user)).map(([href, label, ic]) => `
            <a class="btn" href="${href}" style="justify-content:flex-start;height:44px">${ICONS[ic]} ${label}</a>`).join('')}
        </div>
      </div>

      <div class="card">
        <div class="card-title">Latest announcement</div>
        ${(() => {
          const a = announcements()[0];
          if (!a) return emptyState({ iconName: 'bell', title: 'No announcements yet' });
          return `<strong style="display:block;font-size:13.5px">${esc(a.title)}</strong>
            <p class="muted" style="font-size:12.5px;margin:6px 0 0">${esc(a.body)}</p>
            <div class="row" style="gap:6px;margin-top:10px">
              <span class="chip">${esc(fmtDay(a.date))}</span>
              <span class="chip">${esc(userById(a.authorId)?.name || 'HR')}</span>
            </div>`;
        })()}
      </div>
  </div>`;
}

function roleLabelOf(user) {
  return { admin: 'Administrator', hr: 'HR personnel', manager: 'Manager', employee: 'Employee' }[user.role];
}

export function dashboard({ user }) {
  return can('employees.view', user) ? managerDashboard(user) : employeeDashboard(user);
}

export function dashboardMount() {
  startClockTicker();
}

/* ------------------------------- Clock page ------------------------------ */
export function clock({ user }) {
  const rec = todayRecord(user.id);
  const st = recordStats(rec, user, todayISO());
  const s = settings();
  const history = recordsFor(user.id, addDays(todayISO(), -20), todayISO())
    .sort((a, b) => b.date.localeCompare(a.date));
  const recentBreaks = rec?.breaks || [];

  return `
  ${pageHead({
    eyebrow: 'Time clock',
    title: 'Clock in, clock out, stay accurate',
    sub: 'Every punch is timestamped. Breaks, lateness and overtime are calculated automatically.',
    actionsHtml: `<button class="btn btn-sm" data-action="clock.correction">${ICONS.edit} Request correction</button>
      <a class="btn btn-sm" href="#/attendance">${ICONS.clipboard} History</a>`,
  })}

  <div class="clock-hero">
    ${clockCard(user)}
    <div class="stack-2">
      <div class="card">
        <div class="card-title">Identity verification</div>
        <p class="muted" style="font-size:12.5px;margin-top:0">Clock-ins can be verified against your workplace. Administrators choose whether verification is optional or required.</p>

        <div class="list">
          <div class="list-item">
            <span class="kpi-icon" style="width:34px;height:34px;background:${s.gps.enabled ? 'var(--teal-soft)' : 'var(--surface-2)'};color:${s.gps.enabled ? 'var(--teal)' : 'var(--text-faint)'}">${ICONS.pin}</span>
            <div class="li-main"><strong>GPS geofence</strong><span>${s.gps.enabled ? `${esc(s.gps.label)} · ${s.gps.radiusMeters}m radius` : 'Disabled by administrator'}</span></div>
            ${s.gps.enabled ? `<button class="btn btn-sm" data-action="clock.gps">Verify</button>` : `<span class="chip">Off</span>`}
          </div>
          <div class="list-item">
            <span class="kpi-icon" style="width:34px;height:34px;background:${s.qr.enabled ? 'var(--accent-soft)' : 'var(--surface-2)'};color:${s.qr.enabled ? 'var(--accent)' : 'var(--text-faint)'}">${ICONS.qr}</span>
            <div class="li-main"><strong>QR site code</strong><span>${s.qr.enabled ? 'Scan the code posted at reception' : 'Disabled by administrator'}</span></div>
            ${s.qr.enabled ? `<button class="btn btn-sm" data-action="clock.qr">Enter code</button>` : `<span class="chip">Off</span>`}
          </div>
        </div>
        <div id="gpsStatus" class="mt-3"></div>
      </div>

      <div class="card">
        <div class="card-title">Today at a glance</div>
        <div class="grid grid-2" style="gap:10px">
          <div class="stat-line"><span class="muted" style="font-size:11.5px">Clock in</span><strong class="mono">${esc(st.in ? fmtTime12(st.in) : '—')}</strong></div>
          <div class="stat-line"><span class="muted" style="font-size:11.5px">Clock out</span><strong class="mono">${esc(st.out ? fmtTime12(st.out) : '—')}</strong></div>
          <div class="stat-line"><span class="muted" style="font-size:11.5px">Break</span><strong class="mono">${fmtDur(st.breakMin)}</strong></div>
          <div class="stat-line"><span class="muted" style="font-size:11.5px">Worked</span><strong class="mono">${fmtDur(st.worked)}</strong></div>
        </div>
        ${recentBreaks.length ? `<div class="divider"></div>
          <div style="font-size:11.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--text-faint);margin-bottom:8px">Breaks</div>
          ${recentBreaks.map((b) => `<div class="row-between" style="font-size:12.5px;margin-bottom:5px">
            <span class="mono">${esc(b.start)} – ${esc(b.end || 'now')}</span>
            <span class="muted">${b.end ? fmtDur((Number(b.end.slice(0,2))*60 + Number(b.end.slice(3))) - (Number(b.start.slice(0,2))*60 + Number(b.start.slice(3)))) : 'active'}</span>
          </div>`).join('')}` : ''}
      </div>
    </div>
  </div>

  <div class="card mt-4">
    <div class="card-title">Recent punches <a class="hint" href="#/attendance">Full history →</a></div>
    <div class="table-wrap">
      <table class="data">
        <thead><tr><th>Date</th><th>Shift</th><th>Clock in</th><th>Clock out</th><th>Break</th><th class="num">Worked</th><th>Source</th><th>Status</th></tr></thead>
        <tbody>
          ${history.slice(0, 8).map((r) => {
            const hst = recordStats(r, user, r.date);
            const win = shiftWindow(user, r.date);
            return `<tr>
              <td><span class="cell-main">${esc(fmtDay(r.date))}</span><div class="cell-sub">${esc(relDay(r.date))}</div></td>
              <td class="mono">${esc(win.start)}–${esc(win.end)}</td>
              <td class="mono">${esc(r.in ? fmtTime12(r.in) : '—')}</td>
              <td class="mono">${esc(r.out ? fmtTime12(r.out) : '—')}</td>
              <td class="mono">${fmtDur(hst.breakMin)}</td>
              <td class="num mono">${fmtDur(hst.worked)}</td>
              <td><span class="chip">${esc(r.source || 'web')}</span></td>
              <td>${statusChip(hst.status)}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>
  </div>`;
}

export function clockMount() {
  startClockTicker();
}

/* -------------------------------- Profile -------------------------------- */
export function profile({ user }) {
  const annual = leaveBalance(user, 'annual');
  const sick = leaveBalance(user, 'sick');
  const personal = leaveBalance(user, 'personal');
  const media = profileMediaUsage();
  const kb = (bytes) => `${Math.round(bytes / 1024)} KB`;
  return `
  ${pageHead({
    eyebrow: 'Account',
    title: 'My profile',
    sub: 'Update the details your team sees. Employment fields are managed by HR.',
  })}

  <section class="profile-banner">
    ${coverHtml(user, { cls: 'pb-cover' })}
    <div class="pb-scrim"></div>
    <div class="pb-inner">
      <div class="pb-avatar">${avatarHtml(user, 'xl')}</div>
      <div class="pb-text">
        <h1>${esc(user.name)}</h1>
        <p>${esc(user.title || 'Team member')} · ${esc(user.department)}</p>
        <div class="pb-meta">${roleChip(user.role)}</div>
      </div>
      <div class="pb-actions">
        <button class="btn btn-sm pb-btn" data-action="profile.look">${ICONS.image} Edit photos &amp; cover</button>
      </div>
    </div>
  </section>

  <div class="card-cols">
      <div class="card">
        <div class="stack-2" style="font-size:12.5px">
          <div class="row-between"><span class="muted">Employee ID</span><span class="mono">${esc(user.employeeId)}</span></div>
          <div class="row-between"><span class="muted">Email</span><span class="truncate" style="max-width:180px">${esc(user.email)}</span></div>
          <div class="row-between"><span class="muted">Phone</span><span>${esc(user.phone || '—')}</span></div>
          <div class="row-between"><span class="muted">Joined</span><span>${esc(fmtDay(user.hireDate))}</span></div>
          <div class="row-between"><span class="muted">Status</span>${statusChip(user.status)}</div>
        </div>
      </div>

      <div class="card">
        <div class="card-title">Leave balances</div>
        ${[['Annual', annual, 'teal'], ['Sick', sick, 'amber'], ['Personal', personal, 'violet']].map(([label, b, tone]) => `
          <div style="margin-bottom:12px">
            <div class="row-between" style="font-size:12.5px;margin-bottom:5px">
              <span>${label}</span><span class="mono">${b.remaining} / ${b.allowance}</span>
            </div>
            <div class="progress ${tone}"><i style="width:${Math.round((b.remaining / Math.max(1, b.allowance)) * 100)}%"></i></div>
          </div>`).join('')}
        <a class="btn btn-sm btn-block mt-2" href="#/leave">Manage leave ${ICONS.arrowRight}</a>
      </div>

      <div class="card profile-look" id="profileLook">
        <div class="card-title">Profile photo &amp; live cover <span class="hint">saved with your account</span></div>
        <div class="look-photo-row">
          ${avatarHtml(user, 'lg')}
          <div class="look-photo-actions">
            <label class="btn btn-sm">${ICONS.upload} Upload photo, GIF or clip<input type="file" accept="${MEDIA_ACCEPT}" data-change="profile.photoUpload" style="display:none" /></label>
            <label class="btn btn-sm">${ICONS.camera} Take photo<input type="file" accept="image/*" capture="user" data-change="profile.photoUpload" style="display:none" /></label>
            ${user.avatar ? `<button class="btn btn-sm btn-ghost" data-action="profile.photoRemove">Remove photo</button>` : ''}
          </div>
        </div>
        <p class="faint" style="font-size:11.5px;margin:8px 0 0">Photos are cropped square and resized to 256 px. A GIF plays itself; a short clip behaves like a live photo — it loops, muted, wherever your photo appears. Animated files stay under ${Math.round(MEDIA_ANIM_LIMIT / 1024)} KB, stills under ${Math.round(MEDIA_LIMIT / 1024)} KB.</p>

        <div class="divider"></div>
        <div class="row-between" style="margin-bottom:10px">
          <div>
            <strong style="font-size:13px;display:block">Cover</strong>
            <span class="muted" style="font-size:12px">${user.cover?.type === 'image' ? 'Your photo' : esc(coverLabel(user.cover?.preset))} · ${user.cover?.motion === false ? 'motion off' : 'live'}</span>
          </div>
          <label class="switch-row"><input type="checkbox" data-change="profile.coverMotion" ${user.cover?.motion === false ? '' : 'checked'} /><span>Motion</span></label>
        </div>
        <div class="cover-choices">
          ${COVER_PRESETS.map((p) => {
            const active = (user.cover?.type !== 'image') && (user.cover?.preset || 'aurora') === p.id;
            return `<button type="button" class="cover-choice${active ? ' is-active' : ''}" data-action="profile.coverPick" data-preset="${esc(p.id)}" aria-pressed="${active}" title="${esc(p.hint)}">
              ${coverHtml(user, { preset: p.id, image: '', motion: true, cls: 'cc-preview' })}
              <span class="cc-name">${esc(p.label)}</span>
            </button>`;
          }).join('')}
        </div>
        <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:10px">
          <label class="btn btn-sm">${ICONS.image} Cover photo, GIF or clip<input type="file" accept="${MEDIA_ACCEPT}" data-change="profile.coverUpload" style="display:none" /></label>
          ${user.cover?.image ? `${user.cover.type !== 'image' ? '<button class="btn btn-sm" data-action="profile.coverUsePhoto">Use saved photo</button>' : ''}
          <button class="btn btn-sm btn-ghost" data-action="profile.coverRemovePhoto">Delete photo</button>` : ''}
        </div>
        <p class="faint" style="font-size:11.5px;margin:8px 0 0">Profile images use ${kb(media.bytes)} of the ${kb(media.budget)} allowed, so photos can never fill the browser's storage. Presets are drawn in CSS and cost nothing.</p>
      </div>

      <div class="card">
        <div class="card-title">Personal details</div>
        <form data-form="profile.save">
          <div class="form-grid">
            <div class="field"><label for="pName">Full name</label><input class="input" id="pName" name="name" value="${esc(user.name)}" required /></div>
            <div class="field"><label for="pEmail">Email</label><input class="input" id="pEmail" name="email" type="email" value="${esc(user.email)}" required /></div>
            <div class="field"><label for="pPhone">Phone</label><input class="input" id="pPhone" name="phone" value="${esc(user.phone || '')}" /></div>
            <div class="field"><label>Department</label><input class="input" value="${esc(user.department)}" disabled /></div>
          </div>
          <div class="row" style="justify-content:flex-end;gap:8px">
            <button class="btn btn-primary" type="submit">${ICONS.check} Save changes</button>
          </div>
        </form>
      </div>

      <div class="card">
        <div class="card-title">Notifications</div>
        <div class="stack-2">
          <label class="check"><input type="checkbox" name="emailNotifications" data-change="profile.pref" ${user.preferences?.emailNotifications ? 'checked' : ''} />
            <span><strong>Email notifications</strong><span>Leave decisions, schedule changes and reminders.</span></span></label>
          <label class="check"><input type="checkbox" name="pushNotifications" data-change="profile.pref" ${user.preferences?.pushNotifications ? 'checked' : ''} />
            <span><strong>Push notifications</strong><span>Clock-in reminders and approvals on your phone.</span></span></label>
        </div>
      </div>

      <div class="card">
        <div class="card-title">Password</div>
        <form data-form="profile.password">
          <div class="form-grid">
            <div class="field full"><label for="pwCurrent">Current password</label><input class="input" id="pwCurrent" name="current" type="password" required autocomplete="current-password" /></div>
            <div class="field"><label for="pwNew">New password</label><input class="input" id="pwNew" name="next" type="password" minlength="8" required autocomplete="new-password" /></div>
            <div class="field"><label for="pwRepeat">Repeat new password</label><input class="input" id="pwRepeat" name="repeat" type="password" minlength="8" required autocomplete="new-password" /></div>
          </div>
          <button class="btn" type="submit">${ICONS.lock} Update password</button>
          <p class="faint" style="font-size:11.5px;margin-top:8px">Minimum 8 characters. Passwords are stored as salted SHA-256 hashes.</p>
        </form>
      </div>

      <div class="card">
        <div class="card-title">Appearance &amp; session</div>
        <div class="row-between">
          <div><strong style="font-size:13px;display:block">Colour theme</strong><span class="muted" style="font-size:12px">Light and dark are both supported.</span></div>
          <button class="btn btn-sm" data-action="ui.theme">${ICONS.sun} Toggle theme</button>
        </div>
        <div class="divider"></div>
        <div class="row-between">
          <div><strong style="font-size:13px;display:block">Sign out</strong><span class="muted" style="font-size:12px">End this session on the device.</span></div>
          <button class="btn btn-sm btn-danger" data-action="ui.logout">Sign out</button>
        </div>
      </div>
  </div>`;
}

export function profileMount() {}

/* -------------------------------- Actions -------------------------------- */
function withGeo() {
  return new Promise((resolve) => {
    const s = settings();
    if (!s.gps.enabled || !navigator.geolocation) return resolve(null);
    const timer = setTimeout(() => resolve(null), 6000);
    navigator.geolocation.getCurrentPosition((pos) => {
      clearTimeout(timer);
      const { latitude, longitude, accuracy } = pos.coords;
      const dLat = (latitude - s.gps.lat) * 111320;
      const dLng = (longitude - s.gps.lng) * 111320 * Math.cos((s.gps.lat * Math.PI) / 180);
      const distance = Math.round(Math.sqrt(dLat * dLat + dLng * dLng));
      resolve({ gps: true, distance, withinFence: distance <= s.gps.radiusMeters, accuracy: Math.round(accuracy) });
    }, () => { clearTimeout(timer); resolve(null); }, { timeout: 5500, maximumAge: 60000 });
  });
}

function capturePhoto() {
  return new Promise((resolve) => {
    let done = false;
    let stream = null;
    const finish = (val) => {
      if (done) return;
      done = true;
      if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
      closeModal();
      resolve(val);
    };

    const modal = openModal({
      title: 'Clock photo',
      subtitle: 'Take a photo with your camera or choose an existing image file.',
      body: `
        <div id="photoPreview" style="display:none;margin-bottom:12px;text-align:center">
          <video id="photoVideo" autoplay playsinline muted style="max-width:100%;border-radius:10px;background:#000"></video>
          <canvas id="photoCanvas" style="display:none"></canvas>
        </div>
        <div class="row" style="gap:8px;justify-content:center;flex-wrap:wrap" id="photoActions">
          <button class="btn btn-primary" id="photoTake">Take photo</button>
          <button class="btn" id="photoFile">Choose file</button>
        </div>
        <p class="faint" style="font-size:11.5px;margin-top:12px;text-align:center">A photo is required to clock in or out.</p>`,
      footer: `<button class="btn" data-modal-close>Cancel</button>`,
      onClose: () => { if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; } if (!done) { done = true; resolve(null); } },
    });

    const takeBtn = modal.querySelector('#photoTake');
    const fileBtn = modal.querySelector('#photoFile');
    const preview = modal.querySelector('#photoPreview');
    const videoEl = modal.querySelector('#photoVideo');
    const canvas = modal.querySelector('#photoCanvas');

    fileBtn.addEventListener('click', () => {
      if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; if (videoEl) videoEl.srcObject = null; preview.style.display = 'none'; takeBtn.textContent = 'Take photo'; takeBtn.classList.add('btn-primary'); takeBtn.classList.remove('btn-danger'); }
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.style.display = 'none';
      document.body.appendChild(input);
      input.addEventListener('change', () => {
        const file = input.files && input.files[0];
        input.remove();
        if (!file) { finish(null); return; }
        const reader = new FileReader();
        reader.onload = () => finish(reader.result);
        reader.onerror = () => finish(null);
        reader.readAsDataURL(file);
      }, { once: true });
      input.click();
    });

    takeBtn.addEventListener('click', async () => {
      if (stream) {
        // capture frame
        const w = videoEl.videoWidth || 640;
        const h = videoEl.videoHeight || 480;
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(videoEl, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        finish(dataUrl);
        return;
      }
      // start camera
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        toast('Camera is not supported in this browser. Use "Choose file" instead.', 'warn');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        videoEl.srcObject = stream;
        preview.style.display = 'block';
        takeBtn.textContent = 'Capture';
        takeBtn.classList.remove('btn-primary');
        takeBtn.classList.add('btn-danger');
      } catch (e) {
        toast('Could not access the camera. Use "Choose file" instead.', 'warn');
      }
    });

  });
}

onAction('clock.in', async (ds, btn) => {
  const user = currentUser();
  if (!user) return;
  const photo = await capturePhoto();
  if (!photo) { toast('A photo is required to clock in.', 'warn', 'Photo needed'); return; }
  btn?.classList.add('loading');
  const s = settings();
  const geo = await withGeo();
  if (s.gps.enabled && s.gps.required && !geo) {
    btn?.classList.remove('loading');
    toast('Location is required at your workplace. Allow location access and try again.', 'error', 'Verification needed');
    return;
  }
  if (geo && geo.withinFence === false && s.gps.required) {
    btn?.classList.remove('loading');
    toast(`You are ${geo.distance}m from ${s.gps.label}. Move closer to clock in.`, 'error', 'Outside the geofence');
    return;
  }
  const result = clockIn(user, { source: 'web', geo });
  btn?.classList.remove('loading');
  if (!result.ok) { toast(result.error, 'error'); return; }
  if (result.recordId && photo) { await photoSet(result.recordId, { inPhoto: photo }); }
  toast(`Clocked in at ${fmtTime12(result.time)}${geo ? ` · verified ${geo.distance}m from site` : ''}`, 'success', 'You are on the clock');
  refreshApp();
});

onAction('clock.out', async () => {
  const user = currentUser();
  if (!user) return;
  const photo = await capturePhoto();
  if (!photo) { toast('A photo is required to clock out.', 'warn', 'Photo needed'); return; }
  const result = clockOut(user, { source: 'web' });
  if (!result.ok) { toast(result.error, 'error'); return; }
  if (result.recordId && photo) {
    const existing = await photoGet(result.recordId);
    await photoSet(result.recordId, { inPhoto: existing?.inPhoto || null, outPhoto: photo });
  }
  toast(`Clocked out at ${fmtTime12(result.time)} · ${fmtDur(result.stats.worked)} worked today.`, 'success', 'Shift recorded');
  refreshApp();
});

onAction('clock.break', () => {
  const user = currentUser();
  if (!user) return;
  const result = toggleBreak(user);
  if (!result.ok) { toast(result.error, 'warn'); return; }
  toast(result.state === 'started' ? 'Break started — the timer is tracked.' : 'Break ended and added to today.', 'success');
  refreshApp();
});

onAction('clock.gps', async (ds, btn) => {
  btn.classList.add('loading');
  const geo = await withGeo();
  btn.classList.remove('loading');
  const box = document.getElementById('gpsStatus');
  if (!box) return;
  const s = settings();
  if (!geo) {
    box.innerHTML = `<div class="callout amber">${ICONS.alert}<span>Location unavailable. Enable location access in your browser settings.${s.gps.required ? ' Clock-in requires verification.' : ' You can still clock in — the record will be marked unverified.'}</span></div>`;
    return;
  }
  box.innerHTML = `<div class="callout ${geo.withinFence ? '' : 'red'}">${geo.withinFence ? ICONS.check : ICONS.alert}
    <span>${geo.withinFence ? `Verified — you are ${geo.distance}m from ${esc(s.gps.label)} (within ${s.gps.radiusMeters}m).` : `You are ${geo.distance}m from ${esc(s.gps.label)} — outside the ${s.gps.radiusMeters}m geofence.`}</span></div>`;
});

onAction('clock.qr', () => {
  const s = settings();
  const modal = openModal({
    title: 'QR site verification',
    subtitle: 'Enter the code shown on the reception display',
    body: `<div class="callout">${ICONS.qr}<span>This workspace uses rotating site codes. Ask reception for the current code if the display is out of view.</span></div>
      <div class="field mt-3"><label for="qrToken">Site code</label>
        <input class="input mono" id="qrToken" placeholder="TC-XXXX-XXXX" autocomplete="off" /></div>
      <p class="faint" style="font-size:11.5px">Demo hint: the active code is <span class="mono">${esc(s.qr.token)}</span></p>`,
    footer: `<button class="btn" data-modal-close>Cancel</button>
      <button class="btn btn-primary" id="qrConfirm">Verify &amp; clock in</button>`,
  });
  modal.querySelector('#qrConfirm').addEventListener('click', () => {
    const value = modal.querySelector('#qrToken').value.trim();
    if (value !== s.qr.token) { toast('That site code is not valid for this workplace.', 'error'); return; }
    const user = currentUser();
    const result = clockIn(user, { source: 'qr', note: 'QR verified at reception' });
    if (!result.ok) { toast(result.error, 'error'); return; }
    closeModal();
    toast(`Clocked in at ${fmtTime12(result.time)} with QR verification.`, 'success', 'Verified clock-in');
    refreshApp();
  });
});

onAction('clock.correction', () => openCorrectionModal());

export function openCorrectionModal(presetDate = '') {
  const modal = openModal({
    title: 'Request an attendance correction',
    subtitle: 'Your manager reviews and updates the record',
    body: `<form data-form="correction.submit" id="correctionForm">
      <div class="field"><label for="corrDate">Date</label><input class="input" type="date" id="corrDate" name="date" value="${esc(presetDate || todayISO())}" max="${todayISO()}" required /></div>
      <div class="form-grid">
        <div class="field"><label for="corrIn">Correct clock in</label><input class="input" type="time" id="corrIn" name="in" /></div>
        <div class="field"><label for="corrOut">Correct clock out</label><input class="input" type="time" id="corrOut" name="out" /></div>
      </div>
      <div class="field"><label for="corrReason">What happened?</label>
        <textarea class="textarea" id="corrReason" name="reason" rows="3" placeholder="e.g. I forgot to clock out before leaving the site" required></textarea></div>
    </form>`,
    footer: `<button class="btn" data-modal-close>Cancel</button>
      <button class="btn btn-primary" type="submit" form="correctionForm">Send request</button>`,
  });
  return modal;
}

onAction('form:correction.submit', (data) => {
  const user = currentUser();
  if (!data.in && !data.out) { toast('Add the corrected clock in or clock out time.', 'warn'); return; }
  const result = requestCorrection(user, data);
  if (!result.ok) { toast(result.error, 'error'); return; }
  closeModal();
  toast('Your correction request was sent for review.', 'success');
  refreshApp();
});

onAction('form:profile.save', (data) => {
  const user = currentUser();
  const result = updateEmployee(user, user.id, {
    name: data.name.trim(), email: data.email.trim(), phone: data.phone.trim(),
  });
  if (!result.ok) { toast(result.error, 'error'); return; }
  toast('Profile updated.', 'success');
  refreshApp();
});

/* -------------------------- Profile photo & cover ------------------------ */
const AVATAR_CROP = { width: 256, height: 256, quality: 0.84 };
const COVER_CROP = { width: 1200, height: 420, quality: 0.74 };

const MEDIA_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime';
const mediaKind = (file) => (/^video\//i.test(file.type || '') ? 'clip' : (/^image\/gif$/i.test(file.type || '') ? 'gif' : 'still'));

async function applyProfilePhoto(file, kind) {
  if (!file) return;
  try {
    const type = mediaKind(file);
    let data;
    if (type === 'still') {
      data = await imageToDataUrl(file, kind === 'avatar' ? AVATAR_CROP : COVER_CROP);
    } else {
      /* GIFs and clips are stored exactly as picked: a canvas pass would keep
         one frame and lose the motion, which is the whole point of them. */
      const label = type === 'gif' ? 'GIF' : 'Clip';
      const limitKb = Math.round(MEDIA_ANIM_LIMIT / 1024);
      if (file.size > MEDIA_ANIM_LIMIT) {
        toast(`That ${label.toLowerCase()} is ${Math.round(file.size / 1024)} KB. ${label}s must stay under ${limitKb} KB so they stay stored with your account.`, 'error', 'File too large');
        return;
      }
      data = await fileToDataUrl(file);
      if (data.length > MEDIA_ANIM_LIMIT) {
        toast(`That ${label.toLowerCase()} needs ${Math.round(data.length / 1024)} KB once encoded. Try a shorter or smaller one (under ${limitKb} KB).`, 'error', 'File too large');
        return;
      }
    }
    const user = currentUser();
    const patch = kind === 'avatar' ? { avatar: data } : { cover: { type: 'image', image: data } };
    const res = setProfileMedia(user, user.id, patch);
    if (!res.ok) { toast(res.error, 'error'); return; }
    toast(
      kind === 'avatar'
        ? (type === 'still' ? 'Profile photo updated.' : 'Profile photo updated — it plays on its own.')
        : (type === 'still' ? 'Cover photo added — it now sits behind your name.' : 'Cover updated — it loops behind your name.'),
      'success',
    );
    refreshApp();
  } catch (err) {
    toast(err.message || 'That file could not be used.', 'error');
  }
}

onAction('profile.photoUpload', (ds, input) => applyProfilePhoto(input?.files?.[0], 'avatar'));
onAction('profile.coverUpload', (ds, input) => applyProfilePhoto(input?.files?.[0], 'cover'));

onAction('profile.photoRemove', () => {
  const user = currentUser();
  const res = setProfileMedia(user, user.id, { avatar: '' });
  if (!res.ok) { toast(res.error, 'error'); return; }
  toast('Profile photo removed — your initials are back.', 'success');
  refreshApp();
});

onAction('profile.coverPick', (ds, el) => {
  const user = currentUser();
  const preset = el?.dataset?.preset;
  if (!preset) return;
  const res = setProfileMedia(user, user.id, { cover: { type: 'preset', preset } });
  if (!res.ok) { toast(res.error, 'error'); return; }
  refreshApp();
});

onAction('profile.coverMotion', (ds, input) => {
  const user = currentUser();
  setProfileMedia(user, user.id, { cover: { motion: !!input?.checked } });
  refreshApp();
});

onAction('profile.coverUsePhoto', () => {
  const user = currentUser();
  const res = setProfileMedia(user, user.id, { cover: { type: 'image' } });
  if (!res.ok) { toast(res.error, 'error'); return; }
  refreshApp();
});

onAction('profile.coverRemovePhoto', () => {
  const user = currentUser();
  const res = setProfileMedia(user, user.id, { cover: { type: 'preset', image: '' } });
  if (!res.ok) { toast(res.error, 'error'); return; }
  toast('Cover photo deleted — back to the animated presets.', 'success');
  refreshApp();
});

onAction('profile.look', () => {
  const target = document.getElementById('profileLook');
  if (!target) return;
  target.scrollIntoView({ behavior: 'smooth', block: 'center' });
});

onAction('profile.pref', (ds, input) => {
  const user = currentUser();
  user.preferences = { ...user.preferences, [input.name]: input.checked };
  save();
  toast(`${input.name === 'emailNotifications' ? 'Email' : 'Push'} notifications ${input.checked ? 'enabled' : 'disabled'}.`, 'success');
});

onAction('form:profile.password', async (data) => {
  const user = currentUser();
  if (data.next !== data.repeat) { toast('The new passwords do not match.', 'error'); return; }
  const result = await changePassword(user.id, data.current, data.next);
  if (!result.ok) { toast(result.error, 'error'); return; }
  toast('Password updated successfully.', 'success');
  refreshApp();
});
