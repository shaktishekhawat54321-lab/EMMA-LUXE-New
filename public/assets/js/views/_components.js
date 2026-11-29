/* ══════════════════════════════════════════════════════════════════════════
   Shared view components
   ══════════════════════════════════════════════════════════════════════════ */

import { html, icon, riskChip, avatar, days, timeAgo, fmtDate, STAGE_LABEL, colourFor } from '../core/ui.js';
import { store } from '../core/store.js';

/* ───────────────────────── Stat tiles ───────────────────────── */

export function statTiles(stats, { compact = false } = {}) {
  const s = stats || {};
  const tiles = [
    { k: 'active',   label: 'Live files',   value: s.active || 0,   colour: 'var(--accent-500)',    go: '#/files' },
    { k: 'overdue',  label: 'Overdue',      value: s.overdue || 0,  colour: 'var(--risk-overdue)',  go: '#/attention', alarm: (s.overdue || 0) > 0 },
    { k: 'noUpdate', label: 'No update',    value: s.noUpdate || 0, colour: 'var(--risk-stale)',    go: '#/attention',
      sub: 'sitting at an office' },
    { k: 'dueToday', label: 'Due today',    value: s.dueToday || 0, colour: 'var(--risk-warn)',     go: '#/attention' },
    { k: 'atGovt',   label: 'At govt. office', value: s.atGovt || 0, colour: '#dc2626',             go: '#/board' },
    { k: 'completedThisMonth', label: 'Done this month', value: s.completedThisMonth || 0, colour: 'var(--risk-ok)',
      go: '#/files?status=completed' }
  ];
  const shown = compact ? tiles.slice(0, 4) : tiles;

  return html`<div class="tiles">
    ${shown.map(t => html`
      <a class="tile ${t.alarm ? 'alarm' : ''}" style="--tile-c:${t.colour}" href="${t.go}">
        <div class="tile-v" style="${t.alarm ? '' : `color:${t.colour}`}">${t.value}</div>
        <div class="tile-l">${t.label}</div>
        ${t.sub ? html`<div class="tile-sub">${t.sub}</div>` : ''}
      </a>`)}
  </div>`;
}

/* ───────────────────────── File card ───────────────────────── */

export function fileCard(f, { showAssignee = true } = {}) {
  const office = store.office(f.currentOffice);
  return html`
    <a class="file-card" data-risk="${f.risk}" href="#/file/${f.fileId}">
      <div class="row between gap-2">
        <span class="file-ref">${f.refNo}</span>
        <div class="row gap-2">
          ${f.priority === 'Urgent' || f.priority === 'High'
            ? html`<span class="chip ${f.priority === 'Urgent' ? 'critical' : 'warn'}">${f.priority}</span>` : ''}
          ${riskChip(f.risk)}
        </div>
      </div>

      <div class="file-title clamp2">${f.title}</div>

      <div class="stage-line">
        <i class="office-dot" style="--dot-c:${office ? office.colour : '#64748b'}"></i>
        <span class="grow truncate">${f.currentStage || '—'}</span>
        <span class="tiny dim nowrap">${f.currentOfficeShort || f.currentOfficeName || ''}</span>
      </div>

      <div class="progress"><i style="width:${f.progressPct || 0}%"></i></div>

      <div class="file-meta">
        <span class="chip" style="background:color-mix(in srgb, ${f.typeColour} 14%, transparent); color:${f.typeColour}">
          ${f.typeShort || f.typeName}
        </span>
        ${f.clientName ? html`<span class="tiny dim truncate">${f.clientName}</span>` : ''}
        <span class="grow"></span>
        ${showAssignee ? avatar(f.assignedTo, colourFor(f.assignedTo), 'sm') : ''}
      </div>
    </a>`;
}

/* ───────────────────────── Attention row ───────────────────────── */

export function attentionRow(item, rank) {
  const reason = (item.reasons && item.reasons[0]) || '';
  return html`
    <a class="attn-item" data-risk="${item.risk}" href="#/file/${item.fileId}">
      <span class="attn-rank">${rank}</span>
      <div class="grow" style="min-width:0">
        <div class="row gap-2 wrap">
          <span class="file-ref">${item.refNo}</span>
          <span class="truncate semi">${item.title}</span>
        </div>
        <div class="row gap-2 mt-2 wrap">
          <span class="chip ${item.risk}"><i class="chip-dot"></i>${reason || item.stageName}</span>
          <span class="tiny dim truncate">${item.stageName} · ${item.officeShort || item.officeName}</span>
        </div>
      </div>
      <div class="col gap-1 shrink0" style="align-items:flex-end">
        ${avatar(item.assignedTo, colourFor(item.assignedTo), 'sm')}
        <span class="tiny dim nowrap">${days(item.elapsed)}</span>
      </div>
    </a>`;
}

/* ───────────────────────── Office board column ───────────────────────── */

export function boardColumn(col, { limit = 0 } = {}) {
  const files = limit ? col.files.slice(0, limit) : col.files;
  return html`
    <section class="board-col" style="--col-c:${col.colour}">
      <header class="board-head">
        <i class="office-dot" style="--dot-c:${col.colour}"></i>
        <div class="grow" style="min-width:0">
          <div class="semi truncate">${col.name}</div>
          <div class="tiny dim">
            ${col.kind === 'govt' ? 'Government office' : col.kind === 'party' ? 'With a party' : col.kind === 'internal' ? 'In-house' : 'External'}
            ${col.oldestDays ? ` · oldest ${days(col.oldestDays)}` : ''}
          </div>
        </div>
        <span class="board-count">${col.count}</span>
      </header>
      <div class="board-body">
        ${files.map(f => html`
          <a class="board-card" data-risk="${f.risk}" href="#/file/${f.fileId}">
            <div class="row between gap-2">
              <span class="file-ref">${f.refNo}</span>
              <span class="day-badge ${f.risk === 'critical' || f.risk === 'overdue' ? 'hot' : f.risk === 'warn' || f.risk === 'stale' ? 'warm' : ''}">
                ${Math.round(f.days)}d
              </span>
            </div>
            <div class="small semi clamp2">${f.title}</div>
            <div class="row gap-2 tiny dim">
              <span class="truncate grow">${f.stageName}</span>
              ${f.ackNo ? html`<span class="mono">#${f.ackNo}</span>` : ''}
            </div>
            <div class="row gap-2">
              ${avatar(f.assignedTo, colourFor(f.assignedTo), 'sm')}
              <span class="tiny dim truncate grow">${f.clientName || ''}</span>
              ${f.stageStatus === 'submitted'
                ? html`<span class="chip tiny" style="padding:1px 6px">lodged</span>` : ''}
            </div>
          </a>`)}
        ${limit && col.files.length > limit
          ? html`<a class="btn btn-ghost btn-sm btn-block" href="#/board">
                   +${col.files.length - limit} more ${icon('chevronRight', 13)}</a>` : ''}
      </div>
    </section>`;
}

/* ───────────────────────── Activity feed ───────────────────────── */

const ACTION_LABEL = {
  file_created: 'opened a file',
  file_updated: 'updated',
  file_completed: 'completed',
  file_deleted: 'deleted a file',
  stage_in_progress: 'started',
  stage_submitted: 'lodged at office',
  stage_completed: 'completed a stage',
  stage_blocked: 'flagged a block',
  stage_skipped: 'skipped a stage',
  stage_pending: 'reopened',
  stage_added: 'added a stage',
  stage_removed: 'removed a stage',
  comment: 'commented',
  nudge_sent: 'nudged',
  sign_in: 'signed in',
  pin_changed: 'changed PIN',
  pin_reset: 'reset a PIN',
  staff_added: 'added staff',
  staff_updated: 'updated staff',
  settings_changed: 'changed settings',
  workflow_edited: 'edited a workflow',
  worktype_created: 'created a work type',
  worktype_updated: 'updated a work type',
  reassigned: 'reassigned'
};

export function activityList(items, { showFile = true } = {}) {
  if (!items || !items.length) {
    return html`<p class="muted small center-text" style="padding:var(--sp-5) 0">No activity yet.</p>`;
  }
  return html`<div>
    ${items.map(a => html`
      <div class="act-item ${/stage_|file_completed/.test(a.action) ? 'hl' : ''}">
        <i class="act-dot"></i>
        <div style="min-width:0">
          <div class="small">
            <span class="semi">${a.actorName || a.actorId}</span>
            <span class="muted"> ${ACTION_LABEL[a.action] || a.action.replace(/_/g, ' ')}</span>
            ${showFile && a.fileRef ? html` <a href="#/file/${a.fileId}" class="mono tiny">${a.fileRef}</a>` : ''}
          </div>
          ${a.note ? html`<div class="tiny dim clamp2">${a.note}</div>` : ''}
          <div class="tiny dim">${timeAgo(a.ts)}</div>
        </div>
      </div>`)}
  </div>`;
}

/* ───────────────────────── Workload table ───────────────────────── */

export function workloadTable(rows) {
  if (!rows || !rows.length) return html`<p class="muted small">No staff yet.</p>`;
  return html`
    <div class="table-wrap">
      <table class="table">
        <thead><tr>
          <th>Staff</th><th class="right">Live</th><th class="right">Overdue</th>
          <th class="right">No update</th><th class="right">Done 30d</th>
          <th class="right">On time</th><th>Today</th>
        </tr></thead>
        <tbody>
          ${rows.map(w => html`
            <tr>
              <td>
                <div class="row gap-2">
                  ${avatar(w.name, w.colour, 'sm')}
                  <div style="min-width:0">
                    <div class="semi truncate">${w.name}</div>
                    <div class="tiny dim">${w.staffId}</div>
                  </div>
                </div>
              </td>
              <td class="right semi">${w.active}</td>
              <td class="right">${w.overdue
                ? html`<span class="chip overdue">${w.overdue}</span>` : html`<span class="dim">0</span>`}</td>
              <td class="right">${w.stale
                ? html`<span class="chip stale">${w.stale}</span>` : html`<span class="dim">0</span>`}</td>
              <td class="right">${w.completed30}</td>
              <td class="right">${w.onTimePct === null
                ? html`<span class="dim">—</span>`
                : html`<span class="chip ${w.onTimePct >= 80 ? 'ok' : w.onTimePct >= 55 ? 'warn' : 'critical'}">${w.onTimePct}%</span>`}</td>
              <td>${w.touchedToday
                ? html`<span class="chip ok">${icon('check', 11)} active</span>`
                : html`<span class="chip warn">no update</span>`}</td>
            </tr>`)}
        </tbody>
      </table>
    </div>`;
}

/* ───────────────────────── Misc ───────────────────────── */

export function stageStatusChip(status) {
  const map = {
    pending: '', in_progress: 'accent', submitted: 'warn',
    completed: 'ok', blocked: 'critical', skipped: 'hold', awaiting: 'warn'
  };
  return html`<span class="chip ${map[status] || ''}">${STAGE_LABEL[status] || status}</span>`;
}

export function slaBar(elapsed, sla) {
  const pct = Math.min(100, (elapsed / Math.max(1, sla)) * 100);
  const colour = pct >= 100 ? 'var(--risk-critical)'
               : pct >= 70 ? 'var(--risk-warn)'
               : 'var(--risk-ok)';
  return html`<div class="sla-bar"><i style="width:${pct}%;background:${colour}"></i></div>`;
}

export function sectionHead(title, action) {
  return html`<div class="row between mb-3">
    <h3>${title}</h3>
    ${action || ''}
  </div>`;
}

export function typeMixBars(mix) {
  if (!mix || !mix.length) return html`<p class="muted small">Nothing live.</p>`;
  const max = Math.max(...mix.map(m => m.count), 1);
  return html`<div class="bar-chart">
    ${mix.map(m => html`
      <a class="bar-row" href="#/files?typeId=${m.typeId}">
        <span class="truncate small">${m.short || m.name}</span>
        <div class="bar-track">
          <div class="bar-fill" style="width:${(m.count / max) * 100}%;background:${m.colour}"></div>
        </div>
        <span class="small semi nowrap">${m.count}${m.overdue ? html` <span style="color:var(--risk-overdue)">· ${m.overdue} late</span>` : ''}</span>
      </a>`)}
  </div>`;
}

export { days, timeAgo, fmtDate };
