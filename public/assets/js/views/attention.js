/* ══════════════════════════════════════════════════════════════════════════
   Attention queue — everything that needs chasing, ranked
   ══════════════════════════════════════════════════════════════════════════ */

import { html, render, icon, skeleton, emptyState, toast, on, sheet, days } from '../core/ui.js';
import { api } from '../core/api.js';
import { store } from '../core/store.js';
import { setTitle } from '../app.js';
import { attentionRow } from './_components.js';

const GROUPS = [
  { id: 'critical', label: 'Critical',  hint: 'Far past the allowed time' },
  { id: 'overdue',  label: 'Overdue',   hint: 'Past the allowed time' },
  { id: 'stale',    label: 'No update', hint: 'Lodged somewhere and gone quiet' },
  { id: 'warn',     label: 'Due soon',  hint: 'Will be late within a day or two' },
  { id: 'hold',     label: 'On hold',   hint: 'Paused deliberately' }
];

export async function renderAttention(root, params, query) {
  setTitle('Needs attention');
  render(root, skeleton(6));

  const data = await api.dashboard();
  const all = data.attention || [];

  let filter = query.risk || 'all';

  function paint() {
    const list = filter === 'all' ? all : all.filter(a => a.risk === filter);
    const counts = {};
    GROUPS.forEach(g => { counts[g.id] = all.filter(a => a.risk === g.id).length; });

    const grouped = {};
    list.forEach(a => { (grouped[a.risk] = grouped[a.risk] || []).push(a); });

    render(root, html`
      <div class="col gap-4">

        <div class="filter-bar">
          <button class="pill-btn ${filter === 'all' ? 'on' : ''}" data-f="all">
            All ${all.length}
          </button>
          ${GROUPS.filter(g => counts[g.id]).map(g => html`
            <button class="pill-btn ${filter === g.id ? 'on' : ''}" data-f="${g.id}">
              ${g.label} ${counts[g.id]}
            </button>`)}
          <span class="grow"></span>
          <button class="btn btn-ghost btn-sm" data-act="refresh">${icon('refresh', 15)} Refresh</button>
        </div>

        ${!list.length
          ? emptyState('check-circle', 'Nothing in this list',
              filter === 'all'
                ? 'Every live file is inside its allowed time.'
                : 'Try another filter above.')
          : GROUPS.filter(g => grouped[g.id] && grouped[g.id].length).map(g => html`
              <section class="card flush">
                <div class="card-head">
                  <i class="chip-dot" style="background:var(--risk-${g.id});width:9px;height:9px;border-radius:99px"></i>
                  <div class="grow">
                    <h3>${g.label}</h3>
                    <div class="tiny dim">${g.hint}</div>
                  </div>
                  <span class="board-count">${grouped[g.id].length}</span>
                </div>
                <div>
                  ${grouped[g.id].map((a, i) => html`
                    <div style="position:relative">
                      ${attentionRow(a, i + 1)}
                      ${store.isManager() && store.flag('feature.nudge', true) ? html`
                        <button class="btn btn-ghost btn-sm btn-icon"
                                style="position:absolute;right:var(--sp-4);top:50%;transform:translateY(-50%)"
                                data-nudge="${a.fileId}" data-staff="${a.assignedTo}"
                                data-ref="${a.refNo}" title="Nudge ${a.assignedTo}">
                          ${icon('megaphone', 16)}
                        </button>` : ''}
                    </div>`)}
                </div>
              </section>`)}
      </div>`);
  }

  paint();

  on(root, 'click', '[data-f]', (e, el) => {
    e.preventDefault();
    filter = el.dataset.f;
    paint();
  });

  on(root, 'click', '[data-act="refresh"]', async () => {
    render(root, skeleton(6));
    const fresh = await api.dashboard();
    all.length = 0;
    (fresh.attention || []).forEach(a => all.push(a));
    paint();
    toast('Refreshed.', 'ok', 1800);
  });

  on(root, 'click', '[data-nudge]', async (e, el) => {
    e.preventDefault();
    e.stopPropagation();
    await nudgeDialog(el.dataset.nudge, el.dataset.staff, el.dataset.ref);
  });
}

export async function nudgeDialog(fileId, staffId, refNo) {
  const presets = [
    'Please update the status of this file today.',
    'Has the office given any response yet? Please check and update.',
    'Please visit the office and find out where this has reached.',
    'This is now holding up the client. Please prioritise it.'
  ];

  let message = '';

  const result = await sheet({
    title: `Nudge ${staffId}`,
    subtitle: refNo ? `About ${refNo}` : '',
    body: html`
      <p class="muted small mb-4">
        ${staffId} gets a notification on their phone straight away, and it is recorded against the file.
      </p>
      <div class="col gap-2 mb-4">
        ${presets.map(p => html`
          <button class="btn btn-sm" style="justify-content:flex-start;text-align:left;height:auto;padding:10px 14px"
                  data-preset="${p}">${p}</button>`)}
      </div>
      <div class="field">
        <label for="nudge-msg">Message</label>
        <textarea id="nudge-msg" placeholder="Write your own…"></textarea>
      </div>`,
    actions: [
      { label: 'Cancel', value: null },
      {
        label: 'Send nudge', value: 'send', kind: 'btn-primary',
        // Capture the text BEFORE the sheet is torn down.
        onClick(rootEl) { message = rootEl.querySelector('#nudge-msg').value.trim(); }
      }
    ],
    onMount(rootEl) {
      rootEl.addEventListener('click', (e) => {
        const b = e.target.closest('[data-preset]');
        if (b) rootEl.querySelector('#nudge-msg').value = b.dataset.preset;
      });
    }
  });

  if (result !== 'send') return false;

  try {
    await api.nudge({ fileId, staffId, message });
    toast(`Nudge sent to ${staffId}.`, 'ok');
    return true;
  } catch (e) {
    toast(e.message, 'err');
    return false;
  }
}

export { days };
