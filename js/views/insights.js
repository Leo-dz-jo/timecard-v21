/* Timecard — reports, AI assistant, notifications and settings */

import {
  esc, ICONS, toast, openModal, closeModal, confirmDialog, fmtDur, fmtTime12, fmtDay, fmtLong,
  fmtMonth, relTime, relDay, todayISO, addDays, startOfWeek, endOfWeek, startOfMonth,
  endOfMonth, daysBetween, downloadFile, toCSV, lineChart, barChart, donutChart, parseISO,
} from '../core.js?v=50';
import {
  currentUser, can, allUsers, userById, visibleUsers, visibleUserIds, recordsInRange, recordStats, departments,
  leaveAll, leaveBalance, LEAVE_TYPES, notificationsFor, unreadCount, markAllNotificationsRead,
  markNotificationRead, postAnnouncement, announcements, settings as getSettings, saveSettings, auditLog,
  exportDatabase, replaceDatabase, resetDemoData, departmentBreakdown, todaySnapshot,
  attendanceSummary, recordsFor, shiftWindow, shiftsFor, logAudit, save, notify, getDB,
  startEmptyWorkspace, isDemoWorkspace, endSession,
  emailJSConfigured, emailJSConfig, sendTestEmail,
  databaseInfo, databaseIssues, repairWorkspace,
  syncStatus, syncNow, localBackupInfo, restoreLocalBackup,
} from '../data.js?v=50';
import { setConvexUrl, getConvexUrlValue, convexEnabled, cloudProvider } from '../convex.js?v=50';
import {
  onAction, state, pageHead, kpiCard, avatarHtml, statusChip, emptyState, barRows, deptChip,
  refreshApp, avatarWithName, sortHeader,
} from '../ui.js?v=50';

/* --------------------------------- Reports -------------------------------- */
function rangeFor(range) {
  const t = todayISO();
  switch (range) {
    case 'week': return { from: startOfWeek(t), to: endOfWeek(t), label: 'This week' };
    case '30': return { from: addDays(t, -29), to: t, label: 'Last 30 days' };
    case '90': return { from: addDays(t, -89), to: t, label: 'Last 90 days' };
    default: return { from: startOfMonth(t), to: endOfMonth(t), label: 'This month' };
  }
}

export function reports({ user }) {
  const s = state.reports;
  const { from, to, label } = rangeFor(s.range);
  const users = visibleUsers(user).filter((u) => s.dept === 'all' || u.department === s.dept);
  const ids = users.map((u) => u.id);
  const summary = attendanceSummary(users, from, to);
  const perDay = new Map();
  for (const d of daysBetween(from, to)) perDay.set(d, { worked: 0, ot: 0 });
  for (const rec of recordsInRange(ids, from, to)) {
    const st = recordStats(rec, userById(rec.userId), rec.date);
    const bucket = perDay.get(rec.date);
    if (!bucket) continue;
    if (st.status === 'present' || st.status === 'late') { bucket.worked += st.worked; bucket.ot += st.overtime; }
  }
  const dayList = [...perDay.entries()];
  const labels = dayList.map(([d]) => fmtDay(d).split(' ')[0]);
  const workedSeries = dayList.map(([, v]) => Math.round((v.worked / 60) * 10) / 10);
  const otSeries = dayList.map(([, v]) => Math.round((v.ot / 60) * 10) / 10);

  const rows = users.map((u) => {
    const sum = attendanceSummary([u], from, to);
    const scheduled = daysBetween(from, to).filter((d) => {
      const dow = parseISO(d).getDay();
      return dow !== 0 && dow !== 6;
    }).length;
    const rate = Math.round(((scheduled - sum.absent) / Math.max(1, scheduled)) * 100);
    return { user: u, ...sum, rate };
  }).sort((a, b) => b.worked - a.worked);

  const depts = departmentBreakdown(ids, from, to);
  const totalLate = rows.reduce((n, r) => n + r.lateCount, 0);
  const totalAbsent = rows.reduce((n, r) => n + r.absent, 0);

  return `
  ${pageHead({
    eyebrow: 'Analytics',
    title: 'Reports & insight',
    sub: `${esc(label)} · ${users.length} people · ${esc(from)} → ${esc(to)}`,
    actionsHtml: `
      <button class="btn btn-sm" data-action="rep.export">${ICONS.download} Excel (CSV)</button>
      <button class="btn btn-sm" data-action="rep.print">${ICONS.printer} PDF</button>`,
  })}

  <div class="toolbar">
    <div class="btn-group">
      ${[['week', 'Week'], ['month', 'Month'], ['30', '30 days'], ['90', '90 days']]
        .map(([v, l]) => `<button class="${s.range === v ? 'is-active' : ''}" data-action="rep.range" data-range="${v}">${l}</button>`).join('')}
    </div>
    <select class="select" data-change="rep.dept" aria-label="Department">
      <option value="all">All departments</option>
      ${[...new Set(allUsers().map((u) => u.department))].sort().map((d) => `<option value="${esc(d)}" ${s.dept === d ? 'selected' : ''}>${esc(d)}</option>`).join('')}
    </select>
  </div>

  <div class="grid grid-4 stagger staging-focus" style="margin-bottom:16px">
    ${kpiCard({ label: 'Total hours', value: `${(summary.worked / 60).toFixed(1)}h`, icon: 'chart', tone: 'teal', foot: `<span class="muted">${summary.days} recorded days</span>` })}
    ${kpiCard({ label: 'Overtime', value: `${(summary.overtime / 60).toFixed(1)}h`, icon: 'zap', tone: 'amber', foot: `<span class="muted">${((summary.overtime / Math.max(1, summary.worked)) * 100).toFixed(1)}% of hours</span>` })}
    ${kpiCard({ label: 'Late arrivals', value: String(totalLate), icon: 'timer', tone: 'violet', foot: `<span class="muted">${(summary.late / Math.max(1, totalLate)).toFixed(1)}m average</span>` })}
    ${kpiCard({ label: 'Absences', value: String(totalAbsent), icon: 'leave', tone: 'red', foot: `<span class="muted">${summary.leave} leave days</span>` })}
  </div>

  <div class="card" style="margin-bottom:16px">
    <div class="card-title">Hours &amp; overtime trend
      <span class="chart-legend"><span><i style="background:var(--accent)"></i>Hours</span><span><i style="background:var(--amber)"></i>Overtime</span></span>
    </div>
    ${lineChart(labels, [
      { label: 'Hours', values: workedSeries, color: 'var(--accent)' },
      { label: 'Overtime', values: otSeries, color: 'var(--amber)' },
    ], { height: 240, format: (v) => `${v}h`, showArea: true })}
  </div>

  <div class="grid grid-2" style="margin-bottom:16px">
    <div class="card">
      <div class="card-title">Hours by department</div>
      ${barRows(depts.map((d) => ({ label: d.department, value: Math.round(d.worked / 60), color: 'var(--accent)' })), { format: (v) => `${v}h` })}
    </div>
    <div class="card">
      <div class="card-title">Overtime by department</div>
      ${barRows(depts.map((d) => ({ label: d.department, value: Math.round(d.overtime / 60), color: 'var(--amber)' })), { format: (v) => `${v}h` })}
    </div>
  </div>

  <div class="card tight" style="padding:0;overflow:hidden">
    <div style="padding:16px 16px 0"><div class="card-title">Employee performance summary</div></div>
    <div class="table-wrap" style="border:0">
      <table class="data">
        <thead><tr><th>Employee</th><th>Department</th><th class="num">Days</th><th class="num">Hours</th><th class="num">Overtime</th><th class="num">Late</th><th class="num">Absent</th><th class="num">Attendance</th><th></th></tr></thead>
        <tbody>
          ${rows.slice(0, 30).map((r) => `<tr class="is-clickable" data-action="emp.view" data-id="${esc(r.user.id)}">
            <td>${avatarWithName(r.user, r.user.title)}</td>
            <td>${deptChip(r.user.department)}</td>
            <td class="num mono">${r.days}</td>
            <td class="num mono">${(r.worked / 60).toFixed(1)}</td>
            <td class="num mono">${(r.overtime / 60).toFixed(1)}</td>
            <td class="num">${r.lateCount ? `<span class="chip amber">${r.lateCount}</span>` : '—'}</td>
            <td class="num">${r.absent ? `<span class="chip red">${r.absent}</span>` : '—'}</td>
            <td class="num"><span class="chip ${r.rate >= 95 ? 'teal' : r.rate >= 85 ? 'amber' : 'red'}">${r.rate}%</span></td>
            <td class="num"><button class="btn btn-sm btn-ghost" data-action="emp.view" data-id="${esc(r.user.id)}">${ICONS.chevronRight}</button></td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>
  </div>

  <div class="grid grid-3 mt-4">
    <div class="card">
      <div class="card-title">Punctuality</div>
      ${donutChart([
        { label: 'On time', value: Math.max(0, summary.present - summary.lateCount), color: 'var(--teal)' },
        { label: 'Late', value: summary.lateCount, color: 'var(--amber)' },
        { label: 'Absent', value: summary.absent, color: 'var(--red)' },
      ], { size: 150, thickness: 15, centerValue: `${summary.present ? Math.round(((summary.present - summary.lateCount) / summary.present) * 100) : 0}%`, centerLabel: 'on time' })}
    </div>
    <div class="card">
      <div class="card-title">Most overtime</div>
      ${barRows(rows.slice().sort((a, b) => b.overtime - a.overtime).slice(0, 5).map((r) => ({ label: r.user.name, value: Math.round(r.overtime / 60) })), { format: (v) => `${v}h` })}
    </div>
    <div class="card">
      <div class="card-title">Most late days</div>
      ${barRows(rows.slice().sort((a, b) => b.lateCount - a.lateCount).slice(0, 5).map((r) => ({ label: r.user.name, value: r.lateCount })), { format: (v) => `${v}` })}
    </div>
  </div>`;
}

/* --------------------------------- Assistant ------------------------------ */
const SUGGESTIONS = [
  'Who arrived late this week?',
  'How many employees are absent today?',
  'Which department has the highest overtime?',
  'Generate a summary of this month\'s attendance.',
  'Who forgot to clock out?',
  'Who is on leave next week?',
  'How many hours did I work this month?',
  'Which department is short-staffed today?',
];

export function assistant({ user }) {
  const s = state.assistant;
  if (!s.messages.length) {
    s.messages.push({
      role: 'bot',
      html: `<p>Hi ${esc(user.name.split(' ')[0])} — I'm the Timecard workforce assistant. Ask me about attendance, lateness, overtime, leave, schedules, headcount or your own hours, and I'll answer from the records in this workspace.</p>
        <p class="muted" style="font-size:12px;margin:0">Scope: <strong>${can('attendance.viewAll', user) ? 'entire organisation' : can('attendance.viewTeam', user) ? `${esc(user.department)} department` : 'your own records'}</strong>.</p>`,
    });
  }

  return `
  ${pageHead({
    eyebrow: 'AI workforce assistant',
    title: 'Ask your workforce data anything',
    sub: 'Answers are computed from live workspace records and limited to your permissions.',
    actionsHtml: `<button class="btn btn-sm" data-action="assistant.clear">${ICONS.refresh} New conversation</button>`,
  })}

  <div class="grid grid-3 stagger" style="margin-bottom:16px">
    <div class="card tight">
      <div class="row" style="gap:8px;margin-bottom:6px"><span class="kpi-icon" style="width:30px;height:30px">${ICONS.sparkles}</span><strong style="font-size:13px">What it is</strong></div>
      <p class="muted" style="font-size:12.5px;margin:0;line-height:1.6">A question-and-answer layer over your workspace. It does not guess: every number is computed from the attendance, leave, schedule and payroll records you can already open.</p>
    </div>
    <div class="card tight">
      <div class="row" style="gap:8px;margin-bottom:6px"><span class="kpi-icon" style="width:30px;height:30px;background:var(--teal-soft);color:var(--teal)">${ICONS.chat || ICONS.mail}</span><strong style="font-size:13px">What you can ask</strong></div>
      <p class="muted" style="font-size:12.5px;margin:0;line-height:1.6">Lateness, absences, overtime by department, missing clock-outs, leave coming up, headcount, monthly summaries — or “how many hours did I work this month?”.</p>
    </div>
    <div class="card tight">
      <div class="row" style="gap:8px;margin-bottom:6px"><span class="kpi-icon" style="width:30px;height:30px;background:var(--violet-soft);color:var(--violet)">${ICONS.shield}</span><strong style="font-size:13px">How it stays private</strong></div>
      <p class="muted" style="font-size:12.5px;margin:0;line-height:1.6">The built-in engine runs on this device — nothing leaves it. Answers are limited to your role's scope. If you connect an LLM in Settings, only aggregate figures inside that scope are sent.</p>
    </div>
  </div>

  <div class="suggest-grid">
    ${SUGGESTIONS.map((q) => `<button class="chip accent" style="height:30px;cursor:pointer" data-action="assistant.ask" data-q="${esc(q)}">${esc(q)}</button>`).join('')}
  </div>

  <div class="chat">
    <div class="chat-scroll" id="chatScroll">
      ${s.messages.map((m) => m.role === 'user'
        ? `<div class="msg me"><div class="bubble">${esc(m.text)}</div></div>`
        : `<div class="msg"><span class="bot-avatar">${ICONS.sparkles}</span><div class="bubble">${m.html}</div></div>`).join('')}
    </div>
    <form class="chat-input" data-form="assistant.ask" id="chatForm">
      <textarea name="question" id="chatInput" rows="1" placeholder="Ask about attendance, overtime, leave…" aria-label="Message"></textarea>
      <button class="btn btn-primary" type="submit" aria-label="Send">${ICONS.arrowRight}</button>
    </form>
  </div>
  <p class="faint" style="font-size:11.5px;margin-top:10px">
    ${aiMode(user)}
  </p>`;
}

function aiMode(user) {
  const ai = getSettings().ai || {};
  if (ai.endpoint && ai.model) {
    return `Connected to ${esc(ai.model)} · only aggregate records inside your permission scope are sent.`;
  }
  return 'Running the built-in on-device analysis engine — no workspace data leaves this device. An LLM endpoint can be connected in Settings.';
}

function botPush(html) {
  state.assistant.messages.push({ role: 'bot', html });
}

export function assistantMount() {
  const scroll = document.getElementById('chatScroll');
  if (scroll) scroll.scrollTop = scroll.scrollHeight;
}

function scopeFor(user) {
  const users = visibleUsers(user);
  return { users, ids: users.map((u) => u.id) };
}

function fmtPct(n, d) { return `${Math.round((n / Math.max(1, d)) * 100)}%`; }

function localAnswer(question, user) {
  const q = question.toLowerCase();
  const { users, ids } = scopeFor(user);
  const today = todayISO();
  const weekFrom = startOfWeek(today);
  const monthFrom = startOfMonth(today);

  const nameMatch = users.find((u) => q.includes(u.name.split(' ')[0].toLowerCase()) && u.id !== user.id)
    || (q.includes('my') || q.includes('me') ? user : null);

  const lateIn = (from, to) => recordsInRange(ids, from, to)
    .map((r) => ({ r, u: userById(r.userId), st: recordStats(r, userById(r.userId), r.date) }))
    .filter((x) => x.st.late > 0 && x.u)
    .sort((a, b) => b.st.late - a.st.late);

  /* late */
  if (/(late|tardy|punctual)/.test(q)) {
    const todayOnly = /today/.test(q);
    const from = todayOnly ? today : weekFrom;
    const to = todayOnly ? today : today;
    let list = lateIn(from, to);
    if (nameMatch) list = list.filter((x) => x.u.id === nameMatch.id);
    if (!list.length) return `<p>No late arrivals were recorded ${todayOnly ? 'today' : 'this week'}. Everyone clocked in within the grace period.</p>`;
    const minutes = list.reduce((n, x) => n + x.st.late, 0);
    return `<p><strong>${list.length}</strong> late arrival${list.length === 1 ? '' : 's'} ${todayOnly ? 'today' : 'this week'} — ${minutes} minutes total.</p>
      <ul>${list.slice(0, 6).map((x) => `<li><strong>${esc(x.u.name)}</strong> · ${esc(fmtDay(x.r.date))} · ${x.st.late}m late (in at ${esc(fmtTime12(x.r.in))})</li>`).join('')}</ul>
      ${list.length > 6 ? `<p class="muted" style="font-size:12px">Showing the 6 largest of ${list.length}.</p>` : ''}
      <a class="chip accent" href="#/attendance?status=late" style="margin-top:8px">Open attendance →</a>`;
  }

  /* absent */
  if (/(absent|absence|missing|no show)/.test(q) && !/clock out/.test(q)) {
    const snap = todaySnapshot(ids);
    const absentUsers = users.filter((u) => {
      const rec = recordsInRange([u.id], today, today)[0];
      return !rec || recordStats(rec, u, today).status === 'absent';
    });
    return `<p><strong>${snap.absent}</strong> recorded absences today. ${snap.leave} people are on approved leave and ${snap.unaccounted} have not clocked in yet.</p>
      ${absentUsers.length ? `<ul>${absentUsers.slice(0, 6).map((u) => `<li>${esc(u.name)} · ${esc(u.department)}</li>`).join('')}</ul>` : ''}
      <a class="chip accent" href="#/attendance?status=absent" style="margin-top:8px">Open attendance →</a>`;
  }

  /* overtime */
  if (/overtime|over time|extra hours/.test(q)) {
    const depts = departmentBreakdown(ids, monthFrom, today).sort((a, b) => b.overtime - a.overtime);
    if (!depts.length) return '<p>No overtime has been recorded this month.</p>';
    const top = depts[0];
    return `<p><strong>${esc(top.department)}</strong> has the highest overtime this month: <strong>${(top.overtime / 60).toFixed(1)}h</strong> across ${top.employees} people.</p>
      <ul>${depts.slice(0, 5).map((d) => `<li>${esc(d.department)} — ${(d.overtime / 60).toFixed(1)}h (${fmtPct(d.overtime, d.worked)} of hours)</li>`).join('')}</ul>
      <a class="chip accent" href="#/reports" style="margin-top:8px">Open reports →</a>`;
  }

  /* personal hours */
  if (nameMatch && /(hours|worked|timesheet|attendance)/.test(q)) {
    const sum = attendanceSummary([nameMatch], monthFrom, today);
    return `<p><strong>${esc(nameMatch.name)}</strong> this month:</p>
      <ul>
        <li>${(sum.worked / 60).toFixed(1)} hours across ${sum.days} days</li>
        <li>Overtime: ${(sum.overtime / 60).toFixed(1)} hours</li>
        <li>Late arrivals: ${sum.lateCount} (${sum.late} minutes)</li>
        <li>Absences: ${sum.absent} · leave days: ${sum.leave}</li>
      </ul>`;
  }

  /* incomplete records */
  if (/(clock(ed)? out|incomplete|missing punch|forgot)/.test(q)) {
    const from = addDays(today, -14);
    const list = recordsInRange(ids, from, today)
      .filter((r) => r.in && !r.out && r.date !== today);
    if (!list.length) return '<p>No incomplete records in the last two weeks — every shift has both a clock-in and a clock-out.</p>';
    return `<p><strong>${list.length}</strong> record${list.length === 1 ? '' : 's'} in the last two weeks are missing a clock-out:</p>
      <ul>${list.slice(0, 8).map((r) => `<li>${esc(userById(r.userId)?.name || '—')} · ${esc(fmtDay(r.date))} · in at ${esc(fmtTime12(r.in))}</li>`).join('')}</ul>
      <p class="muted" style="font-size:12px">These hours are counted as live until corrected.</p>`;
  }

  /* coverage / short-staffed */
  if (/(short.?staffed|understaffed|coverage|not enough)/.test(q)) {
    const byDept = new Map();
    users.forEach((u) => {
      if (!byDept.has(u.department)) byDept.set(u.department, { scheduled: 0, present: 0 });
      const row = byDept.get(u.department);
      if (shiftsFor(u.id, today, today).length) row.scheduled += 1;
      const rec = recordsInRange([u.id], today, today)[0];
      if (rec && rec.in) row.present += 1;
    });
    const rows = [...byDept.entries()].filter(([, v]) => v.scheduled > 0).sort((a, b) => (a[1].present / Math.max(1, a[1].scheduled)) - (b[1].present / Math.max(1, b[1].scheduled)));
    if (!rows.length) return `<p>No shifts are scheduled today, so there is no coverage gap to report.</p>`;
    return `<p>Coverage today, by department:</p>
      <ul>${rows.map(([d, v]) => `<li><strong>${esc(d)}</strong> — ${v.present} of ${v.scheduled} scheduled people are clocked in${v.present < v.scheduled ? ` <span class="chip amber" style="margin-left:4px">${v.scheduled - v.present} gap</span>` : ''}</li>`).join('')}</ul>
      <a class="chip accent" href="#/schedule" style="margin-top:8px">Open schedule →</a>`;
  }

  /* leave */
  if (/leave|vacation|time off|holiday/.test(q)) {
    const list = leaveAll().filter((l) => ids.includes(l.userId));
    const pending = list.filter((l) => l.status === 'pending');
    const upcoming = list.filter((l) => l.status === 'approved' && l.endDate >= today)
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
    return `<p><strong>${pending.length}</strong> leave request${pending.length === 1 ? '' : 's'} awaiting review and ${upcoming.length} approved absence${upcoming.length === 1 ? '' : 's'} coming up.</p>
      ${upcoming.length ? `<ul>${upcoming.slice(0, 5).map((l) => `<li>${esc(userById(l.userId)?.name)} · ${esc(LEAVE_TYPES.find((t) => t.value === l.type)?.label || l.type)} · ${esc(fmtDay(l.startDate))} → ${esc(fmtDay(l.endDate))}</li>`).join('')}</ul>` : ''}
      <a class="chip accent" href="#/leave" style="margin-top:8px">Review leave →</a>`;
  }

  /* schedule / who is working */
  if (/(working|on shift|schedule|roster|today)/.test(q) && /(who|working|shift|schedule)/.test(q)) {
    const snap = todaySnapshot(ids);
    return `<p>Right now <strong>${snap.present}</strong> of ${snap.total} people have clocked in today${snap.working ? `, ${snap.working} are still on the clock` : ''}.</p>
      <ul><li>${snap.late} late</li><li>${snap.leave} on leave</li><li>${snap.absent} absent</li><li>${snap.unaccounted} not yet clocked in</li></ul>
      <a class="chip accent" href="#/schedule" style="margin-top:8px">Open schedule →</a>`;
  }

  /* summary */
  if (/(summary|summarise|summarize|overview|report|this month)/.test(q)) {
    const sum = attendanceSummary(users, monthFrom, today);
    const depts = departmentBreakdown(ids, monthFrom, today);
    const mostLate = users.map((u) => ({ u, s: attendanceSummary([u], monthFrom, today) })).sort((a, b) => b.s.lateCount - a.s.lateCount)[0];
    return `<p><strong>${esc(fmtMonth(monthFrom.slice(0, 7)))} attendance summary</strong> · ${users.length} people</p>
      <ul>
        <li>${(sum.worked / 60).toFixed(1)} hours logged across ${sum.days} recorded days</li>
        <li>${(sum.overtime / 60).toFixed(1)} hours overtime (${fmtPct(sum.overtime, sum.worked)})</li>
        <li>${sum.lateCount} late arrivals, ${sum.late} minutes total</li>
        <li>${sum.absent} absences · ${sum.leave} leave days</li>
        <li>Busiest department: <strong>${esc(depts[0]?.department || '—')}</strong> at ${((depts[0]?.worked || 0) / 60).toFixed(0)}h</li>
      </ul>
      ${mostLate && mostLate.s.lateCount ? `<p class="muted" style="font-size:12.5px">Most late days: <strong>${esc(mostLate.u.name)}</strong> (${mostLate.s.lateCount}).</p>` : ''}
      <p class="muted" style="font-size:12px">Attendance rate: ${fmtPct(sum.present, sum.present + sum.absent)}</p>`;
  }

  /* headcount */
  if (/(headcount|how many (people|employees|staff)|departments?)/.test(q)) {
    const byDept = new Map();
    users.forEach((u) => byDept.set(u.department, (byDept.get(u.department) || 0) + 1));
    return `<p>There are <strong>${users.length}</strong> people in your scope across ${byDept.size} departments.</p>
      <ul>${[...byDept.entries()].sort((a, b) => b[1] - a[1]).map(([d, n]) => `<li>${esc(d)} — ${n}</li>`).join('')}</ul>`;
  }

  return `<p>I can answer questions about attendance, lateness, overtime, leave, schedules and headcount. Try:</p>
    <ul>${SUGGESTIONS.slice(0, 4).map((x) => `<li>“${esc(x)}”</li>`).join('')}</ul>`;
}

async function remoteAnswer(question, user) {
  const ai = getSettings().ai || {};
  const { users, ids } = scopeFor(user);
  const from = startOfMonth(todayISO());
  const sum = attendanceSummary(users, from, todayISO());
  const depts = departmentBreakdown(ids, from, todayISO());
  const context = {
    scope: can('attendance.viewAll', user) ? 'organisation' : can('attendance.viewTeam', user) ? `department ${user.department}` : 'self',
    period: `${from} to ${todayISO()}`,
    headcount: users.length,
    totals: { hours: +(sum.worked / 60).toFixed(1), overtimeHours: +(sum.overtime / 60).toFixed(1), lateCount: sum.lateCount, absent: sum.absent, leave: sum.leave },
    departments: depts.map((d) => ({ department: d.department, hours: +(d.worked / 60).toFixed(1), overtime: +(d.overtime / 60).toFixed(1), late: d.late })),
  };
  const res = await fetch(ai.endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(ai.key ? { Authorization: `Bearer ${ai.key}` } : {}) },
    body: JSON.stringify({
      model: ai.model,
      messages: [
        { role: 'system', content: 'You are the Timecard workforce assistant. Answer only from the supplied aggregate data. Never invent numbers. Be concise and use short bullets. Do not reveal data outside the scope.' },
        { role: 'user', content: `Data: ${JSON.stringify(context)}\n\nQuestion: ${question}` },
      ],
      temperature: 0.2,
    }),
  });
  if (!res.ok) throw new Error(`Assistant request failed (${res.status})`);
  const json = await res.json();
  const text = json.choices?.[0]?.message?.content;
  if (!text) throw new Error('Empty assistant response');
  return `<p>${esc(text).replace(/\n/g, '<br/>')}</p>`;
}

onAction('assistant.clear', () => { state.assistant.messages = []; refreshApp(); });
onAction('assistant.ask', (ds) => {
  if (ds.q) state.assistant.messages.push({ role: 'user', text: ds.q });
  refreshApp();
  setTimeout(async () => {
    const msg = state.assistant.messages[state.assistant.messages.length - 1];
    if (!msg || msg.role !== 'user') return;
    const user = currentUser();
    const ai = getSettings().ai || {};
    if (ai.enabled && ai.endpoint && ai.model) {
      try {
        const html = await remoteAnswer(msg.text, user);
        botPush(html);
        refreshApp();
        return;
      } catch (e) {
        botPush(`<p class="muted">The connected assistant is unavailable (${esc(e.message)}). Here is the built-in analysis:</p>${localAnswer(msg.text, user)}`);
        refreshApp();
        return;
      }
    }
    botPush(localAnswer(msg.text, user));
    refreshApp();
  }, 420);
});

onAction('form:assistant.ask', (data) => {
  const question = String(data.question || '').trim();
  if (!question) return;
  state.assistant.messages.push({ role: 'user', text: question });
  refreshApp();
  setTimeout(async () => {
    const user = currentUser();
    const ai = getSettings().ai || {};
    if (ai.enabled && ai.endpoint && ai.model) {
      try { botPush(await remoteAnswer(question, user)); refreshApp(); return; }
      catch (e) { botPush(`<p class="muted">The connected assistant is unavailable (${esc(e.message)}). Here is the built-in analysis:</p>${localAnswer(question, user)}`); refreshApp(); return; }
    }
    botPush(localAnswer(question, user));
    refreshApp();
  }, 420);
});

/* ------------------------------ Notifications ----------------------------- */
const NOTE_ICON = { leave: 'leave', attendance: 'timer', schedule: 'calendar', announcement: 'bell', system: 'info' };

export function notifications({ user }) {
  const all = notificationsFor(user);
  const filter = state.notifications.filter;
  const list = filter === 'unread' ? all.filter((n) => !n.read) : all;
  const canPost = can('notifications.manage', user) || can('settings.manage', user);
  const unread = unreadCount(user);

  return `
  ${pageHead({
    eyebrow: 'Inbox',
    title: 'Notifications',
    sub: `${unread} unread · ${all.length} total`,
    actionsHtml: `<button class="btn btn-sm" data-action="notif.readall">${ICONS.check} Mark all read</button>
      ${canPost ? `<button class="btn btn-sm btn-primary" data-action="notif.compose">${ICONS.plus} New announcement</button>` : ''}`,
  })}

  <div class="split">
    <div>
      <div class="seg-tabs">
        <button class="${filter === 'all' ? 'is-active' : ''}" data-action="notif.filter" data-filter="all">All</button>
        <button class="${filter === 'unread' ? 'is-active' : ''}" data-action="notif.filter" data-filter="unread">Unread ${unread ? `<span class="chip accent" style="margin-left:6px">${unread}</span>` : ''}</button>
      </div>
      ${list.length ? `<div class="stack-2">${list.map((n) => `
        <div class="card tight ${n.read ? '' : 'hoverable'}" style="${n.read ? '' : 'border-left:3px solid var(--accent)'}">
          <div class="row" style="gap:10px;align-items:flex-start">
            <span class="kpi-icon" style="width:34px;height:34px">${ICONS[NOTE_ICON[n.type] || 'bell']}</span>
            <div style="flex:1;min-width:0">
              <div class="row" style="gap:8px;flex-wrap:wrap">
                <strong style="font-size:13.5px">${esc(n.title)}</strong>
                ${n.read ? '' : '<span class="chip accent">New</span>'}
                <span class="chip">${esc(n.type)}</span>
              </div>
              <p class="muted" style="font-size:12.5px;margin:4px 0 0">${esc(n.body)}</p>
              <div class="row" style="gap:8px;margin-top:8px;flex-wrap:wrap">
                <span class="faint" style="font-size:11px">${esc(relTime(n.createdAt))}</span>
                ${n.link ? `<a class="chip accent" href="#${esc(n.link)}" style="text-decoration:none">Open</a>` : ''}
                ${n.read ? '' : `<button class="chip" style="cursor:pointer;border:0" data-action="notif.read" data-id="${esc(n.id)}">Mark read</button>`}
              </div>
            </div>
          </div>
        </div>`).join('')}</div>`
        : emptyState({ iconName: 'bell', title: 'Inbox zero', text: 'You have read every notification.' })}
    </div>

    <div class="stack-2">
      <div class="card">
        <div class="card-title">Company announcements</div>
        ${announcements().length ? `<div class="list">${announcements().slice(0, 5).map((a) => `
          <div class="list-item" style="align-items:flex-start">
            <div class="li-main">
              <strong>${esc(a.title)}</strong>
              <span style="display:block;margin-top:2px">${esc(a.body)}</span>
              <span class="faint" style="font-size:11px">${esc(fmtDay(a.date))} · ${esc(userById(a.authorId)?.name || 'HR')}</span>
            </div>
            ${canPost ? `<button class="btn btn-sm btn-ghost btn-icon" data-action="notif.delete" data-id="${esc(a.id)}" aria-label="Delete announcement">${ICONS.trash}</button>` : ''}
          </div>`).join('')}</div>` : emptyState({ iconName: 'bell', title: 'No announcements' })}
      </div>
      <div class="card">
        <div class="card-title">Preferences</div>
        <div class="stack-2">
          <div class="row-between"><span style="font-size:12.5px">Clock-in reminders</span><span class="chip ${getSettings().notifications.reminders ? 'teal' : ''}">${getSettings().notifications.reminders ? 'On' : 'Off'}</span></div>
          <div class="row-between"><span style="font-size:12.5px">Daily digest</span><span class="chip ${getSettings().notifications.dailyDigest ? 'teal' : ''}">${getSettings().notifications.dailyDigest ? 'On' : 'Off'}</span></div>
          <div class="row-between"><span style="font-size:12.5px">Anomaly alerts</span><span class="chip ${getSettings().notifications.anomalyAlerts ? 'teal' : ''}">${getSettings().notifications.anomalyAlerts ? 'On' : 'Off'}</span></div>
        </div>
        <a class="btn btn-sm btn-block mt-3" href="#/profile">Manage my preferences</a>
      </div>
    </div>
  </div>`;
}

/* --------------------------------- Settings ------------------------------- */
export function settings() {
  const user = currentUser();
  const s = getSettings();
  const tab = state.settings.tab;
  const tabs = [
    ['company', 'Company'],
    ['rules', 'Attendance rules'],
    ['verification', 'Verification'],
    ['ai', 'AI assistant'],
    ['data', 'Data & storage'],
  ];

  return `
  ${pageHead({
    eyebrow: 'Administration',
    title: 'Workspace settings',
    sub: `${esc(s.company)} · ${isDemoWorkspace() ? 'demo workspace with sample data' : 'live workspace'}`,
    actionsHtml: `<a class="btn btn-sm" href="#/users">${ICONS.shield} Users & roles</a>`,
  })}

  <div class="seg-tabs">
    ${tabs.map(([v, l]) => `<button class="${tab === v ? 'is-active' : ''}" data-action="set.tab" data-tab="${v}">${l}</button>`).join('')}
  </div>

  ${tab === 'company' ? `<div class="grid grid-2">
    <div class="card">
      <div class="card-title">Organisation</div>
      <form data-form="settings.save" id="settingsCompany">
        <div class="field"><label for="setCompany">Company name</label><input class="input" id="setCompany" name="company" value="${esc(s.company)}" required /></div>
        <div class="form-grid">
          <div class="field"><label for="setWorkStart">Default start</label><input class="input" type="time" id="setWorkStart" name="workStart" value="${esc(s.workStart)}" /></div>
          <div class="field"><label for="setWorkEnd">Default end</label><input class="input" type="time" id="setWorkEnd" name="workEnd" value="${esc(s.workEnd)}" /></div>
        </div>
        <div class="callout">${ICONS.info}<span>Department shifts override these defaults. Individual shifts override both.</span></div>
        <button class="btn btn-primary mt-3" type="submit">${ICONS.check} Save company</button>
      </form>
    </div>
    <div class="card">
      <div class="card-title">Appearance</div>
      <div class="row-between" style="margin-bottom:12px">
        <div><strong style="font-size:13px;display:block">Theme</strong><span class="muted" style="font-size:12px">Light and dark are both tuned for contrast.</span></div>
        <button class="btn btn-sm" data-action="ui.theme">${ICONS.moon} Toggle theme</button>
      </div>
      <div class="divider"></div>
      <div class="card-title" style="font-size:13px">Workspace summary</div>
      <div class="grid grid-2" style="gap:10px">
        <div><span class="muted" style="font-size:11.5px">Employees</span><strong style="display:block;font-size:18px">${allUsers().length}</strong></div>
        <div><span class="muted" style="font-size:11.5px">Departments</span><strong style="display:block;font-size:18px">${s.departments?.length || 0}</strong></div>
        <div><span class="muted" style="font-size:11.5px">Local data size</span><strong style="display:block;font-size:18px">${(exportDatabase().length / 1024).toFixed(0)} KB</strong></div>
      </div>
    </div>
  </div>` : ''}

  ${tab === 'rules' ? `<div class="card" style="max-width:640px">
    <div class="card-title">Attendance rules</div>
    <form data-form="settings.save">
      <div class="form-grid">
        <div class="field"><label for="setStandard">Standard daily hours</label><input class="input" type="number" min="1" max="24" step="0.5" id="setStandard" name="standardHours" value="${esc(s.standardHours)}" /></div>
        <div class="field"><label for="setGrace">Late grace (minutes)</label><input class="input" type="number" min="0" max="120" id="setGrace" name="graceMinutes" value="${esc(s.graceMinutes)}" /></div>
        <div class="field"><label for="setBreak">Unpaid break (minutes)</label><input class="input" type="number" min="0" max="180" id="setBreak" name="breakMinutes" value="${esc(s.breakMinutes)}" /></div>
      </div>
      <label class="check" style="margin-bottom:10px"><input type="checkbox" name="overtimeEnabled" ${s.overtimeEnabled ? 'checked' : ''} />
        <span><strong>Track overtime</strong><span>Hours beyond the standard day count as overtime.</span></span></label>
      <button class="btn btn-primary" type="submit">${ICONS.check} Save rules</button>
    </form>
  </div>` : ''}

  ${tab === 'verification' ? `<div class="grid grid-2">
    <div class="card">
      <div class="card-title">GPS geofence</div>
      <form data-form="settings.gps">
        <label class="check" style="margin-bottom:10px"><input type="checkbox" name="enabled" ${s.gps.enabled ? 'checked' : ''} />
          <span><strong>Enable GPS verification</strong><span>Employees can verify their location when clocking in.</span></span></label>
        <label class="check" style="margin-bottom:12px"><input type="checkbox" name="required" ${s.gps.required ? 'checked' : ''} />
          <span><strong>Require verification</strong><span>Block clock-ins outside the geofence.</span></span></label>
        <div class="field"><label for="gpsLabel">Site label</label><input class="input" id="gpsLabel" name="label" value="${esc(s.gps.label)}" /></div>
        <div class="form-grid">
          <div class="field"><label for="gpsLat">Latitude</label><input class="input" id="gpsLat" name="lat" value="${esc(s.gps.lat)}" /></div>
          <div class="field"><label for="gpsLng">Longitude</label><input class="input" id="gpsLng" name="lng" value="${esc(s.gps.lng)}" /></div>
          <div class="field"><label for="gpsRadius">Radius (metres)</label><input class="input" type="number" id="gpsRadius" name="radiusMeters" value="${esc(s.gps.radiusMeters)}" /></div>
        </div>
        <button class="btn btn-primary" type="submit">${ICONS.check} Save GPS settings</button>
      </form>
    </div>
    <div class="card">
      <div class="card-title">QR site code</div>
      <form data-form="settings.qr">
        <label class="check" style="margin-bottom:12px"><input type="checkbox" name="enabled" ${s.qr.enabled ? 'checked' : ''} />
          <span><strong>Enable QR verification</strong><span>Employees enter or scan the code posted on site.</span></span></label>
        <div class="field"><label for="qrToken">Active site code</label>
          <div class="row" style="gap:8px">
            <input class="input mono" id="qrToken" name="token" value="${esc(s.qr.token)}" />
            <button class="btn" type="button" data-action="set.rotateQr">${ICONS.refresh} Rotate</button>
          </div>
          <span class="hint">Rotate the code regularly to prevent sharing.</span>
        </div>
        <button class="btn btn-primary" type="submit">${ICONS.check} Save QR settings</button>
      </form>
    </div>
  </div>` : ''}

  ${tab === 'ai' ? `<div class="card" style="max-width:640px">
    <div class="card-title">AI workforce assistant</div>
    <p class="muted" style="font-size:13px">The built-in analysis engine answers questions from workspace data without sending anything off device. Optionally connect an OpenAI-compatible endpoint for free-form answers.</p>
    <form data-form="settings.ai">
      <label class="check" style="margin-bottom:12px"><input type="checkbox" name="enabled" ${s.ai?.enabled ? 'checked' : ''} />
        <span><strong>Assistant enabled</strong><span>Show the assistant to permitted users.</span></span></label>
      <div class="field"><label for="aiEndpoint">Endpoint URL (optional)</label><input class="input" id="aiEndpoint" name="endpoint" value="${esc(s.ai?.endpoint || '')}" placeholder="https://api.openai.com/v1/chat/completions" /></div>
      <div class="form-grid">
        <div class="field"><label for="aiModel">Model</label><input class="input" id="aiModel" name="model" value="${esc(s.ai?.model || '')}" placeholder="gpt-4o-mini" /></div>
        <div class="field"><label for="aiKey">API key</label><input class="input" id="aiKey" name="key" type="password" value="${esc(s.ai?.key || '')}" placeholder="sk-…" autocomplete="off" /></div>
      </div>
      <div class="callout amber">${ICONS.alert}<span>Keys are stored in this browser only. For production, proxy requests through a server so the key never reaches the client.</span></div>
      <button class="btn btn-primary mt-3" type="submit">${ICONS.check} Save assistant settings</button>
    </form>
  </div>` : ''}

  ${tab === 'data' ? `<div class="db-panel">
    ${(() => {
      const info = databaseInfo();
      const issues = databaseIssues();
      const errors = issues.filter((i) => i.level === 'error');
      const warns = issues.filter((i) => i.level === 'warn');
      const status = errors.length
        ? { cls: 'red', label: `${errors.length} issue${errors.length === 1 ? '' : 's'}` }
        : warns.length
          ? { cls: 'amber', label: `${warns.length} warning${warns.length === 1 ? '' : 's'}` }
          : { cls: 'teal', label: 'Healthy' };
      return `
      <div class="db-head">
        <div>
          <div class="salary-eyebrow">Database</div>
          <h2>${esc(info.company || 'Workspace')} · schema v${esc(info.schema)}</h2>
          <p class="muted">${info.rows} rows across ${info.tables.filter((t) => t.count > 0).length} tables · updated ${info.updatedAt ? esc(relTime(info.updatedAt)) : 'just now'}${info.demo ? ' · demo workspace' : ''}</p>
        </div>
        <span class="chip ${status.cls}">${status.label}</span>
      </div>
      <div class="db-tables">
        ${info.tables.map((t) => `<div class="db-table" title="${esc(t.describe)}">
          <span class="db-table-name">${esc(t.label)}</span>
          <strong class="db-table-count">${t.count}</strong>
        </div>`).join('')}
      </div>
      ${issues.length
        ? `<ul class="db-issues">${issues.map((i) => `<li class="${i.level}">${esc(i.table)} — ${esc(i.message)}</li>`).join('')}</ul>`
        : `<p class="db-ok">${ICONS.check} Every table passes its checks: ids, required fields, references and departments.</p>`}
      <div class="db-foot">
        <button class="btn btn-sm" data-action="data.repair">${ICONS.settings} Repair database</button>
        <span class="faint" style="font-size:11.5px">Repair fills missing ids, defaults and departments. Orphaned rows are reported, never deleted.</span>
      </div>`;
    })()}
  </div>

  <div class="split">
    <div class="card">
      <div class="card-title">Backup &amp; data</div>
      <p class="muted" style="font-size:12.5px">${cloudProvider() === 'none'
        ? 'This copy keeps everything in this browser. Export a JSON backup, or import one to restore.'
        : 'Changes sync to the shared workspace and are kept on this device, so the app works offline and sends them when it reconnects. Export a JSON backup at any time.'}</p>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <button class="btn" data-action="data.export">${ICONS.download} Export backup</button>
        <label class="btn" style="cursor:pointer">${ICONS.upload} Import backup
          <input type="file" accept="application/json" data-change="data.import" style="display:none" /></label>
      </div>
      <div class="divider"></div>
      <div class="card-title" style="font-size:13px">Convex cloud database <span class="hint">optional</span></div>
      <p class="muted" style="font-size:12px;margin-bottom:8px">Paste your Convex deployment URL (e.g. https://your-project.convex.cloud) to sync the workspace to the cloud. Leave blank to use the local IndexedDB.</p>
      <div class="row" style="gap:8px">
        <input class="input mono" id="convexUrl" value="${esc(getConvexUrlValue())}" placeholder="https://your-project.convex.cloud" style="flex:1" />
        <button class="btn btn-primary btn-sm" data-action="data.convexSave">${ICONS.check} Save</button>
      </div>
      <span class="hint" style="margin-top:6px;display:block">${cloudProvider() === 'convex'
        ? 'Connected to your Convex deployment — every device you connect reads and writes the same workspace.'
        : cloudProvider() === 'builtin'
          ? 'Workspace sync is on — everyone who opens this site shares the same people, shifts and requests.'
          : 'Local only — this browser stores its own workspace. Open the hosted site to share data, or paste a Convex deployment URL above.'}</span>
      ${(() => {
        const s = syncStatus();
        const backup = localBackupInfo();
        if (!s.configured) return '';
        return `<div class="callout" style="margin-top:10px">${s.online ? ICONS.check : ICONS.wifiOff}<span>
            <strong>${s.online ? (s.pending ? 'Changes waiting to sync' : 'Up to date') : 'Offline — changes are saved on this device'}</strong>
            ${s.lastAt ? ` · last sync ${esc(relTime(s.lastAt))}` : ' · not synced yet'}
          </span></div>
          <div class="row" style="gap:8px;margin-top:8px;flex-wrap:wrap">
            <button class="btn btn-sm" data-action="data.syncNow">${ICONS.refresh} Sync now</button>
            ${backup ? `<button class="btn btn-sm btn-ghost" data-action="data.restoreBackup">Restore my copy from ${esc(relTime(backup.at))}</button>` : ''}
          </div>`;
      })()}
      <div class="divider"></div>
      <div class="card-title" style="font-size:13px">EmailJS (verification emails) <span class="hint">optional</span></div>
      <p class="muted" style="font-size:12px;margin-bottom:8px">Send real 6-digit verification codes for sign-up and password reset. Keys saved here apply to this browser; put them in <code>js/config.js</code> instead to ship them for every visitor.</p>
      <div class="field"><label for="ejService">Service ID</label><input class="input mono" id="ejService" value="${esc(emailJSConfig().serviceId)}" placeholder="service_xxxxxxx" /></div>
      <div class="field"><label for="ejTemplate">Template ID</label><input class="input mono" id="ejTemplate" value="${esc(emailJSConfig().templateId)}" placeholder="template_xxxxxxx" /></div>
      <div class="field"><label for="ejKey">Public key</label><input class="input mono" id="ejKey" value="${esc(emailJSConfig().publicKey)}" placeholder="xxxxxxxxxxxxxxxx" /></div>
      <span class="hint" style="display:block;margin-bottom:8px">Template variables to use in your EmailJS template: <code>{{to_email}}</code>, <code>{{passcode}}</code>, <code>{{verification_code}}</code>, <code>{{message}}</code>, <code>{{purpose}}</code>, <code>{{app_name}}</code>, <code>{{expires_in}}</code>.</span>
      <div class="callout ${emailJSConfigured() ? '' : 'amber'}" style="margin-bottom:10px">${emailJSConfigured() ? ICONS.check : ICONS.alert}<span>${emailJSConfigured() ? 'EmailJS is configured — codes are emailed and never shown on screen.' : 'EmailJS is not configured yet, so verification codes are shown on screen (dev mode).'}</span></div>
      <button class="btn btn-primary btn-sm" data-action="data.emailjsSave">${ICONS.check} Save EmailJS</button>
      <div class="row" style="gap:8px;margin-top:10px">
        <input class="input" id="ejTestTo" type="email" placeholder="you@company.com" style="flex:1" />
        <button class="btn btn-sm" data-action="data.emailjsTest" ${emailJSConfigured() ? '' : 'disabled'}>${ICONS.mail} Send test email</button>
      </div>
    </div>
    <div class="card">
      <div class="card-title">Demo data</div>
      <p class="muted" style="font-size:12.5px">This app starts with a demo workspace (19 sample employees and their records) so every screen has something to show. Remove it when you want to use Timecard for real.</p>
      ${isDemoWorkspace()
        ? `<div class="callout amber">${ICONS.alert}<span>Demo data is active. Starting clean deletes the sample employees, attendance, shifts, leave and announcements.</span></div>`
        : `<div class="callout">${ICONS.check}<span>This workspace is clean — no demo data.</span></div>`}
      <a class="btn btn-primary btn-sm" href="#/setup">${ICONS.arrowRight} Remove demo and start clean</a>
      <div class="divider"></div>
      <div class="card-title" style="font-size:13px">Restore the demo</div>
      <p class="muted" style="font-size:12.5px">Regenerates the sample workspace with fresh data. Exported backups are not affected, and your current data in this browser is replaced.</p>
      <button class="btn btn-danger" data-action="data.reset">${ICONS.trash} Reset to demo data</button>
      <div class="divider"></div>
      <div class="card-title" style="font-size:13px">Recent audit events</div>
      <div class="list">${auditLog().slice(0, 5).map((a) => `<div class="list-item" style="padding:8px 0">
        <div class="li-main"><strong style="font-size:12.5px">${esc(a.action)}</strong><span>${esc(a.detail || '')}</span></div>
        <span class="faint" style="font-size:11px">${esc(relTime(a.at))}</span>
      </div>`).join('')}</div>
      <div class="divider"></div>
      <div class="card-title" style="font-size:13px">Message inbox <span class="hint">from the public contact form</span></div>
      ${(() => {
        const msgs = (getDB()?.messages || []);
        return msgs.length ? `<div class="list">${msgs.slice(0, 4).map((m) => `<div class="list-item" style="align-items:flex-start">
          <div class="li-main"><strong>${esc(m.name)}</strong><span>${esc(m.message)}</span>
          <span class="faint" style="font-size:11px">${esc(m.email)} · ${esc(relTime(m.at))}</span></div>
        </div>`).join('')}</div>` : `<p class="muted" style="font-size:12.5px">No messages yet.</p>`;
      })()}
    </div>
  </div>` : ''}`;
}

/* --------------------------------- Actions -------------------------------- */
onAction('rep.range', (ds) => { state.reports.range = ds.range; refreshApp(); });
onAction('rep.dept', (ds, sel) => { state.reports.dept = sel.value; refreshApp(); });

onAction('payroll.period', (ds) => { state.payroll.period = ds.period; refreshApp(); });
onAction('payroll.dept', (ds, sel) => { state.payroll.dept = sel.value; refreshApp(); });
onAction('payroll.setting', () => {
  const s = state.payroll;
  const ot = document.getElementById('payOt');
  const tax = document.getElementById('payTax');
  const late = document.getElementById('payLate');
  if (ot) s.otMultiplier = Number(ot.value) || s.otMultiplier;
  if (tax) s.taxRate = Number(tax.value) || s.taxRate;
  if (late) s.lateDeduction = Number(late.value) || s.lateDeduction;
  refreshApp();
});
onAction('payroll.export', () => {
  const user = currentUser();
  const s = state.payroll;
  const t = todayISO();
  const from = s.period === '15' ? addDays(t, -14) : startOfMonth(t);
  const to = s.period === '15' ? t : endOfMonth(t);
  const users = visibleUsers(user).filter((u) => s.dept === 'all' || u.department === s.dept);
  const taxRate = Number(s.taxRate) || 0;
  const otMult = Number(s.otMultiplier) || 1.25;
  const lateMult = Number(s.lateDeduction) || 1;
  const rows = users.map((u) => {
    const recs = recordsInRange([u.id], from, to);
    let worked = 0, ot = 0, late = 0, days = 0;
    for (const rec of recs) {
      const st = recordStats(rec, u, rec.date);
      if (rec.type === 'leave' || st.status === 'absent') continue;
      days += 1; worked += st.worked; ot += st.overtime; late += st.late;
    }
    const rate = Number(u.hourlyRate) || 0;
    const gross = (worked / 60) * rate + (ot / 60) * rate * otMult;
    const lateDed = (late / 60) * rate * lateMult;
    const tax = gross * (taxRate / 100);
    const net = gross - lateDed - tax;
    const basis = salaryBasis(rate, t);
    return [u.name, u.employeeId, u.department, days, (worked / 60).toFixed(2), (ot / 60).toFixed(2), rate.toFixed(2), basis.semiBase.toFixed(2), basis.monthBase.toFixed(2), gross.toFixed(2), lateDed.toFixed(2), tax.toFixed(2), net.toFixed(2)];
  });
  downloadFile(`timecard-payroll-${from}-to-${to}.csv`,
    toCSV(['Employee', 'ID', 'Department', 'Days', 'Worked hours', 'OT hours', 'Rate', 'Base salary (15 days)', 'Base salary (monthly)', 'Gross', 'Late deduction', 'Tax', 'Net pay'], rows),
    'text/csv;charset=utf-8');
  toast('Payroll exported as CSV (opens in Excel).', 'success');
});
onAction('rep.export', () => {
  const user = currentUser();
  const s = state.reports;
  const { from, to } = rangeFor(s.range);
  const users = visibleUsers(user).filter((u) => s.dept === 'all' || u.department === s.dept);
  const rows = users.map((u) => {
    const sum = attendanceSummary([u], from, to);
    return [u.name, u.employeeId, u.department, u.title, sum.days, (sum.worked / 60).toFixed(2), (sum.overtime / 60).toFixed(2), sum.lateCount, sum.absent, sum.leave];
  });
  downloadFile(`timecard-report-${from}-to-${to}.csv`,
    toCSV(['Employee', 'ID', 'Department', 'Position', 'Days', 'Hours', 'Overtime hours', 'Late count', 'Absent', 'Leave days'], rows),
    'text/csv;charset=utf-8');
  toast('Report exported as CSV (opens in Excel).', 'success');
});

onAction('rep.print', () => {
  const user = currentUser();
  const s = state.reports;
  const { from, to, label } = rangeFor(s.range);
  const users = visibleUsers(user).filter((u) => s.dept === 'all' || u.department === s.dept);
  const rows = users.map((u) => {
    const sum = attendanceSummary([u], from, to);
    return `<tr><td>${esc(u.name)}</td><td>${esc(u.department)}</td><td class="n">${sum.days}</td>
      <td class="n">${(sum.worked / 60).toFixed(2)}</td><td class="n">${(sum.overtime / 60).toFixed(2)}</td>
      <td class="n">${sum.lateCount}</td><td class="n">${sum.absent}</td></tr>`;
  }).join('');
  const total = users.reduce((acc, u) => {
    const sum = attendanceSummary([u], from, to);
    acc.h += sum.worked; acc.ot += sum.overtime; acc.late += sum.lateCount; acc.abs += sum.absent; return acc;
  }, { h: 0, ot: 0, late: 0, abs: 0 });

  const doc = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Timecard report ${from} – ${to}</title>
    <style>
      body{font-family:Inter,system-ui,sans-serif;color:#0b1b33;padding:36px;max-width:900px;margin:0 auto}
      h1{font-size:22px;margin:0 0 4px} .sub{color:#5b6b85;font-size:12px;margin-bottom:20px}
      .kpis{display:flex;gap:12px;margin:18px 0} .kpi{flex:1;border:1px solid #e3e9f3;border-radius:10px;padding:10px}
      .kpi span{display:block;font-size:10px;text-transform:uppercase;letter-spacing:.08em;color:#8494ad}
      .kpi strong{font-size:18px} table{width:100%;border-collapse:collapse;font-size:11.5px;margin-top:12px}
      th{text-align:left;background:#f3f6fc;padding:7px 8px;border-bottom:1px solid #e3e9f3;font-size:10px;text-transform:uppercase;letter-spacing:.05em;color:#5b6b85}
      td{padding:7px 8px;border-bottom:1px solid #eef2f8} .n{text-align:right} footer{margin-top:22px;font-size:10px;color:#8494ad}
      @media print{body{padding:0}}
    </style></head><body>
    <h1>${esc(getSettings().company)} — attendance report</h1>
    <div class="sub">${esc(label)} · ${esc(from)} → ${esc(to)} · generated ${esc(fmtLong(todayISO()))} · demo data</div>
    <div class="kpis">
      <div class="kpi"><span>Total hours</span><strong>${(total.h / 60).toFixed(1)}h</strong></div>
      <div class="kpi"><span>Overtime</span><strong>${(total.ot / 60).toFixed(1)}h</strong></div>
      <div class="kpi"><span>Late arrivals</span><strong>${total.late}</strong></div>
      <div class="kpi"><span>Absences</span><strong>${total.abs}</strong></div>
    </div>
    <table><thead><tr><th>Employee</th><th>Department</th><th class="n">Days</th><th class="n">Hours</th><th class="n">Overtime</th><th class="n">Late</th><th class="n">Absent</th></tr></thead>
    <tbody>${rows}</tbody></table>
    <footer>Timecard Workforce OS · report generated by ${esc(user.name)} · figures derive from recorded clock-in and clock-out events.</footer>
    </body></html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  iframe.srcdoc = doc;
  iframe.onload = () => {
    try { iframe.contentWindow.focus(); iframe.contentWindow.print(); } catch (e) { toast('Printing was blocked by the browser.', 'error'); }
    setTimeout(() => iframe.remove(), 60000);
  };
  toast('Opening the print dialog — choose “Save as PDF”.', 'info');
});

onAction('notif.filter', (ds) => { state.notifications.filter = ds.filter; refreshApp(); });
onAction('notif.read', (ds) => { markNotificationRead(ds.id); refreshApp(); });
onAction('notif.readall', () => { markAllNotificationsRead(currentUser()); toast('All notifications marked read.', 'success'); refreshApp(); });
onAction('notif.compose', () => {
  openModal({
    title: 'Post an announcement',
    subtitle: 'Everyone receives a notification',
    body: `<form data-form="notif.post" id="annForm">
      <div class="field"><label for="annTitle">Title</label><input class="input" id="annTitle" name="title" required placeholder="e.g. New shift policy" /></div>
      <div class="field"><label for="annBody">Message</label><textarea class="textarea" id="annBody" name="body" rows="4" required placeholder="What does the team need to know?"></textarea></div>
    </form>`,
    footer: `<button class="btn" data-modal-close>Cancel</button>
      <button class="btn btn-primary" type="submit" form="annForm">Publish</button>`,
  });
});
onAction('form:notif.post', (data) => {
  const me = currentUser();
  const result = postAnnouncement(me, data);
  if (!result.ok) { toast(result.error, 'error'); return; }
  closeModal();
  toast('Announcement published to everyone.', 'success');
  refreshApp();
});
onAction('notif.delete', (ds) => {
  confirmDialog({
    title: 'Delete announcement?',
    message: 'It will be removed from the company noticeboard.',
    confirmText: 'Delete',
    onConfirm: () => {
      const db = getDB();
      const target = db.announcements.find((a) => a.id === ds.id);
      if (target) {
        db.announcements = db.announcements.filter((a) => a.id !== ds.id);
        logAudit(currentUser().id, 'announcement.delete', target.title);
        save();
      }
      toast('Announcement deleted.', 'success');
      refreshApp();
    },
  });
});

onAction('set.tab', (ds) => { state.settings.tab = ds.tab; refreshApp(); });

onAction('form:settings.save', (data) => {
  const me = currentUser();
  const patch = {
    company: data.company ?? getSettings().company,
    workStart: data.workStart || getSettings().workStart,
    workEnd: data.workEnd || getSettings().workEnd,
    standardHours: data.standardHours ? Number(data.standardHours) : getSettings().standardHours,
    graceMinutes: data.graceMinutes !== undefined ? Number(data.graceMinutes) : getSettings().graceMinutes,
    breakMinutes: data.breakMinutes !== undefined ? Number(data.breakMinutes) : getSettings().breakMinutes,
    overtimeEnabled: data.overtimeEnabled ?? getSettings().overtimeEnabled,
  };
  saveSettings(me, patch);
  toast('Settings saved.', 'success');
  refreshApp();
});

onAction('form:settings.gps', (data) => {
  saveSettings(currentUser(), {
    gps: {
      enabled: !!data.enabled, required: !!data.required, label: data.label,
      lat: Number(data.lat), lng: Number(data.lng), radiusMeters: Number(data.radiusMeters) || 250,
    },
  });
  toast('GPS verification settings saved.', 'success');
  refreshApp();
});

onAction('form:settings.qr', (data) => {
  saveSettings(currentUser(), { qr: { enabled: !!data.enabled, token: data.token.trim() } });
  toast('QR verification settings saved.', 'success');
  refreshApp();
});

onAction('set.rotateQr', () => {
  const token = `TC-${Math.random().toString(36).slice(2, 6).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  saveSettings(currentUser(), { qr: { token } });
  toast(`New site code generated: ${token}`, 'success', 'QR code rotated');
  refreshApp();
});

onAction('form:settings.ai', (data) => {
  saveSettings(currentUser(), {
    ai: { enabled: !!data.enabled, endpoint: data.endpoint.trim(), model: data.model.trim(), key: data.key.trim() },
  });
  toast('Assistant settings saved.', 'success');
  refreshApp();
});

onAction('data.export', () => {
  downloadFile(`timecard-backup-${todayISO()}.json`, exportDatabase(), 'application/json');
  toast('Backup downloaded.', 'success');
});

onAction('data.import', (ds, input) => {
  const file = input.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      if (!parsed.users?.length) throw new Error('Invalid backup file');
      replaceDatabase(parsed);
      toast('Backup imported. Reloading…', 'success');
      setTimeout(() => location.reload(), 700);
    } catch (e) {
      toast('That file is not a valid Timecard backup.', 'error');
    }
  };
  reader.readAsText(file);
});

onAction('data.reset', () => {
  confirmDialog({
    title: 'Reset the demo workspace?',
    message: 'All locally stored records in this browser are replaced with fresh sample data. Export a backup first if you need it.',
    confirmText: 'Reset workspace',
    onConfirm: () => {
      resetDemoData();
      toast('Workspace reset. Reloading…', 'info');
      setTimeout(() => location.reload(), 600);
    },
  });
});

onAction('data.startEmpty', async () => {
  const val = (id) => document.getElementById(id)?.value ?? '';
  const payload = {
    company: val('setupCompany'),
    name: val('setupName'),
    email: val('setupEmail'),
    username: val('setupUser'),
    password: val('setupPass'),
    confirmPassword: val('setupPass2'),
  };
  if (isDemoWorkspace()) {
    const ok = window.confirm('Delete the demo workspace and all sample data? This cannot be undone.');
    if (!ok) return;
  }
  const result = await startEmptyWorkspace(payload);
  if (!result.ok) { toast(result.error, 'error', 'Could not start workspace'); return; }
  endSession();
  toast('Workspace is ready. Sign in with your new account.', 'success', 'Demo data removed');
  location.hash = '#/login';
});

onAction('data.convexSave', () => {
  const input = document.getElementById('convexUrl');
  const url = input ? input.value.trim() : '';
  setConvexUrl(url);
  toast(url ? 'Convex URL saved. Reloading to sync…' : 'Convex disabled. Using local storage.', url ? 'success' : 'info');
  setTimeout(() => location.reload(), 600);
});

onAction('data.syncNow', async (ds, el) => {
  el?.classList.add('loading');
  const ok = await syncNow();
  el?.classList.remove('loading');
  toast(ok ? 'Workspace synced.' : 'Could not reach the cloud database — your changes are kept on this device.', ok ? 'success' : 'error', ok ? 'Synced' : 'Sync failed');
  refreshApp();
});

onAction('data.restoreBackup', async () => {
  const ok = await confirmDialog({ title: 'Restore your local copy?', message: 'Replace the current workspace with the copy kept on this device before the cloud version replaced it. Syncing will then send it to the cloud.', confirmText: 'Restore copy' });
  if (!ok) return;
  if (restoreLocalBackup()) toast('Local copy restored.', 'success');
  else toast('No local copy to restore.', 'error');
});

onAction('data.repair', () => {
  const me = currentUser();
  const result = repairWorkspace(me);
  const count = result.fixes.reduce((sum, f) => sum + (f.count || 0), 0);
  if (!result.fixes.length) { toast('Database checked — nothing needed repairing.', 'success'); return; }
  toast(`${count} record${count === 1 ? '' : 's'} repaired in ${result.fixes.length} table${result.fixes.length === 1 ? '' : 's'}.`, 'success', 'Database repaired');
  refreshApp();
});

onAction('data.emailjsSave', () => {
  const me = currentUser();
  saveSettings(me, {
    emailjs: {
      serviceId: (document.getElementById('ejService')?.value || '').trim(),
      templateId: (document.getElementById('ejTemplate')?.value || '').trim(),
      publicKey: (document.getElementById('ejKey')?.value || '').trim(),
    },
  });
  toast('EmailJS settings saved.', 'success');
  refreshApp();
});

onAction('data.emailjsTest', async (ds, el) => {
  const to = document.getElementById('ejTestTo')?.value || '';
  el?.classList.add('loading');
  const result = await sendTestEmail(to);
  el?.classList.remove('loading');
  if (!result.ok) { toast(result.error, 'error', 'Test email failed'); return; }
  toast(`Test email sent to ${to.trim()}.`, 'success');
});

/* ------------------------------ Workspace setup --------------------------- */
export function setup({ user }) {
  const demo = isDemoWorkspace();
  const db = getDB();
  const counts = [
    ['Employees', (db?.users || []).length],
    ['Attendance records', (db?.attendance || []).length],
    ['Shifts', (db?.shifts || []).length],
    ['Leave requests', (db?.leave || []).length],
    ['Announcements', (db?.announcements || []).length],
  ];

  return `
  ${pageHead({
    eyebrow: 'Setup',
    title: 'Start your own workspace',
    sub: 'Remove the sample data and create the administrator account you will use every day.',
  })}

  <div class="grid grid-2" style="align-items:start">
    <div class="card">
      <div class="card-title">What happens when you continue</div>
      <div class="callout amber">${ICONS.alert}<span>This cannot be undone. Export a backup first from Settings → Data if you want to keep the sample data.</span></div>
      <p class="muted" style="font-size:13px">The demo workspace is deleted and replaced with an empty one containing only the account you create here. You can then add your real team in <strong>Employees</strong>.</p>
      <div class="list" style="margin-top:8px">
        ${counts.map(([label, n]) => `<div class="list-item" style="justify-content:space-between;padding:8px 0">
          <span class="muted" style="font-size:12.5px">${esc(label)}</span>
          <span class="chip">${n} removed</span>
        </div>`).join('')}
      </div>
      <p class="muted" style="font-size:12px;margin-top:12px">
        ${demo
          ? `Current workspace: <strong>demo</strong> — ${esc(db?.meta?.company || 'sample company')}.`
          : 'This workspace is already clean (no demo data). Continuing will still reset it.'}
      </p>
    </div>

    <div class="card">
      <div class="card-title">Your administrator account</div>
      <div class="field"><label for="setupCompany">Company name</label>
        <input class="input" id="setupCompany" placeholder="Acme Ltd" value="${esc(getSettings()?.company || '')}" /></div>
      <div class="field"><label for="setupName">Your full name</label>
        <input class="input" id="setupName" placeholder="Jane Doe" autocomplete="name" value="${esc(user?.name || '')}" /></div>
      <div class="field"><label for="setupEmail">Work email</label>
        <input class="input" id="setupEmail" type="email" placeholder="jane@acme.com" autocomplete="email" value="${esc(user?.email || '')}" /></div>
      <div class="field"><label for="setupUser">Username</label>
        <input class="input" id="setupUser" placeholder="jane" autocomplete="username" /></div>
      <div class="form-grid">
        <div class="field"><label for="setupPass">Password</label>
          <input class="input" id="setupPass" type="password" placeholder="At least 8 characters" autocomplete="new-password" /></div>
        <div class="field"><label for="setupPass2">Confirm password</label>
          <input class="input" id="setupPass2" type="password" autocomplete="new-password" /></div>
      </div>
      <div class="row" style="gap:8px;margin-top:6px">
        <button class="btn btn-danger" data-action="data.startEmpty">${ICONS.trash} Remove demo and start clean</button>
        <a class="btn" href="#/settings">Cancel</a>
      </div>
    </div>
  </div>`;
}

/* -------------------------------- Payroll -------------------------------- */

/* Base (contracted) salary — the "main salary" before overtime and deductions.
   A standard day is 8 hours and only Mon–Fri count as working days. */
const STD_HOURS_PER_DAY = 8;

function isoOf(y, m, d) {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function workdaysBetween(fromISO, toISO) {
  let n = 0;
  const d = new Date(`${fromISO}T00:00:00`);
  const end = new Date(`${toISO}T00:00:00`);
  while (d <= end) {
    const w = d.getDay();
    if (w !== 0 && w !== 6) n += 1;
    d.setDate(d.getDate() + 1);
  }
  return n;
}

function salaryBasis(hourlyRate, refISO) {
  const hourly = Number(hourlyRate) || 0;
  const [y, m] = (refISO || todayISO()).split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  const semiFrom = isoOf(y, m, 1);
  const semiTo = isoOf(y, m, 15);
  const monthFrom = isoOf(y, m, 1);
  const monthTo = isoOf(y, m, lastDay);
  const semiWorkdays = workdaysBetween(semiFrom, semiTo);
  const monthWorkdays = workdaysBetween(monthFrom, monthTo);
  const daily = hourly * STD_HOURS_PER_DAY;
  return {
    hourly, daily,
    semiFrom, semiTo, semiWorkdays,
    semiBase: daily * semiWorkdays,
    monthFrom, monthTo, monthWorkdays, monthDays: lastDay,
    monthBase: daily * monthWorkdays,
  };
}

function baseCells(u, refISO) {
  const b = salaryBasis(u.hourlyRate, refISO);
  return `<td class="num">${money(b.semiBase)}<div class="cell-sub">${b.semiWorkdays} days</div></td>
          <td class="num">${money(b.monthBase)}<div class="cell-sub">${b.monthDays} days</div></td>`;
}

function salaryPanel(u, refISO) {
  const b = salaryBasis(u.hourlyRate, refISO);
  const card = (kind, total, days, from, to, workdays) => `
    <article class="salary-card${kind === 'month' ? ' is-primary' : ''}">
      <header>
        <span class="salary-kind">${kind === 'semi' ? 'Semi-monthly' : 'Monthly'}</span>
        <span class="salary-days">${days} days</span>
      </header>
      <div class="salary-amount">${money(total)}</div>
      <div class="salary-period">${esc(from)} → ${esc(to)}</div>
      <dl class="salary-meta">
        <div><dt>Working days</dt><dd>${workdays}</dd></div>
        <div><dt>Day rate</dt><dd>${money(b.daily)}</dd></div>
        <div><dt>Hourly rate</dt><dd>${money(b.hourly)}/h</dd></div>
        <div><dt>Standard day</dt><dd>${STD_HOURS_PER_DAY} h</dd></div>
      </dl>
    </article>`;
  return `
  <section class="salary-panel" aria-labelledby="salaryPanelTitle">
    <div class="salary-panel-head">
      <div>
        <span class="salary-eyebrow">Salary basis</span>
        <h2 id="salaryPanelTitle">Main salary — ${esc(u.name)}</h2>
        <p>Contracted pay before overtime and deductions · ${STD_HOURS_PER_DAY}-hour days · Monday to Friday.</p>
      </div>
      <span class="chip">${esc(u.title || u.department || 'Employee')}</span>
    </div>
    <div class="salary-grid">
      ${card('semi', b.semiBase, 15, b.semiFrom, b.semiTo, b.semiWorkdays)}
      ${card('month', b.monthBase, b.monthDays, b.monthFrom, b.monthTo, b.monthWorkdays)}
    </div>
  </section>`;
}

export function payroll({ user }) {
  if (!state.payroll) state.payroll = { period: '15', dept: 'all', taxRate: 10, otMultiplier: 1.25, lateDeduction: 1 };
  const s = state.payroll;
  const t = todayISO();
  let from, to, label;
  if (s.period === '15') { from = addDays(t, -14); to = t; label = 'Last 15 days'; }
  else { from = startOfMonth(t); to = endOfMonth(t); label = 'This month'; }
  const users = visibleUsers(user).filter((u) => s.dept === 'all' || u.department === s.dept);
  const taxRate = Number(s.taxRate) || 0;
  const otMult = Number(s.otMultiplier) || 1.25;
  const lateMult = Number(s.lateDeduction) || 1;

  const rows = users.map((u) => {
    const recs = recordsInRange([u.id], from, to);
    let worked = 0, ot = 0, late = 0, days = 0;
    for (const rec of recs) {
      const st = recordStats(rec, u, rec.date);
      if (rec.type === 'leave') continue;
      if (st.status === 'absent') continue;
      days += 1;
      worked += st.worked;
      ot += st.overtime;
      late += st.late;
    }
    const rate = Number(u.hourlyRate) || 0;
    const workedH = worked / 60;
    const otH = ot / 60;
    const gross = workedH * rate + otH * rate * otMult;
    const lateDed = (late / 60) * rate * lateMult;
    const tax = gross * (taxRate / 100);
    const net = gross - lateDed - tax;
    return { u, days, worked, ot, late, rate, gross, lateDed, tax, net };
  });
  const totals = rows.reduce((a, r) => ({
    days: a.days + r.days, worked: a.worked + r.worked, ot: a.ot + r.ot, late: a.late + r.late,
    gross: a.gross + r.gross, lateDed: a.lateDed + r.lateDed, tax: a.tax + r.tax, net: a.net + r.net,
  }), { days: 0, worked: 0, ot: 0, late: 0, gross: 0, lateDed: 0, tax: 0, net: 0 });

  const me = rows.find((r) => r.u.id === user?.id) || { u: user };

  return `
  ${pageHead({
    eyebrow: 'Compensation', title: 'Payroll',
    sub: `${esc(label)} · ${rows.length} employee${rows.length === 1 ? '' : 's'} · net ${money(totals.net)}`,
    actionsHtml: `
      <button class="btn btn-sm" data-action="payroll.export">${ICONS.download} Export CSV</button>`,
  })}

  ${salaryPanel(me.u, t)}

  <div class="toolbar">
    <div class="btn-group">
      <button class="${s.period === '15' ? 'is-active' : ''}" data-action="payroll.period" data-period="15">15 days</button>
      <button class="${s.period === '30' ? 'is-active' : ''}" data-action="payroll.period" data-period="30">Monthly (30–31)</button>
    </div>
    <select class="select" data-change="payroll.dept" aria-label="Department filter">
      <option value="all">All departments</option>
      ${departments().map((d) => `<option value="${esc(d)}" ${s.dept === d ? 'selected' : ''}>${esc(d)}</option>`).join('')}
    </select>
    <div class="row" style="gap:6px;margin-left:auto">
      <label class="muted" style="font-size:12px">OT ×</label>
      <input class="input" style="width:72px" type="number" step="0.05" id="payOt" value="${esc(s.otMultiplier)}" data-enter="payroll.setting" />
      <label class="muted" style="font-size:12px">Tax %</label>
      <input class="input" style="width:72px" type="number" step="0.5" id="payTax" value="${esc(s.taxRate)}" data-enter="payroll.setting" />
      <label class="muted" style="font-size:12px">Late ×</label>
      <input class="input" style="width:72px" type="number" step="0.05" id="payLate" value="${esc(s.lateDeduction)}" data-enter="payroll.setting" />
    </div>
  </div>

  <div class="card tight payroll-table" style="padding:0;overflow:hidden">
    <div class="payroll-table-head">
      <h2>Earnings for ${esc(label.toLowerCase())}</h2>
      <span class="muted">${esc(from)} → ${esc(to)}</span>
    </div>
    <div class="table-wrap" style="border:0;border-radius:0">
      <table class="data">
        <thead><tr>
          <th>Employee</th><th>Days</th><th>Worked</th><th>OT</th><th>Rate</th>
          <th class="col-base">Base 15d</th><th class="col-base">Base month</th>
          <th>Gross</th><th>Late ded.</th><th>Tax</th><th>Net pay</th>
        </tr></thead>
        <tbody>
          ${rows.map((r) => `
            <tr class="${r.u.id === user?.id ? 'is-me' : ''}">
              <td>${esc(r.u.name)}${r.u.id === user?.id ? ' <span class="chip teal" style="margin-left:6px">You</span>' : ''}<div class="cell-sub">${esc(r.u.department)}</div></td>
              <td class="num">${r.days}</td>
              <td class="num">${fmtDur(r.worked)}</td>
              <td class="num">${fmtDur(r.ot)}</td>
              <td class="num">${money(r.rate)}/h</td>
              ${baseCells(r.u, t)}
              <td class="num">${money(r.gross)}</td>
              <td class="num">${money(r.lateDed)}</td>
              <td class="num">${money(r.tax)}</td>
              <td class="num"><strong>${money(r.net)}</strong></td>
            </tr>`).join('')}
          <tr class="is-total">
            <td>Total</td>
            <td class="num">${totals.days}</td>
            <td class="num">${fmtDur(totals.worked)}</td>
            <td class="num">${fmtDur(totals.ot)}</td>
            <td class="num">—</td>
            <td class="num">${money(rows.reduce((a, r) => a + salaryBasis(r.u.hourlyRate, t).semiBase, 0))}</td>
            <td class="num">${money(rows.reduce((a, r) => a + salaryBasis(r.u.hourlyRate, t).monthBase, 0))}</td>
            <td class="num">${money(totals.gross)}</td>
            <td class="num">${money(totals.lateDed)}</td>
            <td class="num">${money(totals.tax)}</td>
            <td class="num"><strong>${money(totals.net)}</strong></td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>

  <p class="muted" style="font-size:12px;margin-top:12px">
    <strong>Base salary</strong> is the contracted pay for the period: day rate (hourly × ${STD_HOURS_PER_DAY}h) × working days (Mon–Fri).
    <strong>Gross</strong> = worked hours × rate + OT hours × rate × OT multiplier; deductions are late minutes (× late multiplier) and tax (× tax rate).
    Hourly rate is taken from each employee's profile; edit it in Employees → Edit.
  </p>`;
}

function money(n) { return '₱' + Number(n || 0).toFixed(2); }

export function payrollMount() {}
export function reportsMount() {}
export function notificationsMount() {}
export function settingsMount() {}
