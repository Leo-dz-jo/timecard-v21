/* Timecard — employees directory, leave management and user administration */

import {
  esc, ICONS, toast, openModal, closeModal, confirmDialog, fmtDur, fmtTime12, fmtDay, fmtLong,
  fmtMonth, relDay, relTime, todayISO, addDays, addMonths, startOfWeek, endOfWeek, startOfMonth,
  endOfMonth, daysBetween, downloadFile, toCSV, parseISO, MONTHS, DOW, DOW_FULL,
} from '../core.js?v=50';
import {
  currentUser, can, allUsers, userById, visibleUsers, visibleUserIds, recordsFor, recordStats,
  leaveAll, leaveFor, leaveBalance, LEAVE_TYPES, requestLeave, decideLeave, departments,
  attendanceSummary, addEmployee, updateEmployee, setEmployeeStatus, hashPassword, save,
  auditLog, todayRecord, shiftWindow, saveSettings, settings, logAudit,
  EMPLOYMENT_TYPES, WORK_ARRANGEMENTS, DEPARTMENT_GROUPS,
} from '../data.js?v=50';
import {
  onAction, state, pageHead, kpiCard, avatarHtml, statusChip, roleChip, emptyState, pager,
  sortHeader, deptChip, refreshApp, avatarWithName, initActionDelegation,
} from '../ui.js?v=50';

const PER_PAGE = 10;

/* ------------------------------- Employees ------------------------------- */
export function employees({ user }) {
  const s = state.employees;
  const canManage = can('employees.manage', user);
  const users = visibleUsers(user);

  let rows = users.filter((u) => (s.dept === 'all' || u.department === s.dept)
    && (s.status === 'all' || u.status === s.status)
    && (!s.q || `${u.name} ${u.email} ${u.employeeId} ${u.title}`.toLowerCase().includes(s.q.toLowerCase())));

  rows.sort((a, b) => {
    const dir = s.dir === 'asc' ? 1 : -1;
    if (s.sort === 'department') return a.department.localeCompare(b.department) * dir;
    if (s.sort === 'role') return a.role.localeCompare(b.role) * dir;
    if (s.sort === 'status') return a.status.localeCompare(b.status) * dir;
    return a.name.localeCompare(b.name) * dir;
  });

  const page = Math.min(s.page, Math.max(1, Math.ceil(rows.length / PER_PAGE)));
  const pageRows = rows.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const active = users.filter((u) => u.status === 'active').length;
  const pendingLeave = leaveAll().filter((l) => l.status === 'pending' && users.some((u) => u.id === l.userId)).length;

  return `
  ${pageHead({
    eyebrow: 'People',
    title: 'Employee directory',
    sub: `${users.length} people · ${departments().length} departments · ${active} active`,
    actionsHtml: `${canManage ? `<button class="btn btn-sm" data-action="emp.export">${ICONS.download} Export</button>
      <button class="btn btn-sm btn-primary" data-action="emp.add">${ICONS.plus} Add employee</button>` : ''}`,
  })}

  <div class="grid grid-4 stagger staging-focus" style="margin-bottom:16px">
    ${kpiCard({ label: 'Headcount', value: String(users.length), icon: 'users', count: users.length })}
    ${kpiCard({ label: 'Active', value: String(active), icon: 'check', tone: 'teal', count: active })}
    ${kpiCard({ label: 'Departments', value: String(departments().length), icon: 'building', tone: 'violet', count: departments().length })}
    ${kpiCard({ label: 'Leave awaiting review', value: String(pendingLeave), icon: 'leave', tone: 'amber' })}
  </div>

  <div class="toolbar">
    <input class="input grow" id="empSearch" placeholder="Search name, email, ID or title…" value="${esc(s.q)}" data-enter="emp.search" />
    <select class="select" data-change="emp.dept" aria-label="Department filter">
      <option value="all">All departments</option>
      ${departments().map((d) => `<option value="${esc(d)}" ${s.dept === d ? 'selected' : ''}>${esc(d)}</option>`).join('')}
    </select>
    <select class="select" data-change="emp.statusFilter" aria-label="Status filter">
      ${[['all', 'All statuses'], ['active', 'Active'], ['suspended', 'Suspended']].map(([v, l]) => `<option value="${v}" ${s.status === v ? 'selected' : ''}>${l}</option>`).join('')}
    </select>
    <button class="btn btn-sm" data-action="emp.clear">Clear</button>
  </div>

  <div class="card tight" style="padding:0;overflow:hidden">
    ${pageRows.length ? `<div class="table-wrap" style="border:0">
      <table class="data">
        <thead><tr>
          ${sortHeader('Employee', 'name', s.sort, s.dir, 'emp.sort')}
          <th>Employee ID</th>
          ${sortHeader('Department', 'department', s.sort, s.dir, 'emp.sort')}
          <th>Position</th>
          ${sortHeader('Role', 'role', s.sort, s.dir, 'emp.sort')}
          ${sortHeader('Status', 'status', s.sort, s.dir, 'emp.sort')}
          <th></th>
        </tr></thead>
        <tbody>
          ${pageRows.map((u) => `<tr class="is-clickable" data-action="emp.view" data-id="${esc(u.id)}">
            <td>${`<div class="row" style="gap:10px">${avatarHtml(u)}<div><div class="cell-main">${esc(u.name)}</div><div class="cell-sub">${esc(u.email)}</div></div></div>`}</td>
            <td><span class="mono" style="font-size:12px">${esc(u.employeeId)}</span></td>
            <td>${deptChip(u.department)}</td>
            <td class="muted" style="font-size:12.5px">${esc(u.title || '—')}</td>
            <td>${roleChip(u.role)}</td>
            <td>${statusChip(u.status)}</td>
            <td class="num"><button class="btn btn-sm btn-ghost" data-action="emp.view" data-id="${esc(u.id)}">View ${ICONS.chevronRight}</button></td>
          </tr>`).join('')}
        </tbody>
      </table></div>
      ${pager(rows.length, page, PER_PAGE, 'emp.page')}`
      : emptyState({ iconName: 'users', title: 'No employees match', text: 'Adjust the filters or add a new employee.',
        actionHtml: canManage ? `<button class="btn btn-sm btn-primary" data-action="emp.add">Add employee</button>` : '' })}
  </div>`;
}

function employeeDetailModal(u) {
  const user = currentUser();
  const from = startOfMonth(todayISO());
  const month = attendanceSummary([u], from, todayISO());
  const annual = leaveBalance(u, 'annual');
  const recs = recordsFor(u.id, addDays(todayISO(), -14), todayISO()).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  const todayRec = todayRecord(u.id);
  const st = recordStats(todayRec, u, todayISO());
  const canManage = can('employees.manage', user);

  return openModal({
    title: u.name,
    subtitle: `${u.title || 'Employee'} · ${u.department}`,
    size: 'wide',
    body: `
      <div class="profile-hero" style="margin-bottom:16px">
        ${avatarHtml(u, 'xl')}
        <div>
          <div class="profile-meta" style="margin-top:0">${roleChip(u.role)}${deptChip(u.department)}${statusChip(u.status)}</div>
          <div class="grid grid-2" style="gap:6px 18px;margin-top:12px;font-size:12.5px">
            <div><span class="muted">Employee ID</span><div class="mono">${esc(u.employeeId)}</div></div>
            <div><span class="muted">Email</span><div class="truncate">${esc(u.email)}</div></div>
            <div><span class="muted">Phone</span><div>${esc(u.phone || '—')}</div></div>
            <div><span class="muted">Joined</span><div>${esc(fmtDay(u.hireDate))}</div></div>
            <div><span class="muted">Employment</span><div>${esc(u.employmentType || 'Full-time')} · ${esc(u.workArrangement || 'On-site')}</div></div>
            <div><span class="muted">Usual shift</span><div class="mono">${esc(`${u.shiftStart || settings().workStart || '09:00'}–${u.shiftEnd || settings().workEnd || '18:00'}`)}</div></div>
            <div><span class="muted">Break</span><div>${esc(u.breakMinutes || 0)} min · ${u.breakPaid ? 'Paid' : 'Unpaid'}</div></div>
            <div><span class="muted">Contracted hours</span><div>${esc(u.weeklyHours || 40)} h / week</div></div>
            <div><span class="muted">Overtime</span><div>${u.overtimeEligible === false ? 'Not eligible' : 'Eligible'}</div></div>
            <div><span class="muted">Hourly rate</span><div>${esc(u.hourlyRate ? `₱${Number(u.hourlyRate).toFixed(2)}` : '—')}</div></div>
          </div>
        </div>
        <div style="margin-left:auto;text-align:right">
          <div class="muted" style="font-size:11.5px">Today</div>
          ${statusChip(todayRec ? st.status : 'absent')}
          <div class="mono" style="font-size:12px;margin-top:4px">${esc(todayRec?.in ? `${todayRec.in}–${todayRec.out || '…'}` : '—')}</div>
        </div>
      </div>

      <div class="grid grid-4" style="gap:10px;margin-bottom:16px">
        ${[['Hours this month', `${(month.worked / 60).toFixed(1)}h`], ['Overtime', fmtDur(month.overtime)], ['Late days', String(month.lateCount)], ['Leave left', `${annual.remaining}d`]]
          .map(([l, v]) => `<div style="padding:12px;border:1px solid var(--border);border-radius:12px;background:var(--surface-2)">
            <div class="muted" style="font-size:11px;font-weight:600">${l}</div>
            <strong style="font-family:var(--font-display);font-size:18px">${v}</strong></div>`).join('')}
      </div>

      <div class="card-title" style="margin-bottom:8px">Recent attendance</div>
      ${recs.length ? `<div class="list">${recs.map((r) => {
        const s2 = recordStats(r, u, r.date);
        return `<div class="list-item">
          <div class="li-main"><strong>${esc(fmtDay(r.date))}</strong>
          <span>${r.type === 'leave' ? 'Approved leave' : r.in ? `${fmtTime12(r.in)} – ${r.out ? fmtTime12(r.out) : 'in progress'}` : 'No record'}</span></div>
          ${statusChip(s2.status)}
          <span class="mono" style="font-size:12px">${fmtDur(s2.worked)}</span>
        </div>`;
      }).join('')}</div>` : emptyState({ iconName: 'clipboard', title: 'No recent records' })}
    `,
    footer: `${canManage ? `<button class="btn btn-sm ${u.status === 'active' ? 'btn-danger' : ''}" data-action="emp.status" data-id="${esc(u.id)}" data-status="${u.status === 'active' ? 'suspended' : 'active'}">
        ${u.status === 'active' ? 'Suspend account' : 'Reactivate account'}</button>` : ''}
      <span class="spacer"></span>
      <button class="btn" data-modal-close>Close</button>
      ${canManage ? `<button class="btn btn-primary" data-action="emp.edit" data-id="${esc(u.id)}">${ICONS.edit} Edit employee</button>` : ''}`,
  });
}

/* ------------------------------ Employee form ---------------------------- */
function employeeForm(user = null) {
  const isEdit = !!user;
  const me = currentUser();
  const managers = allUsers().filter((u) => ['manager', 'admin', 'hr'].includes(u.role));
  openModal({
    title: isEdit ? 'Edit employee' : 'Add an employee',
    subtitle: isEdit ? 'Changes are recorded in the audit log' : 'Creates a workspace account with the role you choose',
    size: 'wide',
    body: `<form data-form="emp.save" id="empForm">
      ${isEdit ? `<input type="hidden" name="id" value="${esc(user.id)}" />` : ''}
      <div class="form-grid">
        <div class="field"><label for="eName">Full name *</label><input class="input" id="eName" name="name" value="${esc(user?.name || '')}" required /></div>
        <div class="field"><label for="eEmployeeId">Employee ID</label><input class="input mono" id="eEmployeeId" name="employeeId" value="${esc(user?.employeeId || '')}" placeholder="Auto-generated" /></div>
        <div class="field"><label for="eEmail">Work email *</label><input class="input" id="eEmail" name="email" type="email" value="${esc(user?.email || '')}" required /></div>
        <div class="field"><label for="ePhone">Phone</label><input class="input" id="ePhone" name="phone" value="${esc(user?.phone || '')}" /></div>
        <div class="field"><label for="eUsername">Username *</label><input class="input" id="eUsername" name="username" value="${esc(user?.username || '')}" ${isEdit ? 'disabled' : 'required'} /></div>
        <div class="field"><label for="eDept">Department *</label>
          <select class="select" id="eDept" name="department" required>
            ${(() => {
              const known = departments();
              const catalog = DEPARTMENT_GROUPS.flatMap((g) => g.items);
              const extra = catalog.filter((d) => !known.includes(d));
              return [
                known.length ? `<optgroup label="Current teams">${known.map((d) => `<option value="${esc(d)}" ${user?.department === d ? 'selected' : ''}>${esc(d)}</option>`).join('')}</optgroup>` : '',
                `<optgroup label="Add another team">${extra.map((d) => `<option value="${esc(d)}" ${user?.department === d ? 'selected' : ''}>${esc(d)}</option>`).join('')}</optgroup>`,
              ].join('');
            })()}
          </select></div>
        <div class="field"><label for="eTitle">Position</label><input class="input" id="eTitle" name="title" value="${esc(user?.title || '')}" placeholder="e.g. Operations Coordinator" /></div>
        <div class="field"><label for="eRole">Role *</label>
          <select class="select" id="eRole" name="role" ${can('settings.manage', me) ? '' : 'disabled'}>
            ${[['employee', 'Employee'], ['manager', 'Manager'], ['hr', 'HR personnel'], ['admin', 'Administrator']]
              .map(([v, l]) => `<option value="${v}" ${user?.role === v ? 'selected' : ''}>${l}</option>`).join('')}
          </select></div>
        <div class="field"><label for="eEmployment">Employment type</label>
          <select class="select" id="eEmployment" name="employmentType">
            ${EMPLOYMENT_TYPES.map((t) => `<option value="${esc(t)}" ${(user?.employmentType || 'Full-time') === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}
          </select></div>
        <div class="field"><label for="eArrangement">Work arrangement</label>
          <select class="select" id="eArrangement" name="workArrangement">
            ${WORK_ARRANGEMENTS.map((t) => `<option value="${esc(t)}" ${(user?.workArrangement || 'On-site') === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}
          </select></div>
        <div class="field"><label for="eShiftStart">Shift starts</label><input class="input" id="eShiftStart" name="shiftStart" type="time" value="${esc(user?.shiftStart || settings().workStart || '09:00')}" /></div>
        <div class="field"><label for="eShiftEnd">Shift ends</label><input class="input" id="eShiftEnd" name="shiftEnd" type="time" value="${esc(user?.shiftEnd || settings().workEnd || '18:00')}" /></div>
        <div class="field"><label for="eWeekly">Contracted hours / week</label><input class="input" id="eWeekly" name="weeklyHours" type="number" min="1" max="80" value="${esc(user?.weeklyHours ?? 40)}" /></div>
        <div class="field"><label for="eRate">Hourly rate</label><input class="input" id="eRate" name="hourlyRate" type="number" min="0" step="0.5" value="${esc(user?.hourlyRate ?? '')}" /></div>
        <div class="field"><label for="eBreak">Break duration (min)</label><input class="input" id="eBreak" name="breakMinutes" type="number" min="0" max="180" value="${esc(user?.breakMinutes ?? '')}" /></div>
        <div class="field"><label>Break &amp; overtime rules</label>
          <div class="check-stack" style="margin-top:6px">
            <label class="check"><input type="checkbox" name="breakPaid" id="eBreakPaid" ${user?.breakPaid ? 'checked' : ''} />
              <span><strong>Break time is paid</strong><span>Break time counts as worked hours.</span></span></label>
            <label class="check"><input type="checkbox" name="overtimeEligible" id="eOT" ${user?.overtimeEligible === false ? '' : 'checked'} />
              <span><strong>Overtime eligible</strong><span>Hours beyond the daily standard are paid as overtime.</span></span></label>
          </div></div>
        <div class="field"><label for="eManager">Reports to</label>
          <select class="select" id="eManager" name="managerId">
            <option value="">No manager</option>
            ${managers.filter((m) => m.id !== user?.id).map((m) => `<option value="${esc(m.id)}" ${user?.managerId === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}
          </select></div>
        ${isEdit ? '' : `<div class="field full"><label for="ePassword">Temporary password *</label>
          <input class="input" id="ePassword" name="password" type="text" minlength="8" required value="timecard123" />
          <span class="hint">Share this with the employee; they can change it from their profile.</span></div>`}
      </div>
      ${isEdit ? `<div class="callout">${ICONS.info}<span>Username cannot be changed. Changing a role takes effect on the employee's next page load.</span></div>` : ''}
    </form>`,
    footer: `<button class="btn" data-modal-close>Cancel</button>
      <button class="btn btn-primary" type="submit" form="empForm">${isEdit ? 'Save changes' : 'Create employee'}</button>`,
  });
}

/* --------------------------------- Leave --------------------------------- */
export function leave({ user }) {
  const approver = can('leave.approve', user);
  const users = visibleUsers(user);
  const ids = users.map((u) => u.id);
  const s = state.leave;

  const myRequests = leaveFor(user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const teamRequests = leaveAll()
    .filter((l) => ids.includes(l.userId) && (approver ? l.userId !== user.id : true))
    .sort((a, b) => (a.status === 'pending' ? -1 : 1) - (b.status === 'pending' ? -1 : 1) || b.createdAt.localeCompare(a.createdAt));

  const pending = teamRequests.filter((l) => l.status === 'pending');
  const filters = ['pending', 'approved', 'rejected', 'all'];
  const tab = s.tab || (approver ? 'team' : 'mine');
  const list = tab === 'team' ? teamRequests.filter((l) => s.status === 'all' || l.status === s.status) : myRequests.filter((l) => s.status === 'all' || l.status === s.status);

  return `
  ${pageHead({
    eyebrow: 'Time off',
    title: 'Leave management',
    sub: approver ? `${pending.length} request${pending.length === 1 ? '' : 's'} awaiting your review` : 'Apply for leave and track your balances',
    actionsHtml: `<button class="btn btn-sm btn-primary" data-action="leave.apply">${ICONS.plus} Request leave</button>`,
  })}

  <div class="split">
    <div>
      <div class="seg-tabs">
        ${approver ? `<button class="${tab === 'team' ? 'is-active' : ''}" data-action="leave.tab" data-tab="team">Team requests ${pending.length ? `<span class="chip amber" style="margin-left:6px">${pending.length}</span>` : ''}</button>` : ''}
        <button class="${tab === 'mine' ? 'is-active' : ''}" data-action="leave.tab" data-tab="mine">My requests</button>
      </div>

      <div class="toolbar">
        <div class="btn-group">
          ${filters.map((f) => `<button class="${s.status === f ? 'is-active' : ''}" data-action="leave.filter" data-status="${f}">${f[0].toUpperCase() + f.slice(1)}</button>`).join('')}
        </div>
        <span class="muted" style="font-size:12.5px;margin-left:auto">${list.length} request${list.length === 1 ? '' : 's'}</span>
      </div>

      ${list.length ? `<div class="stack-2">${list.map((l) => {
        const u = userById(l.userId);
        const type = LEAVE_TYPES.find((t) => t.value === l.type);
        return `<div class="card tight">
          <div class="row-between" style="align-items:flex-start">
            <div class="row" style="gap:10px;align-items:flex-start">
              ${avatarHtml(u)}
              <div>
                <div class="row" style="gap:6px;flex-wrap:wrap">
                  <strong style="font-size:13.5px">${esc(tab === 'team' ? u.name : type.label)}</strong>
                  <span class="chip" style="background:${type.soft};color:${type.color};border-color:transparent">${type.label}</span>
                  ${statusChip(l.status)}
                </div>
                <div class="muted" style="font-size:12.5px;margin-top:3px">
                  ${esc(fmtDay(l.startDate))} → ${esc(fmtDay(l.endDate))} · ${l.days} day${l.days === 1 ? '' : 's'}
                </div>
                <p style="font-size:12.5px;margin:6px 0 0;color:var(--text-muted)">${esc(l.reason || 'No reason provided')}</p>
                ${(l.fitToWork || l.certificate) ? `<div class="row" style="gap:6px;flex-wrap:wrap;margin-top:8px">
                  ${l.fitToWork ? `<span class="cert-pill">${ICONS.shield} Fit to work</span>` : ''}
                  ${l.certificate ? `<span class="cert-pill">${ICONS.clipboard} ${esc(l.certificate)}</span>` : ''}
                </div>` : ''}
                ${l.comment ? `<div class="callout mt-2" style="font-size:12px">${ICONS.info}<span>${esc(l.comment)}</span></div>` : ''}
                <div class="faint" style="font-size:11px;margin-top:6px">Requested ${esc(relTime(l.createdAt))}${l.decidedBy ? ` · decided by ${esc(userById(l.decidedBy)?.name || 'manager')}` : ''}</div>
              </div>
            </div>
            ${l.status === 'pending' && approver && tab === 'team' ? `<div class="row" style="gap:6px">
              <button class="btn btn-sm" data-action="leave.decide" data-id="${esc(l.id)}" data-status="rejected">Decline</button>
              <button class="btn btn-sm btn-primary" data-action="leave.decide" data-id="${esc(l.id)}" data-status="approved">Approve</button>
            </div>` : ''}
            ${l.status === 'pending' && l.userId === user.id && tab === 'mine' ? `<span class="chip amber">Awaiting review</span>` : ''}
          </div>
        </div>`;
      }).join('')}</div>`
        : emptyState({ iconName: 'leave', title: 'Nothing here yet', text: tab === 'team' ? 'Team leave requests will appear here.' : 'Submit a request to see it tracked here.',
          actionHtml: `<button class="btn btn-sm" data-action="leave.apply">Request leave</button>` })}
    </div>

    <div class="stack-2">
      ${LEAVE_TYPES.slice(0, 3).map((t, i) => {
        const b = leaveBalance(user, t.value);
        return kpiCard({
          label: `${t.label} remaining`, value: `${b.remaining} days`, icon: ['leave', 'coffee', 'user'][i],
          tone: ['teal', 'amber', 'violet'][i], foot: `<span class="muted">${b.used} used of ${b.allowance}${b.pending ? ` · ${b.pending} pending` : ''}</span>`,
        });
      }).join('')}
      <div class="card">
        <div class="card-title">Leave calendar <span class="hint">${esc(fmtMonth(todayISO().slice(0, 7)))}</span></div>
        ${leaveCalendar(users)}
      </div>
      <div class="card">
        <div class="card-title">Who's off soon</div>
        ${(() => {
          const upcoming = leaveAll()
            .filter((l) => ids.includes(l.userId) && l.status === 'approved' && l.endDate >= todayISO())
            .sort((a, b) => a.startDate.localeCompare(b.startDate)).slice(0, 4);
          if (!upcoming.length) return `<p class="muted" style="font-size:12.5px;margin:0">No approved leave in the near future.</p>`;
          return `<div class="list">${upcoming.map((l) => {
            const u = userById(l.userId);
            return `<div class="list-item" style="padding:8px 0">
              ${avatarHtml(u, 'sm')}
              <div class="li-main"><strong>${esc(u?.name || '—')}</strong><span>${esc(fmtDay(l.startDate))} → ${esc(fmtDay(l.endDate))}</span></div>
              <span class="chip violet">${l.days}d</span>
            </div>`;
          }).join('')}</div>`;
        })()}
      </div>
    </div>
  </div>`;
}

function leaveCalendar(users) {
  const monthStart = startOfMonth(todayISO());
  const days = daysBetween(monthStart, endOfMonth(todayISO()));
  const pad = (parseISO(monthStart).getDay() + 6) % 7;
  const byDay = new Map();
  leaveAll().filter((l) => l.status !== 'rejected').forEach((l) => {
    daysBetween(l.startDate, l.endDate).forEach((d) => {
      if (!byDay.has(d)) byDay.set(d, []);
      if (users.some((u) => u.id === l.userId)) byDay.get(d).push(l);
    });
  });
  return `<div class="cal-scroll"><div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:3px;min-width:260px">
    ${DOW.map((d) => `<div style="text-align:center;font-size:10px;font-weight:700;color:var(--text-faint)">${d[0]}</div>`).join('')}
    ${Array.from({ length: pad }).map(() => '<div></div>').join('')}
    ${days.map((d) => {
      const items = byDay.get(d) || [];
      const isToday = d === todayISO();
      return `<div title="${esc(items.map((i) => userById(i.userId)?.name).join(', '))}" style="min-height:34px;border-radius:7px;padding:3px;border:1px solid ${isToday ? 'var(--accent)' : 'var(--border)'};background:${items.length ? 'var(--accent-soft)' : 'var(--surface)'}">
        <div style="font-size:9.5px;font-weight:700;color:${isToday ? 'var(--accent)' : 'var(--text-muted)'}">${esc(d.slice(8))}</div>
        <div style="display:flex;gap:1px;flex-wrap:wrap;margin-top:2px">
          ${items.slice(0, 4).map((i) => {
            const t = LEAVE_TYPES.find((x) => x.value === i.type);
            return `<span style="width:5px;height:5px;border-radius:50%;background:${t?.color || 'var(--accent)'};opacity:${i.status === 'pending' ? 0.5 : 1}"></span>`;
          }).join('')}
        </div>
      </div>`;
    }).join('')}
  </div>
  </div>`;
}

/* --------------------------------- Users --------------------------------- */
export function users({ user }) {
  const s = state.users;
  const list = allUsers().filter((u) => !s.q || `${u.name} ${u.username} ${u.email}`.toLowerCase().includes(s.q.toLowerCase()));
  list.sort((a, b) => a.name.localeCompare(b.name));
  const canManage = can('settings.manage', user);
  const page = Math.min(s.page, Math.max(1, Math.ceil(list.length / PER_PAGE)));
  const pageRows = list.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const audit = auditLog().slice(0, 12);

  return `
  ${pageHead({
    eyebrow: 'Administration',
    title: 'Users, roles & audit',
    sub: 'Role-based access control with a log of sensitive actions',
    actionsHtml: `${canManage ? `<button class="btn btn-sm" data-action="emp.add">${ICONS.plus} Invite user</button>` : ''}`,
  })}

  <div class="grid grid-4 stagger staging-focus" style="margin-bottom:16px">
    ${[['admin', 'Administrators'], ['hr', 'HR personnel'], ['manager', 'Managers'], ['employee', 'Employees']].map(([role, label]) => `
      <div class="kpi">
        <div class="kpi-head"><span class="kpi-label">${label}</span><span class="kpi-icon">${ICONS.shield}</span></div>
        <div class="kpi-value">${allUsers().filter((u) => u.role === role).length}</div>
      </div>`).join('')}
  </div>

  <div class="toolbar">
    <input class="input grow" id="userSearch" placeholder="Search users…" value="${esc(s.q)}" data-enter="users.search" />
  </div>

  <div class="card tight" style="padding:0;overflow:hidden">
    <div class="table-wrap" style="border:0">
      <table class="data">
        <thead><tr><th>User</th><th>Username</th><th>Department</th><th>Role</th><th>Status</th><th>Last action</th><th></th></tr></thead>
        <tbody>${pageRows.map((u) => {
          const last = auditLog().find((a) => a.actorId === u.id);
          return `<tr>
            <td>${avatarWithName(u, u.email)}</td>
            <td class="mono" style="font-size:12px">${esc(u.username)}</td>
            <td>${deptChip(u.department)}</td>
            <td>${canManage && u.id !== user.id ? `<select class="select" style="height:30px;font-size:12px;min-width:112px" data-change="users.role" data-id="${esc(u.id)}" aria-label="Role for ${esc(u.name)}">
                ${[['admin', 'Administrator'], ['hr', 'HR'], ['manager', 'Manager'], ['employee', 'Employee']]
                  .map(([v, l]) => `<option value="${v}" ${u.role === v ? 'selected' : ''}>${l}</option>`).join('')}
              </select>` : roleChip(u.role)}</td>
            <td>${statusChip(u.status)}</td>
            <td class="faint" style="font-size:11.5px">${last ? `${esc(last.action)} · ${esc(relTime(last.at))}` : '—'}</td>
            <td class="num">${canManage && u.id !== user.id ? `<div class="row" style="gap:4px;justify-content:flex-end">
              <button class="btn btn-sm" data-action="users.reset" data-id="${esc(u.id)}" title="Reset password">${ICONS.key}</button>
              <button class="btn btn-sm ${u.status === 'active' ? 'btn-danger' : ''}" data-action="users.status" data-id="${esc(u.id)}" data-status="${u.status === 'active' ? 'suspended' : 'active'}">
                ${u.status === 'active' ? 'Suspend' : 'Activate'}</button>
            </div>` : ''}</td>
          </tr>`;
        }).join('')}</tbody>
      </table>
    </div>
    ${pager(list.length, page, PER_PAGE, 'users.page')}
  </div>

  <div class="card mt-4">
    <div class="card-title">Audit log <span class="hint">latest ${audit.length} events</span></div>
    <div class="list">
      ${audit.map((a) => `<div class="list-item">
        <span class="kpi-icon" style="width:30px;height:30px">${ICONS.clipboard}</span>
        <div class="li-main"><strong style="font-size:12.5px">${esc(a.action)}</strong><span>${esc(a.detail || '')}</span></div>
        <div style="text-align:right">
          <div style="font-size:12px">${esc(userById(a.actorId)?.name || 'System')}</div>
          <div class="faint" style="font-size:11px">${esc(relTime(a.at))}</div>
        </div>
      </div>`).join('')}
    </div>
  </div>`;
}

/* -------------------------------- Actions -------------------------------- */
onAction('emp.page', (ds) => { state.employees.page = Number(ds.page); refreshApp(); });
onAction('emp.sort', (ds) => {
  const s = state.employees;
  if (s.sort === ds.sort) s.dir = s.dir === 'asc' ? 'desc' : 'asc';
  else { s.sort = ds.sort; s.dir = 'asc'; }
  refreshApp();
});
onAction('emp.search', (ds, input) => { state.employees.q = input.value; state.employees.page = 1; refreshApp(); });
onAction('emp.dept', (ds, sel) => { state.employees.dept = sel.value; state.employees.page = 1; refreshApp(); });
onAction('emp.statusFilter', (ds, sel) => { state.employees.status = sel.value; state.employees.page = 1; refreshApp(); });
onAction('emp.clear', () => { Object.assign(state.employees, { q: '', dept: 'all', status: 'all', page: 1 }); refreshApp(); });
onAction('emp.add', () => employeeForm());
onAction('emp.edit', (ds) => { const u = userById(ds.id); if (u) employeeForm(u); });
onAction('emp.view', (ds) => { const u = userById(ds.id); if (u) employeeDetailModal(u); });

onAction('emp.status', (ds) => {
  const me = currentUser();
  const u = userById(ds.id);
  if (!u) return;
  confirmDialog({
    title: ds.status === 'suspended' ? `Suspend ${u.name}?` : `Reactivate ${u.name}?`,
    message: ds.status === 'suspended'
      ? 'They will be signed out on their next request and cannot clock in until reactivated.'
      : 'Their account and clock-in ability will be restored immediately.',
    confirmText: ds.status === 'suspended' ? 'Suspend' : 'Reactivate',
    danger: ds.status === 'suspended',
    onConfirm: () => {
      const result = setEmployeeStatus(me, u.id, ds.status);
      if (!result.ok) { toast(result.error, 'error'); return; }
      closeModal();
      toast(`${u.name} is now ${ds.status}.`, 'success');
      refreshApp();
    },
  });
});

onAction('form:emp.save', async (data) => {
  const me = currentUser();
  if (data.id) {
    const patch = {
      name: data.name.trim(), email: data.email.trim(), phone: data.phone.trim(),
      department: data.department, title: data.title.trim(),
      hourlyRate: Number(data.hourlyRate) || 0,
      breakPaid: !!data.breakPaid,
      overtimeEligible: !!data.overtimeEligible,
      employmentType: data.employmentType,
      workArrangement: data.workArrangement,
      shiftStart: data.shiftStart,
      shiftEnd: data.shiftEnd,
      weeklyHours: Number(data.weeklyHours) || 40,
      managerId: data.managerId || null,
      employeeId: data.employeeId || undefined,
    };
    if (data.breakMinutes !== undefined && data.breakMinutes !== '') patch.breakMinutes = Number(data.breakMinutes);
    if (can('settings.manage', me) && data.role) patch.role = data.role;
    const result = updateEmployee(me, data.id, patch);
    if (!result.ok) { toast(result.error, 'error'); return; }
    closeModal();
    toast('Employee updated.', 'success');
    refreshApp();
    return;
  }
  if (!data.password || data.password.length < 8) { toast('Use a temporary password of at least 8 characters.', 'warn'); return; }
  const passwordHash = await hashPassword(data.password);
  const result = addEmployee(me, { ...data, passwordHash });
  if (!result.ok) { toast(result.error, 'error'); return; }
  closeModal();
  toast(`${result.user.name} was added to ${result.user.department}.`, 'success', 'Employee created');
  refreshApp();
});

onAction('emp.export', () => {
  const user = currentUser();
  const rows = visibleUsers(user);
  const csv = toCSV(
    ['Employee ID', 'Name', 'Email', 'Phone', 'Department', 'Position', 'Role', 'Status', 'Hire date', 'Hourly rate'],
    rows.map((u) => [u.employeeId, u.name, u.email, u.phone, u.department, u.title, u.role, u.status, u.hireDate, u.hourlyRate]),
  );
  downloadFile(`timecard-employees-${todayISO()}.csv`, csv, 'text/csv;charset=utf-8');
  toast('Employee directory exported.', 'success');
});

/* Leave actions */
onAction('leave.tab', (ds) => { state.leave.tab = ds.tab; refreshApp(); });
onAction('leave.filter', (ds) => { state.leave.status = ds.status; refreshApp(); });
onAction('leave.apply', () => {
  const user = currentUser();
  const modal = openModal({
    title: 'Request leave',
    subtitle: 'Your manager and HR are notified',
    body: `<form data-form="leave.apply" id="leaveForm">
      <div class="field"><label for="lvType">Leave type</label>
        <select class="select" id="lvType" name="type" required>
          ${LEAVE_TYPES.map((t) => {
            const b = leaveBalance(user, t.value);
            const suffix = t.noBalance ? 'no balance needed' : `${b.remaining} day${b.remaining === 1 ? '' : 's'} left`;
            return `<option value="${t.value}">${t.label} · ${suffix}</option>`;
          }).join('')}
        </select></div>
      <div class="form-grid">
        <div class="field"><label for="lvStart">From</label><input class="input" type="date" id="lvStart" name="startDate" min="${todayISO()}" value="${todayISO()}" required /></div>
        <div class="field"><label for="lvEnd">To</label><input class="input" type="date" id="lvEnd" name="endDate" min="${todayISO()}" value="${todayISO()}" required /></div>
      </div>
      <div class="field"><label for="lvReason" id="lvReasonLabel">Reason</label><textarea class="textarea" id="lvReason" name="reason" rows="3" placeholder="Optional but helpful for your approver"></textarea></div>
      <div class="leave-extras" id="lvExtras" style="display:none">
        <div class="field" style="margin:0"><label for="lvCert">Medical certificate / reference (optional)</label>
          <input class="input" id="lvCert" name="certificate" placeholder="e.g. Clinic note no. 4821 — Dr. Santos" />
          <span class="hint" id="lvCertHint"></span></div>
        <label class="check-row"><input type="checkbox" id="lvFit" name="fitToWork" />
          <span><strong>Fit to work</strong> — I'm cleared to return to duty and this request is the doctor's clearance for my return date.</span></label>
      </div>
      <div id="leaveSummary" class="callout">${ICONS.info}<span>Select dates to see how many days this request uses.</span></div>
    </form>`,
    footer: `<button class="btn" data-modal-close>Cancel</button>
      <button class="btn btn-primary" type="submit" form="leaveForm">Submit request</button>`,
  });
  const update = () => {
    const start = modal.querySelector('#lvStart').value;
    const end = modal.querySelector('#lvEnd').value;
    const type = modal.querySelector('#lvType').value;
    const meta = LEAVE_TYPES.find((t) => t.value === type) || {};
    const box = modal.querySelector('#leaveSummary');
    const extras = modal.querySelector('#lvExtras');
    const reasonLabel = modal.querySelector('#lvReasonLabel');
    const certHint = modal.querySelector('#lvCertHint');
    const medical = Boolean(meta.needsCertificate);
    extras.style.display = medical ? '' : 'none';
    reasonLabel.textContent = medical ? 'Describe the illness / medical reason *' : 'Reason';
    const reasonBox = modal.querySelector('#lvReason');
    reasonBox.placeholder = medical
      ? 'e.g. Flu with fever — doctor advised two days of rest'
      : 'Optional but helpful for your approver';
    reasonBox.required = medical;
    certHint.textContent = type === 'fit_to_work'
      ? 'Reference for the fit-to-work certificate issued by your doctor.'
      : 'Optional, but a certificate speeds up approval for absences over 2 days.';
    if (!start || !end || end < start) {
      box.className = 'callout amber';
      box.innerHTML = `${ICONS.alert}<span>The end date must be on or after the start date.</span>`;
      return;
    }
    const days = daysBetween(start, end).length;
    const b = leaveBalance(user, type);
    const over = !meta.noBalance && days > b.remaining;
    box.className = over ? 'callout amber' : 'callout';
    const label = meta.label || 'Leave';
    box.innerHTML = meta.noBalance
      ? `${ICONS.info}<span><strong>${esc(label)}</strong> · ${days} day${days === 1 ? '' : 's'} requested. This type does not draw from a leave balance, so HR reviews it on its own merits.</span>`
      : `${ICONS.info}<span><strong>${esc(label)}</strong> · ${days} day${days === 1 ? '' : 's'} requested · ${b.remaining} remaining.${over ? ' This exceeds your balance and will be rejected.' : ''}</span>`;
  };
  modal.querySelectorAll('input, select').forEach((i) => i.addEventListener('input', update));
  update();
});

onAction('form:leave.apply', (data) => {
  const user = currentUser();
  const result = requestLeave(user, data);
  if (!result.ok) { toast(result.error, 'error'); return; }
  closeModal();
  toast(`Request sent · ${result.entry.days} day(s) pending approval.`, 'success');
  refreshApp();
});

onAction('leave.decide', (ds) => {
  const me = currentUser();
  const entry = leaveAll().find((l) => l.id === ds.id);
  if (!entry) return;
  const approve = ds.status === 'approved';
  const modal = openModal({
    title: approve ? 'Approve leave request' : 'Decline leave request',
    subtitle: `${userById(entry.userId)?.name} · ${fmtDay(entry.startDate)} → ${fmtDay(entry.endDate)}`,
    body: `<p class="muted" style="font-size:13px">${esc(entry.reason || 'No reason provided')}</p>
      <div class="field mt-3"><label for="decideComment">Comment (optional)</label>
        <textarea class="textarea" id="decideComment" rows="2" placeholder="${approve ? 'Add a note for the employee' : 'Explain what needs to change'}"></textarea></div>`,
    footer: `<button class="btn" data-modal-close>Cancel</button>
      <button class="btn ${approve ? 'btn-primary' : 'btn-danger'}" id="decideConfirm">${approve ? 'Approve' : 'Decline'}</button>`,
  });
  modal.querySelector('#decideConfirm').addEventListener('click', () => {
    const comment = modal.querySelector('#decideComment').value;
    const result = decideLeave(me, ds.id, ds.status, comment);
    if (!result.ok) { toast(result.error, 'error'); return; }
    closeModal();
    toast(`Leave ${ds.status} and the employee notified.`, 'success');
    refreshApp();
  });
});

/* User actions */
onAction('users.search', (ds, input) => { state.users.q = input.value; state.users.page = 1; refreshApp(); });
onAction('users.page', (ds) => { state.users.page = Number(ds.page); refreshApp(); });
onAction('users.role', (ds, sel) => {
  const me = currentUser();
  const u = userById(ds.id);
  if (!u) return;
  updateEmployee(me, u.id, { role: sel.value });
  logAudit(me.id, 'user.role', `${u.name} → ${sel.value}`);
  save();
  toast(`${u.name} is now ${sel.value}.`, 'success', 'Role updated');
  refreshApp();
});
onAction('users.status', (ds) => {
  const me = currentUser();
  const u = userById(ds.id);
  if (!u) return;
  confirmDialog({
    title: ds.status === 'suspended' ? `Suspend ${u.name}?` : `Activate ${u.name}?`,
    message: 'This controls whether the account can sign in and record time.',
    confirmText: ds.status === 'suspended' ? 'Suspend' : 'Activate',
    danger: ds.status === 'suspended',
    onConfirm: () => {
      const result = setEmployeeStatus(me, u.id, ds.status);
      if (!result.ok) { toast(result.error, 'error'); return; }
      toast(`${u.name} is now ${ds.status}.`, 'success');
      refreshApp();
    },
  });
});
onAction('users.reset', (ds) => {
  const u = userById(ds.id);
  const modal = openModal({
    title: 'Reset password',
    subtitle: `Set a temporary password for ${u?.name || 'this user'}`,
    body: `<form data-form="users.reset" id="resetForm">
      <input type="hidden" name="id" value="${esc(ds.id)}" />
      <div class="field"><label for="newPw">New password</label>
        <input class="input" id="newPw" name="password" value="timecard123" minlength="8" required />
        <span class="hint">Minimum 8 characters. Share it securely — the user can change it later.</span></div>
    </form>`,
    footer: `<button class="btn" data-modal-close>Cancel</button>
      <button class="btn btn-primary" type="submit" form="resetForm">Update password</button>`,
  });
  return modal;
});
onAction('form:users.reset', async (data) => {
  const me = currentUser();
  const u = userById(data.id);
  if (!u) return;
  u.passwordHash = await hashPassword(data.password);
  logAudit(me.id, 'user.password.reset', `Password reset for ${u.name}`);
  save();
  closeModal();
  toast('Password updated.', 'success');
});

export function employeesMount() {}
export function leaveMount() {}
export function usersMount() {}

/* Auto-search on typing for the directory inputs */
document.addEventListener('input', (e) => {
  if (e.target.id === 'empSearch') {
    state.employees.q = e.target.value;
    state.employees.page = 1;
    const pos = e.target.selectionStart;
    refreshApp();
    setTimeout(() => {
      const input = document.getElementById('empSearch');
      if (input) { input.focus(); input.setSelectionRange(pos, pos); }
    }, 0);
  }
  if (e.target.id === 'userSearch') {
    state.users.q = e.target.value;
    state.users.page = 1;
    const pos = e.target.selectionStart;
    refreshApp();
    setTimeout(() => {
      const input = document.getElementById('userSearch');
      if (input) { input.focus(); input.setSelectionRange(pos, pos); }
    }, 0);
  }
});
