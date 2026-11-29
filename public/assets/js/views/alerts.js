/* ══════════════════════════════════════════════════════════════════════════
   Alerts — everything the system has flagged
   ══════════════════════════════════════════════════════════════════════════ */

import { html, render, icon, skeleton, emptyState, toast, on, timeAgo, sheet } from '../core/ui.js';
import { api } from '../core/api.js';
import { store } from '../core/store.js';
import { setTitle, setBadge, refreshAlerts } from '../app.js';
import * as push from '../core/push.js';
import * as router from '../core/router.js';

const KIND_META = {
  no_update:      { icon: 'clock',        label: 'No update' },
  stage_overdue:  { icon: 'alert',        label: 'Overdue' },
  stage_critical: { icon: 'alert-circle', label: 'Critical' },
  stage_blocked:  { icon: 'lock',         label: 'Blocked' },
  file_idle:      { icon: 'pause_circle', label: 'Gone quiet' },
  sequence_gap:   { icon: 'split',        label: 'Step skipped' },
  target_missed:  { icon: 'flag',         label: 'Past promise' },
  nudge:          { icon: 'megaphone',    label: 'Nudge' },
  daily_brief:    { icon: 'sun',          label: 'Daily brief' },
  eod_no_update:  { icon: 'moon',         label: 'End of day' },
  file_completed: { icon: 'check-circle', label: 'Completed' },
  file_created:   { icon: 'plus',         label: 'New file' },
  reassigned:     { icon: 'user-check',   label: 'Assigned' },
  test:           { icon: 'bell',         label: 'Test' }
};

export async function renderAlerts(root) {
  setTitle('Alerts', html`
    <button class="btn btn-ghost btn-sm" data-act="read-all">${icon('check', 15)}<span class="desktop-only"> Mark all read</span></button>`);

  render(root, skeleton(5));

  let showResolved = false;
  let data = await api.alerts({ limit: 150 });

  async function load() {
    data = await api.alerts({ limit: 150, includeResolved: showResolved });
    store.set({ alerts: { list: data.alerts || [], unread: data.unread || 0 } });
    setBadge('alerts', data.unread || 0);
    paint();
  }

  function paint() {
    const alerts = data.alerts || [];
    const pushState = store.get('pushState');

    render(root, html`
      <div class="col gap-4">

        ${pushState !== 'subscribed' ? pushPrompt(pushState) : ''}

        <div class="filter-bar">
          <span class="chip ${data.unread ? 'critical' : 'ok'}">
            ${data.unread} unread
          </span>
          <span class="grow"></span>
          <button class="pill-btn ${showResolved ? 'on' : ''}" data-act="toggle-resolved">
            Show handled
          </button>
        </div>

        ${alerts.length
          ? html`<div class="col gap-2">
              ${alerts.map(a => alertCard(a))}
            </div>`
          : emptyState('inbox', 'No alerts',
              'When a file goes past its allowed days, or sits at an office with no update, it appears here — and on your phone.')}
      </div>`);
  }

  function alertCard(a) {
    const meta = KIND_META[a.kind] || { icon: 'bell', label: a.kind };
    const unread = ['new', 'sent'].includes(a.status);
    const resolved = ['resolved', 'dismissed'].includes(a.status);

    return html`
      <div class="alert-item ${unread ? 'unread' : ''}" data-sev="${a.severity}"
           style="${resolved ? 'opacity:.6' : ''}">
        <div class="alert-icon">${icon(meta.icon, 18)}</div>
        <div style="min-width:0">
          <div class="row between gap-2 wrap">
            <span class="chip tiny">${meta.label}</span>
            <span class="tiny dim">${timeAgo(a.ts)}${a.repeatCount ? ` · repeated ${a.repeatCount}×` : ''}</span>
          </div>
          <div class="alert-title mt-2">${a.title}</div>
          <div class="alert-body">${a.body}</div>
          <div class="row gap-2 mt-3 wrap">
            ${a.fileId ? html`
              <a class="btn btn-sm" href="${a.deeplink || '#/file/' + a.fileId}" data-read="${a.alertId}">
                ${icon('files', 14)} Open file
              </a>` : ''}
            ${!resolved ? html`
              <button class="btn btn-ghost btn-sm" data-resolve="${a.alertId}">
                ${icon('check', 14)} Handled
              </button>
              <button class="btn btn-ghost btn-sm" data-snooze="${a.alertId}">
                ${icon('clock', 14)} Snooze
              </button>` : html`<span class="chip ok">Handled</span>`}
          </div>
        </div>
      </div>`;
  }

  paint();

  on(root, 'click', '[data-resolve]', async (e, el) => {
    el.disabled = true;
    try {
      await api.alertAction({ alertId: el.dataset.resolve, action: 'resolve' });
      await load();
    } catch (err) { toast(err.message, 'err'); el.disabled = false; }
  });

  on(root, 'click', '[data-snooze]', async (e, el) => {
    const hours = await sheet({
      title: 'Snooze this alert',
      body: html`<p class="muted small mb-4">It will stay quiet until then, unless things get worse.</p>
        <div class="col gap-2">
          ${[[4, '4 hours'], [24, 'Tomorrow'], [72, '3 days'], [168, 'Next week']].map(([h, label]) =>
            html`<button class="btn" data-h="${h}">${label}</button>`)}
        </div>`,
      actions: [{ label: 'Cancel', value: null }],
      onMount(r, close) {
        r.addEventListener('click', (ev) => {
          const b = ev.target.closest('[data-h]');
          if (b) close(Number(b.dataset.h));
        });
      }
    });
    if (!hours) return;
    try {
      await api.alertAction({ alertId: el.dataset.snooze, action: 'snooze', hours });
      toast('Snoozed.', 'ok');
      await load();
    } catch (err) { toast(err.message, 'err'); }
  });

  on(root, 'click', '[data-read]', async (e, el) => {
    try { await api.alertAction({ alertId: el.dataset.read, action: 'read' }); } catch { /* best effort */ }
  });

  on(root, 'click', '[data-act="toggle-resolved"]', async () => {
    showResolved = !showResolved;
    render(root, skeleton(5));
    await load();
  });

  on(root, 'click', '[data-act="enable-push"]', async (e, el) => {
    el.disabled = true;
    el.innerHTML = '<span class="spinner"></span> Turning on…';
    try {
      await push.enable();
      await push.sendTest();
      toast('Notifications are on for this device.', 'ok');
      await push.refreshStatus();
      paint();
    } catch (err) {
      toast(err.message, 'err', 8000);
      el.disabled = false;
      el.textContent = 'Turn on notifications';
    }
  });

  const topbar = document.querySelector('#topbar-actions');
  if (topbar) {
    topbar.onclick = async (e) => {
      if (!e.target.closest('[data-act="read-all"]')) return;
      const ids = (data.alerts || [])
        .filter(a => ['new', 'sent'].includes(a.status))
        .map(a => a.alertId);
      if (!ids.length) return toast('Nothing unread.', '', 1600);
      try {
        await api.alertAction({ alertIds: ids, action: 'read' });
        await load();
        toast('All marked read.', 'ok');
      } catch (err) { toast(err.message, 'err'); }
    };
  }

  await push.refreshStatus();
  paint();
  refreshAlerts();
}

function pushPrompt(state) {
  if (state === 'unsupported') {
    const cap = push.support();
    return html`
      <div class="banner warn">${icon('bell-off', 18)}
        <div>
          <strong>Phone alerts are not available in this browser</strong>
          <div class="small mt-2">${cap.message}</div>
        </div>
      </div>`;
  }
  if (state === 'denied') {
    return html`
      <div class="banner danger">${icon('bell-off', 18)}
        <div>
          <strong>Notifications are blocked</strong>
          <div class="small mt-2">
            Allow notifications for this site in your browser or phone settings, then reload this page.
          </div>
        </div>
      </div>`;
  }
  return html`
    <div class="banner">${icon('bell', 18)}
      <div class="grow">
        <strong>Get these on your phone</strong>
        <div class="small mt-2">
          Be told the moment a file stalls, instead of finding out days later.
        </div>
        <button class="btn btn-primary btn-sm mt-3" data-act="enable-push">Turn on notifications</button>
      </div>
    </div>`;
}

export { router };
