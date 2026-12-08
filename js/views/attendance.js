/* Timecard — attendance log and scheduling */

import {
  esc, ICONS, toast, openModal, closeModal, confirmDialog, fmtDur, fmtTime12, fmtDay,
  fmtLong, fmtMonth, relDay, todayISO, addDays, addMonths, startOfWeek, endOfWeek,
  startOfMonth, endOfMonth, daysBetween, downloadFile, toCSV, lineChart, barChart,
  DOW, MONTHS, parseISO, isoDate, timeToMin,
} from '../core.js?v=50';
import {
  currentUser, can, allUsers, userById, visibleUserIds, visibleUsers, recordsInRange,
  recordFor, recordStats, shiftFor, shiftWindow, correctionsAll, decideCorrection,
  saveAttendance, shiftsFor, assignShift, removeShift, requestSwap, decideSwap, swapsAll,
  leaveAll, settings, departments, attendanceSummary, addDays as addDaysData,
} from '../data.js?v=50';
import {
  onAction, state, pageHead, kpiCard, avatarHtml, statusChip, emptyState, pager,
  sortHeader, deptChip, refreshApp, avatarWithName,
} from '../ui.js?v=50';
import { openCorrectionModal } from './dashboard.js?v=50';
import { photoGet } from '../db.js?v=50';

const PER_PAGE = 10;

function rangeFor(range) {
  switch (range) {
    case 'today': return { from: todayISO(), to: todayISO(), label: 'Today' };
    case 'week': return { from: startOfWeek(todayISO()), to: endOfWeek(todayISO()), label: 'This week' };
    case '30': return { from: addDays(todayISO(), -29), to: todayISO(), label: 'Last 30 days' };
    default: return { from: startOfMonth(todayISO()), to: endOfMonth(todayISO()), label: 'This month' };
  }
}

function scopedUsers(user) { return visibleUsers(user); }

function pendingCorrectionsCount(ids) {
  return correctionsAll().filter((c) => c.status === 'pending' && ids.includes(c.userId)).length;
}

/* ------------------------------- Attendance ------------------------------ */
export function attendance({ user, query = {} }) {
  const s = state.attendance;
  if (query.status && query.status !== s.status) s.status = query.status;

  const me = user;
  const scopeWide = can('attendance.viewAll', me) || can('attendance.viewTeam', me);
  const users = scopedUsers(me);
  const ids = users.map((u) => u.id);
  const { from, to, label } = rangeFor(s.range);

  let rows = recordsInRange(ids, from, to).map((rec) => {
    const u = userById(rec.userId);
    return { rec, u, st: recordStats(rec, u, rec.date) };
  });

  if (s.dept !== 'all') rows = rows.filter((r) => r.u.department === s.dept);
  if (s.status !== 'all') rows = rows.filter((r) => r.st.status === s.status);
  if (s.q) {
    const q = s.q.toLowerCase();
    rows = rows.filter((r) => r.u.name.toLowerCase().includes(q) || r.u.employeeId.toLowerCase().includes(q));
  }

  rows.sort((a, b) => {
    let cmp = 0;
    if (s.sort === 'name') cmp = a.u.name.localeCompare(b.u.name);
    else if (s.sort === 'worked') cmp = a.st.worked - b.st.worked;
    else if (s.sort === 'late') cmp = a.st.late - b.st.late;
    else if (s.sort === 'overtime') cmp = a.st.overtime - b.st.overtime;
    else cmp = a.rec.date.localeCompare(b.rec.date) || a.u.name.localeCompare(b.u.name);
    return s.dir === 'asc' ? cmp : -cmp;
  });

  const worked = rows.reduce((n, r) => n + (r.st.status === 'present' || r.st.status === 'late' ? r.st.worked : 0), 0);
  const overtime = rows.reduce((n, r) => n + r.st.overtime, 0);
  const lateCount = rows.filter((r) => r.st.late > 0).length;
  const absent = rows.filter((r) => r.st.status === 'absent').length;
  const leaveCount = rows.filter((r) => r.st.status === 'leave').length;

  const total = rows.length;
  const page = Math.min(s.page, Math.max(1, Math.ceil(total / PER_PAGE)));
  const pageRows = rows.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const pend = pendingCorrectionsCount(ids);
  const tab = s.tab || 'log';

  return `
  ${pageHead({
    eyebrow: scopeWide ? 'Attendance · team scope' : 'Attendance · my records',
    title: scopeWide ? 'Attendance management' : 'My attendance',
    sub: `${esc(label)} · ${esc(from)} → ${esc(to)} · ${rows.length} record${rows.length === 1 ? '' : 's'}`,
    actionsHtml: `
      <button class="btn btn-sm" data-action="att.export">${ICONS.download} Export CSV</button>
      <button class="btn btn-sm" data-action="clock.correction">${ICONS.edit} Request correction</button>
      ${can('attendance.edit', me) ? `<button class="btn btn-sm btn-primary" data-action="att.addRecord">${ICONS.plus} Add record</button>` : ''}`,
  })}

  <div class="grid grid-4 stagger staging-focus" style="margin-bottom:16px">
    ${kpiCard({ label: 'Hours logged', value: `${(worked / 60).toFixed(1)}h`, icon: 'chart', tone: 'teal' })}
    ${kpiCard({ label: 'Overtime', value: fmtDur(overtime), icon: 'zap', tone: 'amber' })}
    ${kpiCard({ label: 'Late arrivals', value: String(lateCount), icon: 'timer', tone: 'violet' })}
    ${kpiCard({ label: 'Absent / leave', value: `${absent} / ${leaveCount}`, icon: 'leave', tone: 'red' })}
  </div>

  <div class="seg-tabs">
    <button class="${tab === 'log' ? 'is-active' : ''}" data-action="att.tab" data-tab="log">Attendance log</button>
    <button class="${tab === 'corrections' ? 'is-active' : ''}" data-action="att.tab" data-tab="corrections">
      Corrections ${pend ? `<span class="chip amber" style="margin-left:6px">${pend}</span>` : ''}
    </button>
  </div>

  ${tab === 'log' ? `
  <div class="toolbar">
    <div class="btn-group">
      ${[['today', 'Today'], ['week', 'Week'], ['month', 'Month'], ['30', '30 days']].map(([v, l]) => `
        <button class="${s.range === v ? 'is-active' : ''}" data-action="att.range" data-range="${v}">${l}</button>`).join('')}
    </div>
    <input class="input grow" id="attSearch" placeholder="Search employee or ID…" value="${esc(s.q)}" data-enter="att.search" />
    ${scopeWide ? `<select class="select" data-change="att.dept" aria-label="Filter by department">
      <option value="all">All departments</option>
      ${departments().map((d) => `<option value="${esc(d)}" ${s.dept === d ? 'selected' : ''}>${esc(d)}</option>`).join('')}
    </select>` : ''}
    <select class="select" data-change="att.status" aria-label="Filter by status">
      ${[['all', 'All statuses'], ['present', 'Present'], ['working', 'On the clock'], ['late', 'Late'], ['absent', 'Absent'], ['leave', 'On leave']]
        .map(([v, l]) => `<option value="${v}" ${s.status === v ? 'selected' : ''}>${l}</option>`).join('')}
    </select>
  </div>

  <div class="card tight" style="padding:0;overflow:hidden">
    ${pageRows.length ? `
    <div class="table-wrap" style="border:0;border-radius:0">
      <table class="data">
        <thead><tr>
          ${scopeWide ? sortHeader('Employee', 'name', s.sort, s.dir, 'att.sort') : '<th>Employee</th>'}
          ${sortHeader('Date', 'date', s.sort, s.dir, 'att.sort')}
          <th>Shift</th><th>Clock in</th><th>Clock out</th><th>Photo</th>
          ${sortHeader('Worked', 'worked', s.sort, s.dir, 'att.sort')}
          ${sortHeader('Overtime', 'overtime', s.sort, s.dir, 'att.sort')}
          ${sortHeader('Late', 'late', s.sort, s.dir, 'att.sort')}
          <th>Source</th><th>Status</th><th></th>
        </tr></thead>
        <tbody>
          ${pageRows.map(({ rec, u, st }) => `
            <tr>
              <td>${avatarWithName(u, scopeWide ? `${u.employeeId} · ${u.department}` : u.title)}</td>
              <td><span class="cell-main">${esc(fmtDay(rec.date))}</span><div class="cell-sub">${esc(relDay(rec.date))}</div></td>
              <td class="mono" style="font-size:12px">${esc(rec.type === 'leave' ? '—' : `${shiftWindow(u, rec.date).start}–${shiftWindow(u, rec.date).end}`)}</td>
              <td class="mono">${esc(rec.in ? fmtTime12(rec.in) : '—')}</td>
              <td class="mono">${esc(rec.out ? fmtTime12(rec.out) : rec.in ? '—' : '—')}</td>
              <td class="photo-cell" data-rid="${esc(rec.id)}"><span class="faint">—</span></td>
              <td class="num">${esc(rec.type === 'leave' ? '—' : fmtDur(st.worked))}</td>
              <td class="num">${st.overtime ? `<span class="chip amber">${esc(fmtDur(st.overtime))}</span>` : '<span class="faint">—</span>'}</td>
              <td class="num">${st.late ? `<span class="chip red">+${st.late}m</span>` : '<span class="faint">—</span>'}</td>
              <td><span class="chip">${esc(rec.source || 'web')}</span></td>
              <td>${statusChip(rec.type === 'leave' ? 'leave' : st.status)}</td>
              <td>${can('attendance.edit', me) ? `<button class="btn btn-sm btn-ghost btn-icon" data-action="att.edit" data-user="${esc(u.id)}" data-date="${esc(rec.date)}" aria-label="Edit record">${ICONS.edit}</button>` : ''}</td>
            </tr>`).join('')}
        </tbody>
      </table>
    </div>
    ${pager(total, page, PER_PAGE, 'att.page')}` : emptyState({
      iconName: 'clipboard', title: 'No attendance records match',
      text: 'Try a wider date range or clear the filters.',
      actionHtml: `<button class="btn btn-sm" data-action="att.reset">Clear filters</button>`,
    })}
  </div>` : renderCorrections(me, ids)}

  <div class="grid grid-2 mt-4">
    <div class="card">
      <div class="card-title">Hours trend <span class="hint">${esc(label)}</span></div>
      ${hoursTrend(rows, from, to)}
    </div>
    <div class="card">
      <div class="card-title">Status mix</div>
      <div class="grid grid-2" style="gap:10px">
        ${[['Present', rows.filter((r) => r.st.status === 'present').length, 'var(--teal)'],
           ['Late', lateCount, 'var(--amber)'],
           ['On leave', leaveCount, 'var(--violet)'],
           ['Absent', absent, 'var(--red)']].map(([label2, value, color]) => `
          <div style="padding:12px;border:1px solid var(--border);border-radius:12px;background:var(--surface-2)">
            <div class="row" style="gap:6px;font-size:11.5px;color:var(--text-muted);font-weight:600">
              <i style="width:8px;height:8px;border-radius:3px;background:${color};display:inline-block"></i>${label2}
            </div>
            <strong style="font-family:var(--font-display);font-size:20px">${value}</strong>
          </div>`).join('')}
      </div>
      <div class="callout mt-3">${ICONS.info}<span>Absences are derived from scheduled weekdays without a recorded clock-in.</span></div>
    </div>
  </div>`;
}

function hoursTrend(rows, from, to) {
  const days = daysBetween(from, to).slice(-14);
  const labels = days.map((d) => fmtDay(d).split(' ')[0]);
  const values = days.map((d) => {
    const mins = rows.filter((r) => r.rec.date === d).reduce((n, r) => n + (r.st.status === 'present' || r.st.status === 'late' ? r.st.worked : 0), 0);
    return Math.round((mins / 60) * 10) / 10;
  });
  return lineChart(labels, [{ label: 'Hours', values, color: 'var(--accent)' }], { height: 200, format: (v) => `${v}h` });
}

/* ------------------------------ Corrections ------------------------------ */
function renderCorrections(me, ids) {
  const list = correctionsAll()
    .filter((c) => ids.includes(c.userId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const canDecide = can('attendance.edit', me);

  return `
  <div class="card tight" style="padding:0;overflow:hidden">
    ${list.length ? `<div class="table-wrap" style="border:0">
      <table class="data">
        <thead><tr><th>Employee</th><th>Date</th><th>Requested</th><th>Reason</th><th>Status</th><th></th></tr></thead>
        <tbody>${list.map((c) => {
          const u = userById(c.userId);
          return `<tr>
            <td>${avatarWithName(u, u?.department)}</td>
            <td><span class="cell-main">${esc(fmtDay(c.date))}</span><div class="cell-sub">${esc(relDay(c.date))}</div></td>
            <td class="mono" style="font-size:12px">${esc(c.in || '—')} → ${esc(c.out || '—')}</td>
            <td style="max-width:260px"><span class="muted" style="font-size:12.5px">${esc(c.reason || '—')}</span></td>
            <td>${statusChip(c.status)}</td>
            <td class="num">${c.status === 'pending' && canDecide ? `
              <div class="row" style="gap:6px;justify-content:flex-end">
                <button class="btn btn-sm" data-action="corr.decide" data-id="${esc(c.id)}" data-status="rejected">Decline</button>
                <button class="btn btn-sm btn-primary" data-action="corr.decide" data-id="${esc(c.id)}" data-status="approved">Approve</button>
              </div>` : `<span class="faint" style="font-size:11.5px">${esc(c.decidedBy ? `by ${userById(c.decidedBy)?.name || 'manager'}` : '')}</span>`}</td>
          </tr>`;
        }).join('')}</tbody>
      </table></div>` : emptyState({ iconName: 'edit', title: 'No correction requests', text: 'When a missing punch needs fixing, requests appear here for approval.' })}
  </div>`;
}

/* -------------------------------- Schedule ------------------------------- */
export function schedule({ user, query = {} }) {
  const s = state.schedule;
  if (query.employee) s.employeeId = query.employee;
  const manage = can('schedule.manage', user);
  const selfOwn = can('schedule.own', user) && !manage;
  const users = scopedUsers(user).filter((u) => s.dept === 'all' || u.department === s.dept);
  const ids = users.map((u) => u.id);

  const anchor = s.view === 'month'
    ? addMonths(startOfMonth(todayISO()), s.weekOffset)
    : addDays(startOfWeek(todayISO()), s.weekOffset * 7);
  const from = s.view === 'month' ? startOfMonth(anchor) : anchor;
  const to = s.view === 'month' ? endOfMonth(anchor) : addDays(anchor, 6);
  const shifts = (allUsers().length ? [] : []).concat(
    ids.flatMap((id) => shiftsFor(id, from, to)),
  );
  const conflicts = detectConflicts(users, from, to);

  const heading = s.view === 'month'
    ? `${MONTHS[parseISO(anchor).getMonth()]} ${parseISO(anchor).getFullYear()}`
    : `${fmtDay(from)} – ${fmtDay(to, { year: 'numeric' })}`;

  return `
  ${pageHead({
    eyebrow: manage ? 'Roster planning' : 'My schedule',
    title: manage ? 'Team schedule' : 'My schedule',
    sub: `${esc(heading)} · ${shifts.length} shifts · ${conflicts.length} conflict${conflicts.length === 1 ? '' : 's'}`,
    actionsHtml: `
      <div class="btn-group">
        <button class="${s.view === 'week' ? 'is-active' : ''}" data-action="sched.view" data-view="week">Week</button>
        <button class="${s.view === 'month' ? 'is-active' : ''}" data-action="sched.view" data-view="month">Month</button>
      </div>
      ${manage ? `<button class="btn btn-sm btn-primary" data-action="sched.assign">${ICONS.plus} Assign shift</button>` : (selfOwn ? `<button class="btn btn-sm btn-primary" data-action="sched.assign">${ICONS.plus} Add my shift</button>` : '')}
      <button class="btn btn-sm" data-action="sched.scan">${ICONS.upload} Scan schedule</button>
      ${manage ? '' : `<button class="btn btn-sm" data-action="swap.request">${ICONS.refresh} Request swap</button>`}`,
  })}

  ${selfOwn ? `<div class="notice-bar" style="margin-bottom:16px">
      ${ICONS.info}
      <span><strong>You can add your own shifts.</strong> Tap <em>Add my shift</em>, or pick any day in the calendar — your manager is notified and it appears on the roster immediately.</span>
      <button class="btn btn-sm btn-primary" data-action="sched.assign">${ICONS.plus} Add my shift</button>
    </div>` : ''}

  <div class="toolbar">
    <div class="row" style="gap:4px">
      <button class="btn btn-sm btn-icon" data-action="sched.nav" data-dir="-1" aria-label="Previous">${ICONS.chevronLeft}</button>
      <button class="btn btn-sm" data-action="sched.nav" data-dir="0">Today</button>
      <button class="btn btn-sm btn-icon" data-action="sched.nav" data-dir="1" aria-label="Next">${ICONS.chevronRight}</button>
    </div>
    ${manage ? `<select class="select" data-change="sched.dept" aria-label="Department filter">
      <option value="all">All departments</option>
      ${departments().map((d) => `<option value="${esc(d)}" ${s.dept === d ? 'selected' : ''}>${esc(d)}</option>`).join('')}
    </select>` : ''}
    <span class="muted" style="font-size:12.5px;margin-left:auto">${esc(heading)}</span>
  </div>

  ${conflicts.length ? `<div class="notice-bar" style="margin-bottom:16px">
      ${ICONS.alert}
      <span><strong>${conflicts.length} scheduling conflict${conflicts.length === 1 ? '' : 's'}</strong> — ${esc(conflicts.slice(0, 2).map((c) => `${c.user.name} on ${fmtDay(c.date)}`).join('; '))}${conflicts.length > 2 ? '…' : ''}</span>
      <button class="btn btn-sm" data-action="sched.conflicts">Review</button>
    </div>` : ''}

  ${s.view === 'month' ? renderMonth(users, from, to, manage, selfOwn) : renderWeek(users, from, to, manage, selfOwn, user.id)}

  <div class="card mt-4">
    <div class="card-title">Coworkers on duty today <span class="hint">${esc(todayISO())}</span></div>
    ${renderCoworkersToday(users)}
  </div>

  <div class="grid grid-2 mt-4">
    <div class="card">
      <div class="card-title">Coverage by day <span class="hint">scheduled people</span></div>
      ${coverageChart(users, from, to)}
    </div>
    <div class="card">
      <div class="card-title">Shift swap requests</div>
      ${renderSwaps(user, ids, manage)}
    </div>
  </div>`;
}

function renderWeek(users, from, to, manage, selfOwn = false, viewerId = null) {
  const days = daysBetween(from, to);
  return `
  <div class="week-grid">
    ${days.map((d) => {
      const dayShifts = users
        .map((u) => ({ u, shift: shiftFor(u.id, d) }))
        .filter((x) => x.shift);
      const isToday = d === todayISO();
      return `<div class="day-col ${isToday ? 'is-today' : ''}">
        <div class="dc-head"><span>${esc(DOW[(parseISO(d).getDay() + 6) % 7])}</span><span>${esc(d.slice(8))}</span></div>
        ${dayShifts.length ? dayShifts.map(({ u, shift }) => {
          /* A pill is only a control for shifts the viewer can act on: managers on
             anyone's, employees on their own. A coworker's shift is information,
             so it must not look like a button that will do something. */
          const actionable = manage || (selfOwn && u.id === viewerId);
          const tag = actionable ? 'button' : 'div';
          const attrs = actionable ? ` data-action="sched.day" data-date="${esc(d)}" data-user="${esc(u.id)}"` : '';
          return `<${tag} class="shift-pill ${toneFor(u.department)}${actionable ? '' : ' is-static'}"${attrs}
            style="width:100%;text-align:left;border-top:0;border-right:0;border-bottom:0">
            <strong>${esc(u.name.split(' ')[0])} ${esc(u.name.split(' ').slice(-1)[0][0])}.</strong>
            <span>${esc(shift.start)}–${esc(shift.end)}</span>
            ${shift.note ? `<div style="font-size:10px;color:var(--text-faint)">${esc(shift.note)}</div>` : ''}
          </${tag}>`;
        }).join('')
          : `<div class="faint" style="font-size:11.5px;padding:8px 0">No shifts</div>`}
        ${(manage || selfOwn) ? `<button class="btn btn-sm btn-ghost" style="width:100%;margin-top:6px;font-size:11px" data-action="sched.assign" data-date="${esc(d)}">${ICONS.plus} ${selfOwn && !manage ? 'Add mine' : 'Add'}</button>` : ''}
      </div>`;
    }).join('')}
  </div>`;
}

function renderCoworkersToday(users) {
  const today = todayISO();
  const onDuty = users.filter((u) => shiftFor(u.id, today));
  if (!onDuty.length) return `<p class="muted" style="font-size:13px;margin:0">No coworkers scheduled today.</p>`;
  return `<div style="display:flex;flex-wrap:wrap;gap:8px">
    ${onDuty.map((u) => {
      const sh = shiftFor(u.id, today);
      return `<div class="chip" style="display:inline-flex;align-items:center;gap:6px;padding:6px 10px">
        <span style="width:22px;height:22px;border-radius:50%;background:var(--accent-soft);color:var(--accent);display:inline-flex;align-items:center;justify-content:center;font-size:10px;font-weight:700">${esc(u.name.split(' ').map((n) => n[0]).join('').slice(0, 2))}</span>
        <span>${esc(u.name)}</span>
        <span class="mono" style="font-size:11px;color:var(--text-faint)">${esc(sh.start)}–${esc(sh.end)}</span>
      </div>`;
    }).join('')}
  </div>`;
}

function renderMonth(users, from, to, manage, selfOwn = false) {
  const days = daysBetween(from, to);
  const pad = (parseISO(from).getDay() + 6) % 7;
  return `
  <div class="card">
    <div class="cal-scroll">
      <div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;margin-bottom:6px;min-width:280px">
        ${DOW.map((d) => `<div style="text-align:center;font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--text-faint)">${d}</div>`).join('')}
      </div>
      <div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;min-width:280px">
      ${Array.from({ length: pad }).map(() => '<div></div>').join('')}
      ${days.map((d) => {
        const dayShifts = users.filter((u) => shiftFor(u.id, d));
        const isToday = d === todayISO();
        return `<button data-action="sched.day" data-date="${esc(d)}" style="text-align:left;border:1px solid ${isToday ? 'var(--accent)' : 'var(--border)'};background:var(--surface);border-radius:10px;padding:7px;min-height:76px;transition:all .18s ease;cursor:pointer">
          <div style="font-size:11.5px;font-weight:700;color:${isToday ? 'var(--accent)' : 'var(--text)'}">${esc(d.slice(8))}</div>
          ${dayShifts.length ? `<div style="margin-top:4px;font-size:10px;color:var(--text-muted)">${dayShifts.length} shift${dayShifts.length === 1 ? '' : 's'}</div>
            <div style="display:flex;gap:2px;margin-top:5px;flex-wrap:wrap">
              ${dayShifts.slice(0, 4).map((u) => `<span style="width:6px;height:6px;border-radius:50%;background:${toneColor(u.department)}"></span>`).join('')}
              ${dayShifts.length > 4 ? `<span style="font-size:9px;color:var(--text-faint)">+${dayShifts.length - 4}</span>` : ''}
            </div>` : `<div style="font-size:10px;color:var(--text-faint);margin-top:4px">—</div>`}
        </button>`;
      }).join('')}
    </div>
    </div>
  </div>`;
}

function coverageChart(users, from, to) {
  const days = daysBetween(from, to).slice(0, 14);
  const labels = days.map((d) => fmtDay(d).split(' ')[0]);
  const values = days.map((d) => users.filter((u) => shiftFor(u.id, d)).length);
  return barChart(labels, values, { height: 190, format: (v) => `${v}` });
}

function renderSwaps(user, ids, manage) {
  const list = swapsAll().filter((s) => ids.includes(s.requesterId) || ids.includes(s.targetId) || s.requesterId === user.id);
  if (!list.length) return emptyState({ iconName: 'refresh', title: 'No swap requests', text: 'Employees can request a swap from their schedule.' });
  return `<div class="list">${list.map((sw) => `
    <div class="list-item">
      <span class="chip">${esc(fmtDay(sw.date))}</span>
      <div class="li-main">
        <strong>${esc(userById(sw.requesterId)?.name || 'Unknown')} ${sw.targetId ? `→ ${esc(userById(sw.targetId)?.name || '')}` : ''}</strong>
        <span>${esc(sw.note || 'Shift swap')}</span>
      </div>
      ${statusChip(sw.status)}
      ${sw.status === 'pending' && manage ? `<div class="row" style="gap:4px">
        <button class="btn btn-sm btn-icon" data-action="swap.decide" data-id="${esc(sw.id)}" data-status="rejected" aria-label="Decline">${ICONS.close}</button>
        <button class="btn btn-sm btn-icon btn-primary" data-action="swap.decide" data-id="${esc(sw.id)}" data-status="approved" aria-label="Approve">${ICONS.check}</button>
      </div>` : ''}
    </div>`).join('')}</div>`;
}

function toneFor(dept) {
  return { Engineering: '', Sales: 'teal', Operations: 'amber', Finance: 'violet', Support: 'violet' }[dept] || '';
}
function toneColor(dept) {
  return { Engineering: 'var(--accent)', Sales: 'var(--teal)', Operations: 'var(--amber)', Finance: 'var(--violet)', Support: 'var(--violet)' }[dept] || 'var(--text-faint)';
}

/* --------------------------- Conflict detection -------------------------- */
function detectConflicts(users, from, to) {
  const out = [];
  for (const u of users) {
    const shifts = shiftsFor(u.id, from, to);
    const byDate = new Map();
    for (const sh of shifts) {
      if (!byDate.has(sh.date)) byDate.set(sh.date, []);
      byDate.get(sh.date).push(sh);
    }
    for (const [date, list] of byDate) {
      if (list.length > 1) {
        for (let i = 0; i < list.length; i++) {
          for (let j = i + 1; j < list.length; j++) {
            const a = list[i]; const b = list[j];
            if (timeToMin(a.start) < timeToMin(b.end) && timeToMin(b.start) < timeToMin(a.end)) {
              out.push({ user: u, date, type: 'overlap', detail: `${a.start}–${a.end} overlaps ${b.start}–${b.end}` });
            }
          }
        }
      }
      const onLeave = leaveAll().some((l) => l.userId === u.id && l.status === 'approved' && l.startDate <= date && l.endDate >= date);
      if (onLeave) out.push({ user: u, date, type: 'leave', detail: 'Scheduled while on approved leave' });
    }
    if (u.status !== 'active') {
      shifts.filter((sh) => sh.date >= todayISO()).forEach((sh) => out.push({ user: u, date: sh.date, type: 'status', detail: 'Scheduled while account is not active' }));
    }
  }
  return out;
}

/* --------------------------------- Modals -------------------------------- */
function assignModal({ date = todayISO(), userId = '', start = '', end = '' } = {}) {
  const user = currentUser();
  const manage = can('schedule.manage', user);
  const users = manage
    ? scopedUsers(user).filter((u) => u.status === 'active')
    : [user].filter((u) => u.status === 'active');
  const locked = !manage;
  const modal = openModal({
    title: locked ? 'Add my shift' : 'Assign a shift',
    subtitle: locked ? 'Add or update your own shift' : 'Overlaps and approved leave are checked before saving',
    body: `<form data-form="sched.assign" id="assignForm">
      <div class="field"><label for="asUser">Employee</label>
        <select class="select" id="asUser" name="userId" required ${locked ? 'disabled' : ''}>
          ${locked ? '' : '<option value="">Choose an employee…</option>'}
          ${users.map((u) => `<option value="${esc(u.id)}" ${userId === u.id || locked ? 'selected' : ''}>${esc(u.name)} · ${esc(u.department)}</option>`).join('')}
        </select>
        ${locked ? `<input type="hidden" name="userId" value="${esc(user.id)}" />` : ''}
      </div>
      <div class="field"><label for="asDate">Date</label><input class="input" type="date" id="asDate" name="date" value="${esc(date)}" required /></div>
      <div class="form-grid">
        <div class="field"><label for="asStart">Start</label><input class="input" type="time" id="asStart" name="start" value="${esc(start || settings().workStart)}" required /></div>
        <div class="field"><label for="asEnd">End</label><input class="input" type="time" id="asEnd" name="end" value="${esc(end || settings().workEnd)}" required /></div>
      </div>
      <div class="field"><label for="asNote">Note (optional)</label><input class="input" id="asNote" name="note" placeholder="e.g. Late coverage, training" /></div>
      <div id="assignWarn"></div>
    </form>`,
    footer: `<button class="btn" data-modal-close>Cancel</button>
      <button class="btn btn-primary" type="submit" form="assignForm">Save shift</button>`,
  });
  modal.querySelector('#assignForm').addEventListener('input', () => {
    const warn = modal.querySelector('#assignWarn');
    const userIdVal = modal.querySelector('#asUser').value;
    const dateVal = modal.querySelector('#asDate').value;
    const startVal = modal.querySelector('#asStart').value;
    const endVal = modal.querySelector('#asEnd').value;
    if (!userIdVal || !dateVal) { warn.innerHTML = ''; return; }
    const leave = leaveAll().find((l) => l.userId === userIdVal && l.status === 'approved' && l.startDate <= dateVal && l.endDate >= dateVal);
    if (leave) {
      warn.innerHTML = `<div class="callout red">${ICONS.alert}<span>${esc(userById(userIdVal)?.name)} is on approved leave on this date. Pick another date or employee.</span></div>`;
      return;
    }
    if (startVal && endVal && timeToMin(endVal) <= timeToMin(startVal)) {
      warn.innerHTML = `<div class="callout amber">${ICONS.alert}<span>The end time must be after the start time.</span></div>`;
      return;
    }
    warn.innerHTML = '';
  });
  return modal;
}

/* -------------------------------- Actions -------------------------------- */
onAction('att.tab', (ds) => { state.attendance.tab = ds.tab; refreshApp(); });
onAction('att.range', (ds) => { state.attendance.range = ds.range; state.attendance.page = 1; refreshApp(); });
onAction('att.page', (ds) => { state.attendance.page = Number(ds.page); refreshApp(); });
onAction('att.sort', (ds) => {
  const s = state.attendance;
  if (s.sort === ds.sort) s.dir = s.dir === 'asc' ? 'desc' : 'asc';
  else { s.sort = ds.sort; s.dir = ds.sort === 'date' ? 'desc' : 'asc'; }
  refreshApp();
});
onAction('att.search', (ds, input) => { state.attendance.q = input.value; state.attendance.page = 1; refreshApp(); });
onAction('att.dept', (ds, sel) => { state.attendance.dept = sel.value; state.attendance.page = 1; refreshApp(); });
onAction('att.status', (ds, sel) => { state.attendance.status = sel.value; state.attendance.page = 1; refreshApp(); });
onAction('att.reset', () => {
  Object.assign(state.attendance, { q: '', dept: 'all', status: 'all', range: 'month', page: 1 });
  refreshApp();
});

onAction('att.photo', async (ds) => {
  const rec = await photoGet(ds.id);
  const src = ds.which === 'out' ? rec?.outPhoto : rec?.inPhoto;
  if (!src) { toast('No photo available.', 'warn'); return; }
  openModal({
    title: ds.which === 'out' ? 'Clock-out photo' : 'Clock-in photo',
    size: 'narrow',
    body: `<div style="text-align:center"><img src="${src}" alt="Attendance photo" style="max-width:100%;border-radius:12px" /></div>`,
  });
});

onAction('att.export', () => {
  const user = currentUser();
  const s = state.attendance;
  const { from, to } = rangeFor(s.range);
  const ids = scopedUsers(user).map((u) => u.id);
  let rows = recordsInRange(ids, from, to);
  if (s.dept !== 'all') rows = rows.filter((r) => userById(r.userId)?.department === s.dept);
  if (s.status !== 'all') rows = rows.filter((r) => recordStats(r, userById(r.userId), r.date).status === s.status);
  const csv = toCSV(
    ['Employee', 'Employee ID', 'Department', 'Date', 'Clock in', 'Clock out', 'Break (min)', 'Worked (h)', 'Overtime (h)', 'Late (min)', 'Status', 'Source'],
    rows.map((r) => {
      const u = userById(r.userId);
      const st = recordStats(r, u, r.date);
      return [u?.name || '', u?.employeeId || '', u?.department || '', r.date, r.in || '', r.out || '',
        Math.round(st.breakMin), (st.worked / 60).toFixed(2), (st.overtime / 60).toFixed(2), st.late, st.status, r.source || ''];
    }),
  );
  downloadFile(`timecard-attendance-${from}-to-${to}.csv`, csv, 'text/csv;charset=utf-8');
  toast('Attendance exported as CSV.', 'success');
});

onAction('att.addRecord', () => openRecordModal());
onAction('att.edit', (ds) => openRecordModal(ds.user, ds.date));

function openRecordModal(userId = '', date = todayISO()) {
  const me = currentUser();
  if (!can('attendance.edit', me)) { toast('You do not have permission to edit records.', 'error'); return; }
  const users = scopedUsers(me);
  const rec = userId ? recordFor(userId, date) : null;
  const modal = openModal({
    title: userId ? 'Edit attendance record' : 'Add attendance record',
    subtitle: 'Administrative edits are written to the audit log',
    body: `<form data-form="att.record" id="recordForm">
      <div class="field"><label for="recUser">Employee</label>
        <select class="select" id="recUser" name="userId" required>
          <option value="">Choose an employee…</option>
          ${users.map((u) => `<option value="${esc(u.id)}" ${userId === u.id ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}
        </select></div>
      <div class="field"><label for="recDate">Date</label><input class="input" type="date" id="recDate" name="date" value="${esc(date)}" required /></div>
      <div class="form-grid">
        <div class="field"><label for="recIn">Clock in</label><input class="input" type="time" id="recIn" name="in" value="${esc(rec?.in || '')}" /></div>
        <div class="field"><label for="recOut">Clock out</label><input class="input" type="time" id="recOut" name="out" value="${esc(rec?.out || '')}" /></div>
      </div>
      <div class="field"><label for="recNote">Note</label><input class="input" id="recNote" name="note" value="${esc(rec?.note || '')}" placeholder="Reason for the edit" /></div>
    </form>`,
    footer: `<button class="btn" data-modal-close>Cancel</button>
      <button class="btn btn-primary" type="submit" form="recordForm">Save record</button>`,
  });
  return modal;
}

onAction('form:att.record', (data) => {
  const me = currentUser();
  if (!data.userId || !data.date) { toast('Select an employee and a date.', 'warn'); return; }
  if (data.in && data.out && timeToMin(data.out) <= timeToMin(data.in)) {
    toast('Clock out must be after clock in.', 'error');
    return;
  }
  saveAttendance(me, data.userId, data.date, data);
  closeModal();
  toast('Attendance record saved.', 'success');
  refreshApp();
});

onAction('corr.decide', (ds) => {
  const me = currentUser();
  const result = decideCorrection(me, ds.id, ds.status);
  if (!result.ok) { toast(result.error, 'error'); return; }
  toast(`Correction ${ds.status}.`, 'success');
  refreshApp();
});

onAction('sched.view', (ds) => { state.schedule.view = ds.view; state.schedule.weekOffset = 0; refreshApp(); });
onAction('sched.nav', (ds) => {
  const dir = Number(ds.dir);
  state.schedule.weekOffset = dir === 0 ? 0 : state.schedule.weekOffset + dir;
  refreshApp();
});
onAction('sched.dept', (ds, sel) => { state.schedule.dept = sel.value; refreshApp(); });

onAction('sched.assign', (ds) => assignModal({ date: ds.date || todayISO() }));

onAction('sched.scan', async () => {
  const user = currentUser();
  if (!user) return;
  const file = await new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*';
    input.onchange = () => resolve(input.files && input.files[0] ? input.files[0] : null);
    input.click();
  });
  if (!file) return;
  const modal = openModal({
    title: 'Scan schedule photo',
    size: 'wide',
    body: `<div id="scanStatus" class="muted" style="margin-bottom:8px">Loading OCR engine…</div>
      <div class="field"><label for="scanDate">Date to apply</label><input class="input" type="date" id="scanDate" value="${esc(todayISO())}" /></div>
      <div class="field"><label for="scanText">Recognized text (editable)</label><textarea class="textarea" id="scanText" rows="8" placeholder="OCR result will appear here…"></textarea></div>
      <div id="scanPreview" class="muted" style="font-size:12.5px"></div>`,
    footer: `<button class="btn" data-modal-close>Cancel</button>
      <button class="btn btn-primary" id="scanApply">Apply shifts</button>`,
  });
  const status = modal.querySelector('#scanStatus');
  const textArea = modal.querySelector('#scanText');
  const preview = modal.querySelector('#scanPreview');
  const applyBtn = modal.querySelector('#scanApply');
  try {
    if (!window.Tesseract) {
      status.textContent = 'Loading OCR engine…';
      await new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
        s.onload = resolve; s.onerror = reject;
        document.head.appendChild(s);
      });
    }
    status.textContent = 'Recognizing text…';
    const { data } = await window.Tesseract.recognize(file, 'eng', {
      logger: (m) => { if (m.status) status.textContent = `${m.status} ${Math.round((m.progress || 0) * 100)}%`; },
    });
    textArea.value = data.text || '';
    status.textContent = 'Done. Review and apply.';
  } catch (e) {
    status.textContent = 'OCR failed: ' + (e?.message || e);
    return;
  }
  const doParse = () => {
    const date = modal.querySelector('#scanDate').value || todayISO();
    const users = scopedUsers(currentUser());
    const lines = (textArea.value || '').split(/\n/);
    const found = [];
    for (const line of lines) {
      const tm = line.match(/(\d{1,2}:\d{2})\s*[-–—to]+\s*(\d{1,2}:\d{2})/);
      if (!tm) continue;
      const low = line.toLowerCase();
      const emp = users.find((u) => low.includes(u.name.toLowerCase()) || low.includes((u.name.split(' ')[0] || '').toLowerCase()));
      if (emp) found.push({ userId: emp.id, name: emp.name, start: tm[1], end: tm[2] });
      else if (!can('schedule.manage', user)) found.push({ userId: user.id, name: user.name, start: tm[1], end: tm[2] });
    }
    preview.innerHTML = found.length
      ? `Detected ${found.length} shift(s): ` + found.map((f) => `${esc(f.name)} ${esc(f.start)}–${esc(f.end)}`).join(', ')
      : 'No shifts detected. Edit the text or assign manually.';
    return { date, found };
  };
  textArea.addEventListener('input', doParse);
  modal.querySelector('#scanDate').addEventListener('change', doParse);
  doParse();
  applyBtn.addEventListener('click', () => {
    const { date, found } = doParse();
    if (!found.length) { toast('No shifts detected to apply.', 'warn'); return; }
    found.forEach((f) => assignShift(currentUser(), { userId: f.userId, date, start: f.start, end: f.end, note: 'Scanned from photo' }));
    closeModal();
    toast(`Applied ${found.length} shift(s) for ${date}.`, 'success', 'Schedule scanned');
    refreshApp();
  });
});

onAction('sched.day', (ds) => {
  const user = currentUser();
  const target = userById(ds.user || user.id);
  const dayShifts = shiftsFor(target?.id || user.id, ds.date, ds.date);
  const manage = can('schedule.manage', user);
  const selfOwn = can('schedule.own', user) && !manage;
  openModal({
    title: fmtLong(ds.date),
    subtitle: `${esc(target?.name || 'Schedule')} · ${esc(target?.department || '')}`,
    body: dayShifts.length ? `<div class="list">${dayShifts.map((sh) => `
      <div class="list-item">
        <span class="kpi-icon" style="width:34px;height:34px">${ICONS.calendar}</span>
        <div class="li-main"><strong>${esc(fmtTime12(sh.start))} – ${esc(fmtTime12(sh.end))}</strong>
        <span>${esc(sh.note || 'Regular shift')}</span></div>
        ${(manage || (selfOwn && target?.id === user.id)) ? `<button class="btn btn-sm btn-danger" data-action="sched.remove" data-user="${esc(target.id)}" data-date="${esc(ds.date)}">Remove</button>` : ''}
      </div>`).join('')}</div>`
      : emptyState({ iconName: 'calendar', title: 'No shift scheduled', text: 'This day is currently unassigned.' }),
    footer: `${(manage || selfOwn) ? `<button class="btn btn-primary" data-action="sched.assign" data-date="${esc(ds.date)}">${ICONS.plus} ${selfOwn && !manage ? 'Add my shift' : 'Assign shift'}</button>` : ''}
      <button class="btn" data-modal-close>Close</button>`,
  });
});

onAction('form:sched.assign', (data) => {
  const me = currentUser();
  const manage = can('schedule.manage', me);
  if (!manage && !can('schedule.own', me)) { toast('You do not have permission to edit schedules.', 'error'); return; }
  if (!data.userId) { toast('Choose an employee.', 'warn'); return; }
  if (!manage && data.userId !== me.id) { toast('You can only manage your own schedule.', 'error'); return; }
  if (timeToMin(data.end) <= timeToMin(data.start)) { toast('End time must be after start time.', 'error'); return; }
  const onLeave = leaveAll().find((l) => l.userId === data.userId && l.status === 'approved' && l.startDate <= data.date && l.endDate >= data.date);
  if (onLeave) { toast('That employee is on approved leave on this date.', 'error'); return; }
  assignShift(me, data);
  closeModal();
  toast('Shift saved and the employee was notified.', 'success');
  refreshApp();
});

onAction('sched.remove', (ds) => {
  const me = currentUser();
  const manage = can('schedule.manage', me);
  if (!manage && !(can('schedule.own', me) && ds.user === me.id)) { toast('You can only remove your own shifts.', 'error'); return; }
  confirmDialog({
    title: 'Remove this shift?',
    message: 'The employee will be notified that the shift was removed.',
    confirmText: 'Remove shift',
    onConfirm: () => {
      removeShift(me, ds.user, ds.date);
      closeModal();
      toast('Shift removed.', 'success');
      refreshApp();
    },
  });
});

onAction('sched.conflicts', () => {
  const me = currentUser();
  const users = scopedUsers(me);
  const conf = detectConflicts(users, todayISO(), addDays(todayISO(), 21));
  openModal({
    title: 'Scheduling conflicts',
    subtitle: 'Overlaps, leave collisions and inactive accounts',
    body: conf.length ? `<div class="list">${conf.map((c) => `
      <div class="list-item">
        <span class="chip ${c.type === 'leave' ? 'violet' : 'amber'}">${esc(c.type)}</span>
        <div class="li-main"><strong>${esc(c.user.name)}</strong><span>${esc(fmtDay(c.date))} · ${esc(c.detail)}</span></div>
      </div>`).join('')}</div>` : emptyState({ iconName: 'check', title: 'No conflicts found', text: 'The next three weeks are clean.' }),
    footer: `<button class="btn" data-modal-close>Close</button>`,
  });
});

onAction('swap.request', () => {
  const me = currentUser();
  const upcoming = shiftsFor(me.id, todayISO(), addDays(todayISO(), 30));
  const colleagues = allUsers().filter((u) => u.id !== me.id && u.department === me.department && u.status === 'active');
  openModal({
    title: 'Request a shift swap',
    subtitle: 'Your manager will review the request',
    body: upcoming.length ? `<form data-form="swap.request" id="swapForm">
      <div class="field"><label for="swDate">My shift</label>
        <select class="select" id="swDate" name="date" required>
          ${upcoming.map((sh) => `<option value="${esc(sh.date)}">${esc(fmtDay(sh.date))} · ${esc(sh.start)}–${esc(sh.end)}</option>`).join('')}
        </select></div>
      <div class="field"><label for="swTarget">Swap with (optional)</label>
        <select class="select" id="swTarget" name="targetId">
          <option value="">Anyone available</option>
          ${colleagues.map((u) => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join('')}
        </select></div>
      <div class="field"><label for="swNote">Reason</label><textarea class="textarea" id="swNote" name="note" rows="3" placeholder="Why do you need to swap?"></textarea></div>
    </form>` : emptyState({ iconName: 'calendar', title: 'No upcoming shifts', text: 'You need a scheduled shift before requesting a swap.' }),
    footer: `${upcoming.length ? '<button class="btn" data-modal-close>Cancel</button><button class="btn btn-primary" type="submit" form="swapForm">Send request</button>' : '<button class="btn" data-modal-close>Close</button>'}`,
  });
});

onAction('form:swap.request', (data) => {
  const me = currentUser();
  requestSwap(me, data);
  closeModal();
  toast('Swap request sent for approval.', 'success');
  refreshApp();
});

onAction('swap.decide', (ds) => {
  const me = currentUser();
  decideSwap(me, ds.id, ds.status);
  toast(`Swap ${ds.status}.`, 'success');
  refreshApp();
});

export async function attendanceMount() {
  const cells = document.querySelectorAll('.photo-cell');
  for (const cell of cells) {
    const rid = cell.dataset.rid;
    if (!rid) continue;
    try {
      const p = await photoGet(rid);
      if (!p) { cell.innerHTML = '<span class="faint">—</span>'; continue; }
      const thumbs = [];
      if (p.inPhoto) thumbs.push(`<img src="${p.inPhoto}" alt="Clock in photo" style="width:34px;height:34px;object-fit:cover;border-radius:6px;cursor:pointer" data-action="att.photo" data-id="${rid}" data-which="in" />`);
      if (p.outPhoto) thumbs.push(`<img src="${p.outPhoto}" alt="Clock out photo" style="width:34px;height:34px;object-fit:cover;border-radius:6px;cursor:pointer" data-action="att.photo" data-id="${rid}" data-which="out" />`);
      cell.innerHTML = thumbs.length ? `<div style="display:flex;gap:4px">${thumbs.join('')}</div>` : '<span class="faint">—</span>';
    } catch (e) { cell.innerHTML = '<span class="faint">—</span>'; }
  }
}
export function scheduleMount() {}
