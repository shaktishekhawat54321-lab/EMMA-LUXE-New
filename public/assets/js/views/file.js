/* ══════════════════════════════════════════════════════════════════════════
   File detail — the journey of one file from intake to handover
   ══════════════════════════════════════════════════════════════════════════ */

import {
  html, render, icon, skeleton, toast, on, $, sheet, confirmSheet,
  fmtDate, fmtDateTime, timeAgo, days, avatar, colourFor, riskChip,
  money, formData, STAGE_LABEL
} from '../core/ui.js';
import { api } from '../core/api.js';
import { store } from '../core/store.js';
import { setTitle } from '../app.js';
import * as router from '../core/router.js';
import { activityList, stageStatusChip, slaBar } from './_components.js';
import { nudgeDialog } from './attention.js';

let current = null;   // { file, stages, activity, comments, alerts }

export async function renderFile(root, params) {
  const fileId = params.id;
  setTitle('File');
  render(root, skeleton(7));

  current = await api.file(fileId);
  paint(root);
  wire(root, fileId);
}

async function reload(root, fileId) {
  current = await api.file(fileId);
  paint(root);
}

/* ───────────────────────── Render ───────────────────────── */

function paint(root) {
  const { file: f, stages, activity, comments, alerts } = current;
  const isManager = store.isManager();
  const office = store.office(f.currentOffice);

  setTitle(f.refNo, html`
    ${isManager && store.flag('feature.nudge', true) && f.status === 'active' ? html`
      <button class="btn btn-ghost btn-sm" data-act="nudge" title="Nudge ${f.assignedTo}">
        ${icon('megaphone', 16)}<span class="desktop-only"> Nudge</span>
      </button>` : ''}
    <button class="btn btn-ghost btn-sm btn-icon" data-act="more" aria-label="More actions">
      ${icon('menu', 17)}
    </button>`);

  const openAlerts = (alerts || []).filter(a => ['new', 'sent', 'read'].includes(a.status));
  const currentStage = stages.find(s => !['completed', 'skipped'].includes(s.status));

  render(root, html`
    <div class="col gap-4" style="max-width:1100px">

      <a class="btn btn-ghost btn-sm" href="#/files" style="align-self:flex-start">
        ${icon('arrowLeft', 15)} All files
      </a>

      <!-- Header -->
      <section class="card" style="border-left:4px solid ${riskColour(f.risk)}">
        <div class="row between wrap gap-4">
          <div class="grow" style="min-width:240px">
            <div class="row gap-2 wrap">
              <span class="file-ref">${f.refNo}</span>
              <span class="chip" style="background:color-mix(in srgb, ${f.typeColour} 14%, transparent);color:${f.typeColour}">
                ${f.typeName}
              </span>
              ${f.status !== 'active' ? html`<span class="chip hold">${statusLabel(f.status)}</span>` : ''}
              ${f.priority !== 'Normal'
                ? html`<span class="chip ${f.priority === 'Urgent' ? 'critical' : 'warn'}">${f.priority}</span>` : ''}
            </div>
            <h2 class="mt-2">${f.title}</h2>
            <div class="row gap-3 mt-3 wrap small muted">
              ${f.clientName ? html`<span class="meta-item">${icon('user', 14)} ${f.clientName}</span>` : ''}
              ${f.dagNo ? html`<span class="meta-item">${icon('map-pin', 14)} Dag ${f.dagNo}</span>` : ''}
              ${f.pattaNo ? html`<span class="meta-item">${icon('file-text', 14)} Patta ${f.pattaNo}</span>` : ''}
              ${f.village ? html`<span class="meta-item">${f.village}${f.mouza ? ', ' + f.mouza : ''}</span>` : ''}
            </div>
          </div>

          <div class="col gap-2" style="min-width:190px">
            <div class="row gap-2">
              ${avatar(f.assignedTo, colourFor(f.assignedTo))}
              <div style="min-width:0">
                <div class="tiny dim">Handled by</div>
                <div class="semi truncate">${f.assignedTo}</div>
              </div>
            </div>
            <div class="mt-2">
              <div class="row between tiny dim mb-2">
                <span>Progress</span><span>${f.progressPct}%</span>
              </div>
              <div class="progress"><i style="width:${f.progressPct}%"></i></div>
            </div>
          </div>
        </div>

        ${f.holdReason ? html`
          <div class="banner warn mt-4">${icon('pause_circle', 17)}
            <div><strong>On hold</strong><div class="small mt-2">${f.holdReason}</div></div>
          </div>` : ''}
      </section>

      <!-- Where it is right now -->
      ${currentStage && f.status === 'active' ? html`
        <section class="card" style="background:var(--surface-2)">
          <div class="row between wrap gap-4">
            <div class="grow" style="min-width:200px">
              <div class="upper dim">Right now</div>
              <div class="row gap-2 mt-2">
                <i class="office-dot" style="--dot-c:${office ? office.colour : '#64748b'};width:12px;height:12px"></i>
                <span class="big semi">${f.currentOfficeName}</span>
              </div>
              <div class="muted small mt-2">
                Stage ${f.currentSeq} of ${stages.length} — ${f.currentStage}
              </div>
              <div class="row gap-2 mt-3 wrap">
                ${riskChip(f.risk)}
                ${stageStatusChip(currentStage.status)}
                ${currentStage.ackNo ? html`<span class="chip mono">Ack ${currentStage.ackNo}</span>` : ''}
              </div>
            </div>
            <div class="col gap-2" style="min-width:170px">
              <div class="tiny dim">Here since</div>
              <div class="semi">${currentStage.startedAt ? fmtDate(currentStage.submittedAt || currentStage.startedAt) : '—'}
                <span class="muted small">· ${days(elapsedOf(currentStage))}</span></div>
              ${slaBar(elapsedOf(currentStage), currentStage.slaDays)}
              <div class="tiny dim">Allowed ${days(currentStage.slaDays)}
                ${currentStage.dueAt ? `· due ${fmtDate(currentStage.dueAt)}` : ''}</div>
              <button class="btn btn-primary mt-2" data-stage="${currentStage.stageUid}">
                ${icon('refresh', 16)} Update this stage
              </button>
            </div>
          </div>
        </section>` : ''}

      <!-- Open alerts on this file -->
      ${openAlerts.length ? html`
        <section class="col gap-2">
          ${openAlerts.slice(0, 3).map(a => html`
            <div class="alert-item" data-sev="${a.severity}">
              <div class="alert-icon">${icon(alertIcon(a.kind), 18)}</div>
              <div style="min-width:0">
                <div class="alert-title">${a.title}</div>
                <div class="alert-body">${a.body}</div>
                <div class="row gap-2 mt-2">
                  <button class="btn btn-sm btn-ghost" data-resolve="${a.alertId}">
                    ${icon('check', 14)} Mark handled
                  </button>
                  <span class="tiny dim">${timeAgo(a.ts)}</span>
                </div>
              </div>
            </div>`)}
        </section>` : ''}

      <!-- The journey -->
      ${store.flag('feature.timeline', true) ? html`
      <section class="card">
        <div class="row between mb-4 wrap gap-3">
          <div>
            <h3>File journey</h3>
            <div class="tiny dim">Every step, who holds it, and how long it has taken</div>
          </div>
          ${store.isManager() ? html`
            <button class="btn btn-sm" data-act="add-stage">${icon('plus', 15)} Add a step</button>` : ''}
        </div>
        <div class="journey">
          ${stages.map(s => journeyStep(s, f))}
        </div>
      </section>` : ''}

      <div class="grid-2">
        <!-- Particulars -->
        <section class="card">
          <div class="row between mb-3">
            <h3>Particulars</h3>
            <button class="btn btn-ghost btn-sm" data-act="edit">${icon('edit', 14)} Edit</button>
          </div>
          <dl class="kv">
            ${row('Client', f.clientName)}
            ${row('Other party', f.counterparty)}
            ${row('Co-Pattadars', f.copattadars)}
            ${row('Patta no.', f.pattaNo)}
            ${row('Patta type', f.pattaType)}
            ${row('Dag no.', f.dagNo)}
            ${row('Land class', f.landClass)}
            ${row('Area', areaText(f.area))}
            ${row('Village', f.village)}
            ${row('Mouza', f.mouza)}
            ${row('Circle', f.circle)}
            ${row('District', f.district)}
            ${row('Opened', fmtDate(f.createdAt) + ' by ' + f.createdBy)}
            ${row('Promised by', f.targetDate ? fmtDate(f.targetDate) : '')}
            ${f.completedAt ? row('Completed', fmtDate(f.completedAt)) : ''}
            ${store.flag('feature.fees', true) && f.feeQuoted
              ? row('Fee', `${money(f.feeReceived)} received of ${money(f.feeQuoted)}`) : ''}
            ${row('Tags', f.tags)}
          </dl>
          ${f.notes ? html`
            <div class="jremark mt-4"><strong>Notes</strong><div class="mt-2">${f.notes}</div></div>` : ''}
        </section>

        <!-- Comments -->
        ${store.flag('feature.comments', true) ? html`
        <section class="card">
          <h3 class="mb-3">Notes &amp; discussion</h3>
          <div id="comments" style="max-height:340px;overflow-y:auto">
            ${comments.length
              ? comments.map(c => html`
                  <div class="comment">
                    ${avatar(c.staffName, colourFor(c.staffId), 'sm')}
                    <div style="min-width:0">
                      <div class="row gap-2">
                        <span class="small semi">${c.staffName}</span>
                        <span class="tiny dim">${timeAgo(c.ts)}</span>
                      </div>
                      <div class="comment-bubble mt-2">${c.body}</div>
                    </div>
                  </div>`)
              : html`<p class="muted small center-text" style="padding:var(--sp-5) 0">
                       Nothing written yet. Use this for anything the next person should know.
                     </p>`}
          </div>
          <form id="comment-form" class="row gap-2 mt-3">
            <input type="text" id="comment-input" placeholder="Add a note…" autocomplete="off" class="grow">
            <button type="submit" class="btn btn-primary btn-icon" aria-label="Send">${icon('send', 17)}</button>
          </form>
        </section>` : ''}
      </div>

      <!-- Audit -->
      ${store.flag('feature.audit', true) ? html`
      <section class="card">
        <h3 class="mb-3">History</h3>
        ${activityList(activity, { showFile: false })}
      </section>` : ''}
    </div>`);
}

function journeyStep(s, f) {
  const done = s.status === 'completed';
  const skipped = s.status === 'skipped';
  const isCurrent = !done && !skipped && s.seq === f.currentSeq;
  const elapsed = elapsedOf(s);
  const late = isCurrent && elapsed > s.slaDays;
  const cls = [
    done ? 'done' : skipped ? 'skipped' : isCurrent ? 'current' : 'pending',
    late ? 'late' : '',
    s.status === 'blocked' ? 'blocked' : ''
  ].filter(Boolean).join(' ');

  return html`
    <div class="jstep ${cls}" id="stage-${s.stageUid}">
      <div class="jnode">
        ${done ? icon('check', 18) : skipped ? icon('minus', 16) : s.seq}
      </div>
      <div class="jbody">
        <div class="row between gap-2 wrap">
          <div class="grow" style="min-width:0">
            <div class="jname">${s.stageName}</div>
            <div class="jmeta">
              <span class="chip" style="background:color-mix(in srgb, ${s.officeColour} 14%, transparent);color:${s.officeColour}">
                <i class="chip-dot"></i>${s.officeName}
              </span>
              ${stageStatusChip(s.status)}
              ${s.mandatory ? html`<span class="flag-btn on" title="Required — the file cannot close while this is open">REQUIRED</span>` : ''}
              ${s.blocksNext ? html`<span class="flag-btn gate" title="Gate — the next step cannot start until this one closes">GATE</span>` : ''}
              ${s.requiresAck ? html`<span class="flag-btn ack" title="An office acknowledgement number is required">ACK</span>` : ''}
              ${s.ackNo ? html`<span class="chip mono">#${s.ackNo}</span>` : ''}
            </div>
          </div>
          ${f.status === 'active' && !done && !skipped
            ? html`<button class="btn btn-sm ${isCurrent ? 'btn-primary' : ''}" data-stage="${s.stageUid}">
                     ${isCurrent ? 'Update' : 'Open'}
                   </button>`
            : html`<button class="btn btn-ghost btn-sm" data-stage="${s.stageUid}">${icon('eye', 15)}</button>`}
        </div>

        ${done ? html`
          <div class="tiny dim mt-2">
            Completed ${fmtDate(s.completedAt)} by ${s.completedBy}
            ${s.startedAt ? ` · took ${days(elapsed)} (allowed ${s.slaDays})` : ''}
          </div>`
          : skipped ? html`
          <div class="tiny dim mt-2">Skipped ${fmtDate(s.completedAt)} by ${s.completedBy}</div>`
          : isCurrent ? html`
          <div class="mt-2">
            ${slaBar(elapsed, s.slaDays)}
            <div class="tiny ${late ? '' : 'dim'} mt-2"
                 style="${late ? 'color:var(--risk-critical);font-weight:600' : ''}">
              ${s.startedAt
                ? `${days(elapsed)} here · allowed ${days(s.slaDays)}${late ? ` · ${days(elapsed - s.slaDays)} over` : ''}`
                : `Not started · allowed ${days(s.slaDays)}`}
              ${s.nudgeCount ? ` · nudged ${s.nudgeCount}×` : ''}
            </div>
          </div>`
          : html`<div class="tiny dim mt-2">Allowed ${days(s.slaDays)}</div>`}

        ${s.hint && !done ? html`<div class="jhint">${s.hint}</div>` : ''}
        ${s.remarks ? html`<div class="jremark">${s.remarks}</div>` : ''}
      </div>
    </div>`;
}

/* ───────────────────────── Interaction ───────────────────────── */

function wire(root, fileId) {
  on(root, 'click', '[data-stage]', async (e, el) => {
    e.preventDefault();
    const stage = current.stages.find(s => s.stageUid === el.dataset.stage);
    if (stage) await stageDialog(root, fileId, stage);
  });

  on(root, 'click', '[data-resolve]', async (e, el) => {
    el.disabled = true;
    try {
      await api.alertAction({ alertId: el.dataset.resolve, action: 'resolve' });
      toast('Marked as handled.', 'ok');
      await reload(root, fileId);
      wire(root, fileId);
    } catch (err) { toast(err.message, 'err'); el.disabled = false; }
  });

  on(root, 'submit', '#comment-form', async (e) => {
    e.preventDefault();
    const input = $('#comment-input', root);
    const body = input.value.trim();
    if (!body) return;
    input.value = '';
    try {
      await api.addComment({ fileId, body });
      await reload(root, fileId);
      wire(root, fileId);
    } catch (err) {
      if (err.code === 'QUEUED') toast(err.message, 'warn');
      else { toast(err.message, 'err'); input.value = body; }
    }
  });

  on(root, 'click', '[data-act="edit"]', () => editDialog(root, fileId));
  on(root, 'click', '[data-act="add-stage"]', () => addStageDialog(root, fileId));

  const topbar = document.querySelector('#topbar-actions');
  if (topbar) {
    topbar.onclick = async (e) => {
      const more = e.target.closest('[data-act="more"]');
      const nudge = e.target.closest('[data-act="nudge"]');
      if (nudge) {
        await nudgeDialog(fileId, current.file.assignedTo, current.file.refNo);
      } else if (more) {
        await moreMenu(root, fileId);
      }
    };
  }
}

/* ───────────────────────── Stage update ───────────────────────── */

const TRANSITIONS = [
  { to: 'in_progress', label: 'Working on it', help: 'You are actively doing this now', icon: 'play' },
  { to: 'submitted',   label: 'Lodged at the office', help: 'Handed over — the clock on them starts now', icon: 'send' },
  { to: 'completed',   label: 'Done', help: 'Finished and verified', icon: 'check' },
  { to: 'blocked',     label: 'Stuck', help: 'Cannot move — tell the Admin why', icon: 'alert' },
  { to: 'skipped',     label: 'Not applicable', help: 'Skip this step for this file', icon: 'minus' }
];

async function stageDialog(root, fileId, stage, prefill = {}) {
  const f = current.file;
  const readOnly = f.status !== 'active';
  const elapsed = elapsedOf(stage);
  let chosen = prefill.status || (stage.status === 'pending' ? 'in_progress' : stage.status);

  const options = TRANSITIONS.filter(t => {
    if (t.to === 'skipped' && stage.mandatory && !store.isAdmin()) return false;
    if (t.to === 'skipped' && !store.flag('rules.allow_skip', true) && !store.isAdmin()) return false;
    return true;
  });

  const result = await sheet({
    title: stage.stageName,
    subtitle: `Step ${stage.seq} · ${stage.officeName}`,
    body: html`
      ${stage.hint ? html`<div class="banner mb-4">${icon('info', 17)}<span>${stage.hint}</span></div>` : ''}

      <div class="row between small muted mb-4">
        <span>Allowed ${days(stage.slaDays)}</span>
        <span style="${elapsed > stage.slaDays ? 'color:var(--risk-critical);font-weight:600' : ''}">
          ${stage.startedAt ? `${days(elapsed)} so far` : 'Not started'}
        </span>
      </div>
      ${stage.startedAt ? slaBar(elapsed, stage.slaDays) : ''}

      ${readOnly ? html`
        <div class="banner warn mt-4">${icon('lock', 17)}
          <span>This file is ${statusLabel(f.status).toLowerCase()}, so stages cannot be changed.</span>
        </div>` : html`

        <div class="label mt-5 mb-2">What is the position?</div>
        <div class="col gap-2" id="status-opts">
          ${options.map(t => html`
            <button type="button" class="btn" data-to="${t.to}"
                    style="justify-content:flex-start;text-align:left;height:auto;padding:11px 14px;
                           ${chosen === t.to ? 'border-color:var(--accent-500);background:var(--accent-50);' : ''}">
              <span style="color:${chosen === t.to ? 'var(--accent-600)' : 'var(--text-3)'}">${icon(t.icon, 17)}</span>
              <span class="grow">
                <span class="semi" style="display:block">${t.label}</span>
                <span class="tiny dim">${t.help}</span>
              </span>
              ${chosen === t.to ? icon('check', 17) : ''}
            </button>`)}
        </div>

        <div class="field mt-4" id="ack-field">
          <label for="ackNo">
            Office acknowledgement / receipt / case number
            ${stage.requiresAck ? html`<span style="color:var(--risk-critical)">*</span>` : ''}
          </label>
          <input type="text" id="ackNo" name="ackNo" value="${stage.ackNo || ''}"
                 placeholder="${stage.requiresAck ? 'Required before lodging' : 'If the office gave one'}">
          <span class="help">
            This is your proof the file was actually submitted — and what you quote when you chase it.
          </span>
        </div>

        <div class="field mt-4">
          <label for="remarks">Remark</label>
          <textarea id="remarks" name="remarks"
                    placeholder="What happened? Who did you speak to? What did they say?">${stage.remarks || ''}</textarea>
        </div>

        <details class="mt-4">
          <summary class="small muted pointer">More</summary>
          <div class="field mt-3">
            <label for="docUrl">Link to a scan or photo</label>
            <input type="text" id="docUrl" name="docUrl" value="${stage.docUrl || ''}"
                   placeholder="Paste a Google Drive link">
          </div>
          ${store.isManager() ? html`
            <div class="field mt-3">
              <label for="slaDays">Allowed days for this step</label>
              <input type="number" id="slaDays" name="slaDays" min="1" max="365" value="${stage.slaDays}">
            </div>` : ''}
        </details>`}`,
    actions: readOnly
      ? [{ label: 'Close', value: null }]
      : [
          { label: 'Cancel', value: null },
          { label: 'Save update', value: 'save', kind: 'btn-primary', keepOpen: true }
        ],
    onMount(rootEl, close) {
      const optsHost = rootEl.querySelector('#status-opts');
      if (optsHost) {
        optsHost.addEventListener('click', (e) => {
          const b = e.target.closest('[data-to]');
          if (!b) return;
          chosen = b.dataset.to;
          optsHost.querySelectorAll('[data-to]').forEach(x => {
            const on = x.dataset.to === chosen;
            x.style.borderColor = on ? 'var(--accent-500)' : '';
            x.style.background = on ? 'var(--accent-50)' : '';
          });
        });
      }

      const saveBtn = rootEl.querySelector('[data-sheet-act]:last-child');
      if (!saveBtn || readOnly) return;

      saveBtn.addEventListener('click', async () => {
        const payload = {
          stageUid: stage.stageUid,
          status: chosen,
          ackNo: rootEl.querySelector('#ackNo')?.value.trim() || '',
          remarks: rootEl.querySelector('#remarks')?.value.trim() || '',
          docUrl: rootEl.querySelector('#docUrl')?.value.trim() || ''
        };
        const slaInput = rootEl.querySelector('#slaDays');
        if (slaInput) payload.slaDays = Number(slaInput.value) || stage.slaDays;

        saveBtn.disabled = true;
        saveBtn.innerHTML = '<span class="spinner"></span> Saving…';

        try {
          const r = await api.updateStage(payload);
          close('saved');
          toast(
            chosen === 'completed'
              ? (r.nextStage && r.nextStage !== 'Completed'
                  ? `Done. Next: ${r.nextStage}`
                  : 'File complete.')
              : 'Stage updated.',
            'ok'
          );
          await reload(root, fileId);
          wire(root, fileId);
        } catch (err) {
          saveBtn.disabled = false;
          saveBtn.textContent = 'Save update';
          if (err.code === 'QUEUED') {
            close('queued');
            toast(err.message, 'warn', 6000);
            return;
          }
          if (err.code === 'SEQUENCE_BLOCKED') {
            close(null);
            return blockedDialog(root, fileId, err);
          }
          showInlineError(rootEl, err.message);
        }
      });
    }
  });

  return result;
}

function showInlineError(rootEl, message) {
  const body = rootEl.querySelector('.sheet-body');
  let box = rootEl.querySelector('#inline-err');
  if (!box) {
    box = document.createElement('div');
    box.id = 'inline-err';
    box.className = 'banner danger mb-4';
    body.prepend(box);
  }
  box.innerHTML = '';
  render(box, html`${icon('alert-circle', 18)}<span>${message}</span>`);
  body.scrollTo({ top: 0, behavior: 'smooth' });
}

/**
 * The sequence gate fired. Explain it plainly and offer to jump straight to
 * the step that is actually holding the file up.
 */
async function blockedDialog(root, fileId, err) {
  const d = err.detail || {};
  const go = await sheet({
    title: 'An earlier step is still open',
    body: html`
      <div class="banner warn">${icon('lock', 18)}
        <div>
          <strong>${err.message}</strong>
          <div class="small mt-2">
            This is the rule that stops a file moving on while something required is
            still pending. Close that step first, or ask your Admin to switch the
            rule off in Settings → Workflow rules.
          </div>
        </div>
      </div>`,
    actions: [
      { label: 'Cancel', value: null },
      d.blockerUid
        ? { label: 'Open that step', value: d.blockerUid, kind: 'btn-primary' }
        : { label: 'OK', value: null, kind: 'btn-primary' }
    ]
  });

  if (!go) return;
  const stage = current.stages.find(s => s.stageUid === go);
  if (stage) {
    document.getElementById('stage-' + go)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    await stageDialog(root, fileId, stage);
  }
}

/* ───────────────────────── Edit & admin actions ───────────────────────── */

async function editDialog(root, fileId) {
  const f = current.file;
  const { landClasses, pattaTypes, priorities } = store.get('catalogue');
  let staff = [];
  if (store.isManager()) { try { staff = await api.staff(); } catch { /* offline */ } }

  const res = await sheet({
    title: 'Edit file',
    wide: true,
    body: html`
      <form id="edit-form" class="col gap-4">
        <div class="field">
          <label for="e-title">Title</label>
          <input type="text" name="title" id="e-title" value="${f.title}">
        </div>
        <div class="grid-2">
          <div class="field"><label>Client</label>
            <input type="text" name="clientName" value="${f.clientName}"></div>
          <div class="field"><label>Other party</label>
            <input type="text" name="counterparty" value="${f.counterparty}"></div>
        </div>
        <div class="field"><label>Co-Pattadars</label>
          <input type="text" name="copattadars" value="${f.copattadars}"></div>
        <div class="grid-3">
          <div class="field"><label>Patta no.</label>
            <input type="text" name="pattaNo" value="${f.pattaNo}"></div>
          <div class="field"><label>Dag no.</label>
            <input type="text" name="dagNo" value="${f.dagNo}"></div>
          <div class="field"><label>Patta type</label>
            <select name="pattaType">
              <option value="">—</option>
              ${pattaTypes.map(p => html`<option ${p === f.pattaType ? 'selected' : ''}>${p}</option>`)}
            </select></div>
        </div>
        <div class="grid-2">
          <div class="field"><label>Land class</label>
            <select name="landClass">
              <option value="">—</option>
              ${landClasses.map(c => html`<option ${c === f.landClass ? 'selected' : ''}>${c}</option>`)}
            </select></div>
          <div class="field"><label>Area (bigha / katha / lecha)</label>
            <div class="row gap-2">
              <input type="number" name="areaBigha" step="0.01" min="0" value="${f.area.bigha || ''}">
              <input type="number" name="areaKatha" step="0.01" min="0" value="${f.area.katha || ''}">
              <input type="number" name="areaLecha" step="0.01" min="0" value="${f.area.lecha || ''}">
            </div></div>
        </div>
        <div class="grid-2">
          <div class="field"><label>Village</label><input type="text" name="village" value="${f.village}"></div>
          <div class="field"><label>Mouza</label><input type="text" name="mouza" value="${f.mouza}"></div>
        </div>
        <div class="grid-2">
          <div class="field"><label>Circle</label><input type="text" name="circle" value="${f.circle}"></div>
          <div class="field"><label>District</label><input type="text" name="district" value="${f.district}"></div>
        </div>
        <div class="grid-2">
          <div class="field"><label>Priority</label>
            <select name="priority">
              ${priorities.map(p => html`<option ${p === f.priority ? 'selected' : ''}>${p}</option>`)}
            </select></div>
          <div class="field"><label>Promised by</label>
            <input type="date" name="targetDate" value="${(f.targetDate || '').slice(0, 10)}"></div>
        </div>
        ${staff.length ? html`
          <div class="field"><label>Assigned to</label>
            <select name="assignedTo">
              ${staff.filter(s => s.status !== 'inactive').map(s => html`
                <option value="${s.staffId}" ${s.staffId === f.assignedTo ? 'selected' : ''}>
                  ${s.name} (${s.staffId})
                </option>`)}
            </select></div>` : ''}
        ${store.flag('feature.fees', true) ? html`
          <div class="grid-2">
            <div class="field"><label>Fee quoted (₹)</label>
              <input type="number" name="feeQuoted" min="0" value="${f.feeQuoted || ''}"></div>
            <div class="field"><label>Fee received (₹)</label>
              <input type="number" name="feeReceived" min="0" value="${f.feeReceived || ''}"></div>
          </div>` : ''}
        <div class="field"><label>Tags</label>
          <input type="text" name="tags" value="${f.tags}" placeholder="Comma separated"></div>
        <div class="field"><label>Notes</label>
          <textarea name="notes">${f.notes}</textarea></div>
      </form>`,
    actions: [
      { label: 'Cancel', value: null },
      { label: 'Save changes', value: 'save', kind: 'btn-primary', keepOpen: true }
    ],
    onMount(rootEl, close) {
      const btn = rootEl.querySelector('[data-sheet-act]:last-child');
      btn.addEventListener('click', async () => {
        const payload = formData(rootEl.querySelector('#edit-form'));
        payload.fileId = fileId;
        btn.disabled = true;
        btn.innerHTML = '<span class="spinner"></span> Saving…';
        try {
          await api.updateFile(payload);
          close('saved');
          toast('File updated.', 'ok');
          await reload(root, fileId);
          wire(root, fileId);
        } catch (e) {
          btn.disabled = false;
          btn.textContent = 'Save changes';
          if (e.code === 'QUEUED') { close('queued'); toast(e.message, 'warn'); return; }
          showInlineError(rootEl, e.message);
        }
      });
    }
  });
  return res;
}

async function addStageDialog(root, fileId) {
  const { offices } = store.get('catalogue');
  const stages = current.stages;

  const res = await sheet({
    title: 'Add a step to this file',
    subtitle: 'Only this file is affected — the template is untouched.',
    body: html`
      <form id="add-stage" class="col gap-4">
        <div class="field"><label>Step name</label>
          <input type="text" name="stageName" required placeholder="e.g. Collect certified copy"></div>
        <div class="field"><label>Who will hold the file?</label>
          <select name="officeId">
            ${offices.map(o => html`<option value="${o.id}">${o.name}</option>`)}
          </select></div>
        <div class="grid-2">
          <div class="field"><label>Insert after</label>
            <select name="afterSeq">
              <option value="0">Beginning</option>
              ${stages.map(s => html`<option value="${s.seq}" ${s.seq === stages.length ? 'selected' : ''}>
                ${s.seq}. ${s.stageName}</option>`)}
            </select></div>
          <div class="field"><label>Allowed days</label>
            <input type="number" name="slaDays" min="1" max="365" value="3"></div>
        </div>
        <div class="col gap-2">
          <label class="switch"><input type="checkbox" name="mandatory" checked>
            <span class="switch-track"></span><span class="small">Required — the file cannot close without it</span></label>
          <label class="switch"><input type="checkbox" name="blocksNext">
            <span class="switch-track"></span><span class="small">Gate — the next step cannot start until this closes</span></label>
          <label class="switch"><input type="checkbox" name="requiresAck">
            <span class="switch-track"></span><span class="small">Require an acknowledgement number</span></label>
        </div>
      </form>`,
    actions: [
      { label: 'Cancel', value: null },
      { label: 'Add step', value: 'add', kind: 'btn-primary', keepOpen: true }
    ],
    onMount(rootEl, close) {
      const btn = rootEl.querySelector('[data-sheet-act]:last-child');
      btn.addEventListener('click', async () => {
        const p = formData(rootEl.querySelector('#add-stage'));
        if (!p.stageName || !p.stageName.trim()) return showInlineError(rootEl, 'Give the step a name.');
        p.fileId = fileId;
        btn.disabled = true;
        try {
          await api.addStage(p);
          close('added');
          toast('Step added.', 'ok');
          await reload(root, fileId);
          wire(root, fileId);
        } catch (e) {
          btn.disabled = false;
          showInlineError(rootEl, e.message);
        }
      });
    }
  });
  return res;
}

async function moreMenu(root, fileId) {
  const f = current.file;
  const isManager = store.isManager();
  const isAdmin = store.isAdmin();

  const items = [
    { id: 'edit', label: 'Edit particulars', icon: 'edit' },
    ...(isManager && f.status === 'active'
      ? [{ id: 'hold', label: 'Put on hold', icon: 'pause' }] : []),
    ...(isManager && f.status === 'on_hold'
      ? [{ id: 'resume', label: 'Resume the file', icon: 'play' }] : []),
    ...(isManager && f.status !== 'completed'
      ? [{ id: 'complete', label: 'Mark the whole file complete', icon: 'check-circle' }] : []),
    ...(isManager && f.status !== 'cancelled'
      ? [{ id: 'cancel', label: 'Cancel this file', icon: 'x' }] : []),
    ...(isAdmin ? [{ id: 'delete', label: 'Delete permanently', icon: 'trash', danger: true }] : [])
  ];

  const choice = await sheet({
    title: f.refNo,
    subtitle: f.title,
    body: html`<div class="col gap-1">
      ${items.map(i => html`
        <button class="nav-item" data-pick="${i.id}" ${i.danger ? 'style="color:var(--risk-critical)"' : ''}>
          ${icon(i.icon, 18)}<span class="grow">${i.label}</span>
        </button>`)}
    </div>`,
    actions: [],
    onMount(rootEl, close) {
      rootEl.addEventListener('click', (e) => {
        const b = e.target.closest('[data-pick]');
        if (b) close(b.dataset.pick);
      });
    }
  });

  if (!choice) return;

  if (choice === 'edit') return editDialog(root, fileId);

  if (choice === 'hold') {
    let reason = '';
    const ok = await sheet({
      title: 'Put this file on hold',
      body: html`
        <p class="muted small mb-4">Alerts stop while a file is on hold. Say why, so nobody wonders later.</p>
        <div class="field"><label>Reason</label>
          <textarea id="hold-reason" placeholder="Waiting for the client to arrange funds…"></textarea></div>`,
      actions: [
        { label: 'Cancel', value: false },
        { label: 'Put on hold', value: true, kind: 'btn-primary',
          onClick(r) { reason = r.querySelector('#hold-reason').value.trim(); } }
      ]
    });
    if (!ok) return;
    if (!reason) return toast('A reason is required.', 'warn');
    return applyUpdate(root, fileId, { status: 'on_hold', holdReason: reason }, 'File is on hold.');
  }

  if (choice === 'resume') {
    return applyUpdate(root, fileId, { status: 'active', holdReason: '' }, 'File resumed.');
  }

  if (choice === 'complete') {
    const ok = await confirmSheet('Mark the file complete?',
      'Every required step must already be closed. The client and the Admin are notified.',
      { confirmLabel: 'Mark complete' });
    if (!ok) return;
    return applyUpdate(root, fileId, { status: 'completed' }, 'File completed.');
  }

  if (choice === 'cancel') {
    const ok = await confirmSheet('Cancel this file?',
      'It stops appearing in live lists and no more alerts are raised. The record is kept.',
      { danger: true, confirmLabel: 'Cancel the file' });
    if (!ok) return;
    return applyUpdate(root, fileId, { status: 'cancelled' }, 'File cancelled.');
  }

  if (choice === 'delete') {
    const ok = await confirmSheet('Delete permanently?',
      `${f.refNo} and all of its stages, notes and history will be erased. This cannot be undone.`,
      { danger: true, confirmLabel: 'Delete for ever' });
    if (!ok) return;
    try {
      await api.deleteFile(fileId);
      toast('File deleted.', 'ok');
      router.navigate('/files');
    } catch (e) { toast(e.message, 'err'); }
  }
}

async function applyUpdate(root, fileId, patch, successMsg) {
  try {
    await api.updateFile({ fileId, ...patch });
    toast(successMsg, 'ok');
    await reload(root, fileId);
    wire(root, fileId);
  } catch (e) {
    toast(e.message, 'err', 6000);
  }
}

/* ───────────────────────── Helpers ───────────────────────── */

function elapsedOf(stage) {
  const from = stage.submittedAt || stage.startedAt;
  if (!from) return 0;
  const end = stage.completedAt ? new Date(stage.completedAt) : new Date();
  return Math.max(0, (end - new Date(from)) / 86400000);
}

function row(label, value) {
  if (!value) return '';
  return html`<dt>${label}</dt><dd>${value}</dd>`;
}

function areaText(a) {
  if (!a) return '';
  const parts = [];
  if (a.bigha) parts.push(`${a.bigha} bigha`);
  if (a.katha) parts.push(`${a.katha} katha`);
  if (a.lecha) parts.push(`${a.lecha} lecha`);
  return parts.join(' ');
}

function statusLabel(s) {
  return { active: 'Live', on_hold: 'On hold', completed: 'Completed', cancelled: 'Cancelled' }[s] || s;
}

function riskColour(r) {
  return {
    critical: 'var(--risk-critical)', overdue: 'var(--risk-overdue)',
    stale: 'var(--risk-stale)', warn: 'var(--risk-warn)',
    hold: 'var(--risk-hold)', ok: 'var(--risk-ok)'
  }[r] || 'var(--border)';
}

function alertIcon(kind) {
  return {
    no_update: 'clock', stage_overdue: 'alert', stage_critical: 'alert-circle',
    stage_blocked: 'lock', file_idle: 'pause_circle', sequence_gap: 'split',
    nudge: 'megaphone', target_missed: 'flag', file_completed: 'check-circle'
  }[kind] || 'bell';
}

export { fmtDateTime, STAGE_LABEL };
