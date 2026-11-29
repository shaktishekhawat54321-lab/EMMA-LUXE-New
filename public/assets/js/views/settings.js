/* ══════════════════════════════════════════════════════════════════════════
   Settings — appearance, alerts, rules, features, workflows, offices
   ══════════════════════════════════════════════════════════════════════════ */

import {
  html, render, icon, skeleton, toast, on, $, $$, sheet, confirmSheet,
  formData, avatar, emptyState, fmtDate
} from '../core/ui.js';
import { api, outbox, flushOutbox, session } from '../core/api.js';
import { store } from '../core/store.js';
import * as theme from '../core/theme.js';
import * as push from '../core/push.js';
import { setTitle, doLogout } from '../app.js';
import { renderChangePin } from './login.js';

const LOCAL_TABS = ['Profile', 'Appearance'];
const ADMIN_ONLY_TABS = ['Workflows', 'Offices', 'Holidays'];
const SERVER_GROUP_ORDER = ['Notifications', 'Escalation', 'Workflow rules', 'Features', 'Organisation', 'Security'];

export async function renderSettings(root, params, query) {
  setTitle('Settings');
  render(root, skeleton(6));

  const isAdmin = store.isAdmin();
  let data = null;

  try {
    data = await api.settings();
  } catch (e) {
    data = { groups: {}, canEdit: false, workTypes: [], offices: [], templates: [], holidays: [] };
    toast('Could not load settings from the server — showing what is available offline.', 'warn', 5000);
  }

  const serverGroups = Object.keys(data.groups || {})
    .filter(g => g !== 'Appearance' && g !== '_hidden')
    .sort((a, b) => {
      const ia = SERVER_GROUP_ORDER.indexOf(a), ib = SERVER_GROUP_ORDER.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });

  const tabs = [
    ...LOCAL_TABS,
    ...(isAdmin ? serverGroups : ['Notifications']),
    ...(isAdmin ? ADMIN_ONLY_TABS : []),
    'Diagnostics'
  ];

  let tab = tabs.includes(query.tab) ? query.tab : tabs[0];
  const pending = {};   // key → value, saved in one go

  function paint() {
    render(root, html`
      <div class="col gap-4" style="max-width:980px">
        <div class="scroll-x">
          ${tabs.map(t => html`<button class="pill-btn ${tab === t ? 'on' : ''}" data-tab="${t}">${t}</button>`)}
        </div>
        <div id="settings-body"></div>
      </div>`);
    paintBody();
  }

  function paintBody() {
    const host = $('#settings-body', root);
    if (tab === 'Profile') return render(host, profilePanel());
    if (tab === 'Appearance') return render(host, appearancePanel());
    if (tab === 'Workflows') return render(host, workflowsPanel(data));
    if (tab === 'Offices') return render(host, officesPanel(data));
    if (tab === 'Holidays') return render(host, holidaysPanel(data));
    if (tab === 'Diagnostics') return renderDiagnostics(host);
    return render(host, serverPanel(tab));
  }

  /* ───────────────── Profile ───────────────── */

  function profilePanel() {
    const u = store.get('user') || {};
    const pushState = store.get('pushState');
    return html`
      <div class="col gap-4">
        <section class="card">
          <div class="row gap-4 mb-4">
            ${avatar(u.name, u.colour, 'lg')}
            <div class="grow">
              <h3>${u.name}</h3>
              <div class="small muted">${u.staffId} · ${({ admin: 'Admin', manager: 'Manager', staff: 'Staff' })[u.role]}</div>
              ${u.designation ? html`<div class="tiny dim">${u.designation}</div>` : ''}
            </div>
          </div>

          <form id="profile-form" class="col gap-4">
            <div class="grid-2">
              <div class="field"><label>Phone</label>
                <input type="tel" name="phone" value="${u.phone || ''}" inputmode="tel"></div>
              <div class="field"><label>Email</label>
                <input type="email" name="email" value="${u.email || ''}"></div>
            </div>
            <button type="submit" class="btn btn-primary" style="align-self:flex-start">Save my details</button>
          </form>
        </section>

        <section class="card">
          <h3 class="mb-3">Phone notifications</h3>
          ${pushPanel(pushState)}
        </section>

        <section class="card">
          <h3 class="mb-3">Security</h3>
          <div class="setting-row">
            <div class="grow">
              <div class="semi">PIN</div>
              <div class="small muted">Change the PIN you use to sign in.</div>
            </div>
            <div class="setting-ctl">
              <button class="btn" data-act="change-pin">${icon('key', 15)} Change PIN</button>
            </div>
          </div>
          <div class="setting-row">
            <div class="grow">
              <div class="semi">Sign out</div>
              <div class="small muted">Ends this session on this device only.</div>
            </div>
            <div class="setting-ctl">
              <button class="btn btn-danger" data-act="logout">${icon('logout', 15)} Sign out</button>
            </div>
          </div>
        </section>

        <section class="card">
          <h3 class="mb-3">Install on your phone</h3>
          <p class="muted small">
            ${push.isStandalone()
              ? 'Bhumi Track is installed on this device. Alerts and offline mode work fully here.'
              : push.isIOS()
                ? 'Tap the Share button in Safari, then “Add to Home Screen”. On iPhone, notifications only work from the installed app.'
                : 'Open your browser menu and choose “Install app” or “Add to Home screen” to get a shortcut and full notifications.'}
          </p>
        </section>
      </div>`;
  }

  function pushPanel(state) {
    if (state === 'subscribed') {
      return html`
        <div class="banner">${icon('check-circle', 18)}
          <div class="grow">
            <strong>Alerts are on for this device</strong>
            <div class="small mt-2">You will be told when a file stalls, even with the app closed.</div>
            <div class="row gap-2 mt-3">
              <button class="btn btn-sm" data-act="test-push">${icon('bell', 14)} Send a test</button>
              <button class="btn btn-sm btn-ghost" data-act="disable-push">Turn off on this device</button>
            </div>
          </div>
        </div>`;
    }
    if (state === 'unsupported') {
      const cap = push.support();
      return html`<div class="banner warn">${icon('bell-off', 18)}
        <div><strong>Not available here</strong><div class="small mt-2">${cap.message}</div></div></div>`;
    }
    if (state === 'denied') {
      return html`<div class="banner danger">${icon('bell-off', 18)}
        <div><strong>Blocked</strong>
          <div class="small mt-2">Allow notifications for this site in your browser settings, then reload.</div>
        </div></div>`;
    }
    return html`
      <div class="banner">${icon('bell', 18)}
        <div class="grow">
          <strong>Not turned on yet</strong>
          <div class="small mt-2">Without this you will only see alerts when you open the app.</div>
          <button class="btn btn-primary btn-sm mt-3" data-act="enable-push">Turn on notifications</button>
        </div>
      </div>`;
  }

  /* ───────────────── Appearance ───────────────── */

  function appearancePanel() {
    const t = theme.get();
    const allowed = store.flag('theme.allow_user_override', true) || isAdmin;

    return html`
      <div class="col gap-4">
        ${!allowed ? html`
          <div class="banner warn">${icon('lock', 17)}
            <span>Your Admin has fixed the appearance for everyone.</span></div>` : ''}

        <section class="card">
          <h3 class="mb-4">Theme</h3>

          <div class="setting-row">
            <div class="grow">
              <div class="semi">Light or dark</div>
              <div class="small muted">“Auto” follows your phone's own setting.</div>
            </div>
            <div class="setting-ctl">
              <div class="seg">
                ${[['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) =>
                  html`<button class="${t.mode === v ? 'on' : ''}" data-theme-mode="${v}" ${allowed ? '' : 'disabled'}>${l}</button>`)}
              </div>
            </div>
          </div>

          <div class="setting-row">
            <div class="grow">
              <div class="semi">Accent colour</div>
              <div class="small muted">Used for buttons, highlights and the app icon tint.</div>
            </div>
          </div>
          <div class="swatches mb-4">
            ${theme.ACCENTS.map(a => html`
              <button class="swatch ${t.accent === a.id ? 'on' : ''}" style="background:${a.hex}"
                      data-accent="${a.id}" title="${a.name}" aria-label="${a.name}" ${allowed ? '' : 'disabled'}></button>`)}
          </div>

          <div class="setting-row">
            <div class="grow">
              <div class="semi">Spacing</div>
              <div class="small muted">Compact fits more on screen — useful on a small phone.</div>
            </div>
            <div class="setting-ctl">
              <div class="seg">
                ${[['comfortable', 'Comfortable'], ['compact', 'Compact']].map(([v, l]) =>
                  html`<button class="${t.density === v ? 'on' : ''}" data-density="${v}" ${allowed ? '' : 'disabled'}>${l}</button>`)}
              </div>
            </div>
          </div>

          <div class="setting-row">
            <div class="grow">
              <div class="semi">Text size</div>
              <div class="small muted">Currently ${t.fontScale}%</div>
            </div>
            <div class="setting-ctl" style="min-width:180px">
              <input type="range" id="font-scale" min="85" max="130" step="5" value="${t.fontScale}"
                     style="width:100%" ${allowed ? '' : 'disabled'}>
            </div>
          </div>

          <div class="setting-row">
            <div class="grow">
              <div class="semi">High contrast</div>
              <div class="small muted">Stronger borders and darker text — easier in bright sunlight.</div>
            </div>
            <div class="setting-ctl">
              <label class="switch">
                <input type="checkbox" data-contrast ${t.contrast === 'high' ? 'checked' : ''} ${allowed ? '' : 'disabled'}>
                <span class="switch-track"></span>
              </label>
            </div>
          </div>

          <div class="setting-row">
            <div class="grow">
              <div class="semi">Reduce motion</div>
              <div class="small muted">Turns off animations.</div>
            </div>
            <div class="setting-ctl">
              <label class="switch">
                <input type="checkbox" data-motion ${t.motion === 'off' ? 'checked' : ''} ${allowed ? '' : 'disabled'}>
                <span class="switch-track"></span>
              </label>
            </div>
          </div>

          <div class="row gap-2 mt-4">
            <button class="btn btn-sm" data-act="reset-theme">Reset to default</button>
          </div>
        </section>

        ${isAdmin ? html`
          <section class="card">
            <h3 class="mb-2">Defaults for everyone</h3>
            <p class="muted small mb-4">
              New devices start with these. Each person can then choose their own, unless you switch that off.
            </p>
            ${(data.groups['Appearance'] || []).map(settingRow)}
            <div class="row gap-2 mt-4">
              <button class="btn btn-primary" data-act="save-settings">Save defaults</button>
            </div>
          </section>` : ''}
      </div>`;
  }

  /* ───────────────── Generic server settings ───────────────── */

  function serverPanel(group) {
    const rows = data.groups[group] || [];
    if (!rows.length) return emptyState('settings', 'Nothing here', '');

    const intro = {
      Escalation: 'These numbers decide when the system decides a file is stuck. The no-update threshold is the one that catches a file sitting at an office with nothing coming back.',
      Notifications: 'Who is told, through which channel, and when the phone should stay quiet.',
      'Workflow rules': 'The guard-rails. Leave the sequence rule on if you want it to be impossible to skip a required step.',
      Features: 'Switch parts of the app on or off for everyone. Hidden features disappear from the menu entirely.',
      Organisation: 'Your business details, shown in the app and on exports.',
      Security: 'Sign-in and session rules.'
    }[group];

    return html`
      <section class="card">
        ${intro ? html`<p class="muted small mb-4">${intro}</p>` : ''}
        ${rows.map(settingRow)}
        ${data.canEdit ? html`
          <div class="sticky-actions">
            <button class="btn" data-act="discard">Discard</button>
            <button class="btn btn-primary" data-act="save-settings">Save changes</button>
          </div>`
          : html`<div class="banner mt-4">${icon('lock', 17)}
                   <span>Only an Admin can change these.</span></div>`}
      </section>`;
  }

  function settingRow(s) {
    const disabled = !data.canEdit ? 'disabled' : '';
    const val = pending[s.key] !== undefined ? pending[s.key] : s.value;

    let control;
    if (s.type === 'bool') {
      const on = val === true || String(val).toLowerCase() === 'true';
      control = html`<label class="switch">
        <input type="checkbox" data-skey="${s.key}" ${on ? 'checked' : ''} ${disabled}>
        <span class="switch-track"></span></label>`;
    } else if (s.type === 'select') {
      control = html`<select data-skey="${s.key}" ${disabled}>
        ${s.options.map(o => html`<option value="${o}" ${String(val) === o ? 'selected' : ''}>${o}</option>`)}
      </select>`;
    } else if (s.type === 'number') {
      control = html`<input type="number" data-skey="${s.key}" value="${val}" step="any" ${disabled}>`;
    } else if (s.type === 'secret') {
      control = html`<input type="password" data-skey="${s.key}" value="${val}"
                            placeholder="not set" autocomplete="off" ${disabled}>`;
    } else {
      control = html`<input type="text" data-skey="${s.key}" value="${val}" ${disabled}>`;
    }

    return html`
      <div class="setting-row">
        <div class="grow">
          <div class="semi">${s.label}</div>
          ${s.help ? html`<div class="small muted">${s.help}</div>` : ''}
        </div>
        <div class="setting-ctl">${control}</div>
      </div>`;
  }

  /* ───────────────── Workflows ───────────────── */

  function workflowsPanel(d) {
    return html`
      <div class="col gap-4">
        <div class="banner">${icon('info', 18)}
          <div>
            <strong>This is where you shape the system around how you actually work.</strong>
            <div class="small mt-2">
              Every work type has an ordered list of steps. Each step says which office holds the
              file and how many days it should take. Change these and new files follow the new
              shape — files already open keep the steps they started with.
            </div>
          </div>
        </div>

        <div class="row between">
          <h3>Work types</h3>
          <button class="btn btn-primary btn-sm" data-act="add-worktype">${icon('plus', 15)} New work type</button>
        </div>

        <div class="grid-cards">
          ${d.workTypes.map(t => {
            const count = d.templates.filter(x => x.typeId === t.typeId && x.active).length;
            return html`
              <div class="file-card" style="--risk-c:${t.colour};${t.active ? '' : 'opacity:.55'}">
                <div class="row gap-2">
                  <span style="color:${t.colour}">${icon(t.icon, 19)}</span>
                  <span class="semi grow" style="line-height:1.3">${t.name}</span>
                  ${t.active ? '' : html`<span class="chip hold">Hidden</span>`}
                </div>
                <div class="tiny dim">${t.category} · ${count} steps · about ${t.slaDays} days</div>
                <div class="row gap-2">
                  <button class="btn btn-sm grow" data-edit-stages="${t.typeId}">
                    ${icon('layers', 14)} Edit steps
                  </button>
                  <button class="btn btn-sm btn-ghost btn-icon" data-edit-type="${t.typeId}" aria-label="Edit type">
                    ${icon('edit', 15)}
                  </button>
                </div>
              </div>`;
          })}
        </div>
      </div>`;
  }

  /* ───────────────── Offices ───────────────── */

  function officesPanel(d) {
    return html`
      <div class="col gap-4">
        <div class="banner">${icon('info', 18)}
          <span>These are the places a file can physically be. They drive the “where are my files” board.</span>
        </div>
        <div class="row between">
          <h3>Offices &amp; locations</h3>
          <button class="btn btn-primary btn-sm" data-act="add-office">${icon('plus', 15)} Add</button>
        </div>
        <section class="card flush">
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th>Name</th><th>Type</th><th class="right">Expected days</th><th>Contact</th><th></th></tr></thead>
              <tbody>
                ${d.offices.map(o => html`
                  <tr style="${o.active ? '' : 'opacity:.5'}">
                    <td><div class="row gap-2">
                      <i class="office-dot" style="--dot-c:${o.colour}"></i>
                      <span class="semi">${o.name}</span>
                      ${o.active ? '' : html`<span class="chip hold tiny">hidden</span>`}
                    </div></td>
                    <td class="small dim">${o.kind}</td>
                    <td class="right">${o.typicalDays}</td>
                    <td class="small dim">${[o.contact, o.phone].filter(Boolean).join(' · ') || '—'}</td>
                    <td class="right">
                      <button class="btn btn-ghost btn-sm btn-icon" data-edit-office="${o.officeId}" aria-label="Edit">
                        ${icon('edit', 15)}
                      </button>
                    </td>
                  </tr>`)}
              </tbody>
            </table>
          </div>
        </section>
      </div>`;
  }

  /* ───────────────── Holidays ───────────────── */

  function holidaysPanel(d) {
    const list = [...(d.holidays || [])].sort((a, b) => a.date.localeCompare(b.date));
    return html`
      <div class="col gap-4">
        <div class="banner">${icon('calendar', 18)}
          <span>
            Days listed here are not counted against any deadline — so a file does not
            go “overdue” because of Bihu or a bandh.
          </span>
        </div>
        <section class="card">
          <div class="row gap-2 mb-4">
            <input type="date" id="hol-date" class="grow">
            <input type="text" id="hol-name" class="grow" placeholder="Name, e.g. Bohag Bihu">
            <button class="btn btn-primary" data-act="add-holiday">${icon('plus', 16)}</button>
          </div>
          ${list.length ? html`
            <div class="col gap-2" id="hol-list">
              ${list.map(h => html`
                <div class="row gap-3" data-hol="${h.date}">
                  <span class="mono small">${fmtDate(h.date)}</span>
                  <span class="grow truncate">${h.name || '—'}</span>
                  <button class="btn btn-ghost btn-sm btn-icon" data-del-hol="${h.date}" aria-label="Remove">
                    ${icon('x', 15)}
                  </button>
                </div>`)}
            </div>
            <button class="btn btn-primary mt-4" data-act="save-holidays">Save holiday list</button>`
            : html`<p class="muted small">No holidays listed. Weekly offs are set under Escalation.</p>`}
        </section>
      </div>`;
  }

  /* ───────────────── Diagnostics ───────────────── */

  async function renderDiagnostics(host) {
    render(host, html`<div class="card">${skeleton(3)}</div>`);
    let diag = null;
    try { diag = await api.diagnostics(); } catch (e) { diag = { error: e.message }; }
    const p = await push.refreshStatus();
    const backendOk = diag && diag.backend && diag.backend.ok;

    render(host, html`
      <div class="col gap-4">
        <section class="card">
          <h3 class="mb-3">System check</h3>
          <div class="col gap-2">
            ${checkRow('Netlify site', true, location.origin)}
            ${checkRow('Google Sheet backend', !!backendOk,
              backendOk ? `connected · ${diag.backend.data.staffCount} staff accounts`
                        : (diag.backend && diag.backend.error ? diag.backend.error.message : diag.error || 'not reachable'))}
            ${checkRow('Push keys configured', !!(diag && diag.pushConfigured),
              diag && diag.pushConfigured ? 'VAPID keys present in Netlify' : 'VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY missing')}
            ${checkRow('This device subscribed', p.state === 'subscribed',
              p.state === 'subscribed' ? 'will receive alerts' : (p.message || p.state))}
            ${checkRow('Service worker', 'serviceWorker' in navigator && !!(await navigator.serviceWorker.getRegistration('/')),
              'offline mode and background notifications')}
            ${checkRow('Connection', navigator.onLine, navigator.onLine ? 'online' : 'offline')}
            ${checkRow('Unsent updates', outbox.size === 0,
              outbox.size ? `${outbox.size} waiting to sync` : 'nothing waiting')}
          </div>
          ${outbox.size ? html`
            <button class="btn btn-primary mt-4" data-act="flush">${icon('refresh', 15)} Sync now</button>` : ''}
        </section>

        <section class="card">
          <h3 class="mb-3">About</h3>
          <dl class="kv">
            <dt>App version</dt><dd class="mono">${(diag && diag.backend && diag.backend.data && diag.backend.data.version) || '1.0.0'}</dd>
            <dt>Signed in as</dt><dd>${(store.get('user') || {}).staffId}</dd>
            <dt>Server time</dt><dd>${diag && diag.serverTime ? new Date(diag.serverTime).toLocaleString() : '—'}</dd>
            <dt>Installed</dt><dd>${push.isStandalone() ? 'Yes — running as an app' : 'No — running in the browser'}</dd>
          </dl>
          <div class="row gap-2 mt-4">
            <button class="btn btn-sm" data-act="clear-cache">${icon('refresh', 14)} Clear cache &amp; reload</button>
          </div>
        </section>
      </div>`);
  }

  function checkRow(label, ok, detail) {
    return html`
      <div class="row gap-3">
        <span style="color:${ok ? 'var(--risk-ok)' : 'var(--risk-critical)'}">
          ${icon(ok ? 'check-circle' : 'alert-circle', 18)}
        </span>
        <span class="semi">${label}</span>
        <span class="grow"></span>
        <span class="tiny dim right truncate" style="max-width:55%">${detail}</span>
      </div>`;
  }

  /* ───────────────── Wiring ───────────────── */

  paint();

  on(root, 'click', '[data-tab]', (e, el) => {
    tab = el.dataset.tab;
    history.replaceState(null, '', '#/settings?tab=' + encodeURIComponent(tab));
    paint();
  });

  /* Theme controls */
  on(root, 'click', '[data-theme-mode]', (e, el) => { theme.set({ mode: el.dataset.themeMode }); paintBody(); });
  on(root, 'click', '[data-accent]', (e, el) => { theme.set({ accent: el.dataset.accent }); paintBody(); });
  on(root, 'click', '[data-density]', (e, el) => { theme.set({ density: el.dataset.density }); paintBody(); });
  on(root, 'input', '#font-scale', (e, el) => { theme.set({ fontScale: Number(el.value) }); });
  on(root, 'change', '#font-scale', () => paintBody());
  on(root, 'change', '[data-contrast]', (e, el) => { theme.set({ contrast: el.checked ? 'high' : 'normal' }); });
  on(root, 'change', '[data-motion]', (e, el) => { theme.set({ motion: el.checked ? 'off' : 'on' }); });
  on(root, 'click', '[data-act="reset-theme"]', () => { theme.reset(); paintBody(); toast('Appearance reset.', 'ok'); });

  /* Profile */
  on(root, 'submit', '#profile-form', async (e) => {
    e.preventDefault();
    const p = formData(e.target);
    try {
      const u = await api.updateProfile(p);
      store.set({ user: u });
      session.user = u;
      toast('Saved.', 'ok');
    } catch (err) { toast(err.message, 'err'); }
  });

  on(root, 'click', '[data-act="change-pin"]', () => {
    renderChangePin({
      firstTime: false,
      onDone: () => { location.hash = '#/settings?tab=Profile'; location.reload(); }
    });
  });

  on(root, 'click', '[data-act="logout"]', async () => {
    const ok = await confirmSheet('Sign out?', 'You will need your Staff ID and PIN to get back in.',
      { danger: true, confirmLabel: 'Sign out' });
    if (ok) doLogout();
  });

  /* Push */
  on(root, 'click', '[data-act="enable-push"]', async (e, el) => {
    el.disabled = true;
    el.innerHTML = '<span class="spinner"></span> Turning on…';
    try {
      await push.enable();
      await push.sendTest();
      toast('Notifications are on.', 'ok');
    } catch (err) { toast(err.message, 'err', 8000); }
    await push.refreshStatus();
    paintBody();
  });

  on(root, 'click', '[data-act="disable-push"]', async () => {
    await push.disable();
    toast('Notifications turned off on this device.', '', 3000);
    await push.refreshStatus();
    paintBody();
  });

  on(root, 'click', '[data-act="test-push"]', async (e, el) => {
    el.disabled = true;
    try {
      await push.sendTest();
      toast('Test sent — check your notification tray.', 'ok');
    } catch (err) { toast(err.message, 'err'); }
    el.disabled = false;
  });

  /* Server settings */
  on(root, 'change', '[data-skey]', (e, el) => {
    pending[el.dataset.skey] = el.type === 'checkbox' ? el.checked : el.value;
  });
  on(root, 'input', '[data-skey]', (e, el) => {
    if (el.type !== 'checkbox') pending[el.dataset.skey] = el.value;
  });

  on(root, 'click', '[data-act="discard"]', () => {
    Object.keys(pending).forEach(k => delete pending[k]);
    paintBody();
    toast('Changes discarded.', '', 2000);
  });

  on(root, 'click', '[data-act="save-settings"]', async (e, el) => {
    if (!Object.keys(pending).length) return toast('Nothing changed.', '', 1800);
    el.disabled = true;
    el.innerHTML = '<span class="spinner"></span> Saving…';
    try {
      await api.saveSettings({ ...pending });
      const cat = await api.catalogue();
      store.set({ settings: cat.settings || {} });
      data = await api.settings();
      Object.keys(pending).forEach(k => delete pending[k]);
      toast('Settings saved.', 'ok');
      paint();
    } catch (err) {
      toast(err.message, 'err', 6000);
      el.disabled = false;
      el.textContent = 'Save changes';
    }
  });

  /* Work types & stages */
  on(root, 'click', '[data-act="add-worktype"]', () => workTypeForm(null, refresh));
  on(root, 'click', '[data-edit-type]', (e, el) =>
    workTypeForm(data.workTypes.find(t => t.typeId === el.dataset.editType), refresh));
  on(root, 'click', '[data-edit-stages]', (e, el) => stageEditor(el.dataset.editStages, data, refresh));

  /* Offices */
  on(root, 'click', '[data-act="add-office"]', () => officeForm(null, refresh));
  on(root, 'click', '[data-edit-office]', (e, el) =>
    officeForm(data.offices.find(o => o.officeId === el.dataset.editOffice), refresh));

  /* Holidays */
  on(root, 'click', '[data-act="add-holiday"]', () => {
    const d = $('#hol-date', root).value;
    const n = $('#hol-name', root).value.trim();
    if (!d) return toast('Pick a date first.', 'warn');
    data.holidays = [...(data.holidays || []).filter(h => h.date !== d), { date: d, name: n, kind: 'holiday' }];
    paintBody();
  });
  on(root, 'click', '[data-del-hol]', (e, el) => {
    data.holidays = (data.holidays || []).filter(h => h.date !== el.dataset.delHol);
    paintBody();
  });
  on(root, 'click', '[data-act="save-holidays"]', async (e, el) => {
    el.disabled = true;
    try {
      await api.saveHolidays(data.holidays || []);
      toast('Holiday list saved.', 'ok');
    } catch (err) { toast(err.message, 'err'); }
    el.disabled = false;
  });

  /* Diagnostics */
  on(root, 'click', '[data-act="flush"]', async (e, el) => {
    el.disabled = true;
    const r = await flushOutbox();
    toast(`Sent ${r.sent}, rejected ${r.failed}.`, r.failed ? 'warn' : 'ok');
    paintBody();
  });

  on(root, 'click', '[data-act="clear-cache"]', async () => {
    const ok = await confirmSheet('Clear the cache?',
      'The app reloads and fetches everything fresh. Anything waiting to sync is kept.',
      { confirmLabel: 'Clear and reload' });
    if (!ok) return;
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map(k => caches.delete(k)));
      const reg = await navigator.serviceWorker.getRegistration('/');
      if (reg) await reg.unregister();
    } catch { /* best effort */ }
    location.reload();
  });

  async function refresh() {
    data = await api.settings();
    const cat = await api.catalogue();
    store.set({
      catalogue: {
        ...store.get('catalogue'),
        offices: cat.offices || [],
        workTypes: cat.workTypes || []
      },
      settings: cat.settings || {}
    });
    paintBody();
  }
}

/* ══════════════════════ Work type form ══════════════════════ */

const ICON_CHOICES = ['file-text', 'stamp', 'key', 'check-circle', 'search', 'layers', 'repeat',
                      'split', 'user-check', 'file-signature', 'edit', 'map', 'ruler', 'copy', 'handshake'];
const COLOUR_CHOICES = ['#6366f1', '#0ea5e9', '#14b8a6', '#10b981', '#f59e0b',
                        '#f97316', '#ef4444', '#ec4899', '#8b5cf6', '#64748b'];

async function workTypeForm(existing, onSaved) {
  const t = existing || {};
  let selIcon = t.icon || 'file-text';
  let selColour = t.colour || '#6366f1';

  const action = await sheet({
    title: existing ? 'Edit work type' : 'New work type',
    subtitle: existing ? t.typeId : 'A new type starts with six sensible steps you can then edit.',
    body: html`
      <form id="wt-form" class="col gap-4">
        <div class="field">
          <label>Name <span style="color:var(--risk-critical)">*</span></label>
          <input type="text" name="name" required value="${t.name || ''}"
                 placeholder="e.g. Tenancy Certificate">
        </div>
        <div class="grid-2">
          <div class="field"><label>Short label</label>
            <input type="text" name="short" value="${t.short || ''}" maxlength="16" placeholder="Shown on cards"></div>
          <div class="field"><label>Category</label>
            <input type="text" name="category" value="${t.category || 'General'}" list="cat-list">
            <datalist id="cat-list">
              ${['Documentation', 'Permission', 'Certificate', 'Revenue', 'Registration', 'Survey', 'Records', 'General']
                .map(c => html`<option value="${c}"></option>`)}
            </datalist></div>
        </div>
        <div class="field"><label>Description</label>
          <textarea name="description">${t.description || ''}</textarea></div>
        <div class="grid-2">
          <div class="field"><label>Normal total days</label>
            <input type="number" name="slaDays" min="1" max="730" value="${t.slaDays || 30}"></div>
          <div class="field"><label>Standard fee (₹)</label>
            <input type="number" name="fee" min="0" value="${t.fee || ''}"></div>
        </div>

        <div class="field">
          <label>Colour</label>
          <div class="swatches">
            ${COLOUR_CHOICES.map(c => html`
              <button type="button" class="swatch ${selColour === c ? 'on' : ''}"
                      style="background:${c}" data-c="${c}" aria-label="${c}"></button>`)}
          </div>
        </div>

        <div class="field">
          <label>Icon</label>
          <div class="row wrap gap-2">
            ${ICON_CHOICES.map(i => html`
              <button type="button" class="btn btn-icon ${selIcon === i ? 'btn-primary' : ''}"
                      data-i="${i}" aria-label="${i}">${icon(i, 18)}</button>`)}
          </div>
        </div>

        ${existing ? html`
          <label class="switch">
            <input type="checkbox" name="active" ${t.active ? 'checked' : ''}>
            <span class="switch-track"></span>
            <span class="small">Available when opening a new file</span>
          </label>` : ''}
      </form>`,
    actions: [
      { label: 'Cancel', value: null },
      ...(existing ? [{ label: 'Delete', value: 'delete', kind: 'btn-danger' }] : []),
      { label: existing ? 'Save' : 'Create', value: 'save', kind: 'btn-primary', keepOpen: true }
    ],
    onMount(rootEl, close) {
      rootEl.addEventListener('click', (e) => {
        const c = e.target.closest('[data-c]');
        if (c) {
          selColour = c.dataset.c;
          rootEl.querySelectorAll('[data-c]').forEach(x => x.classList.toggle('on', x.dataset.c === selColour));
        }
        const i = e.target.closest('[data-i]');
        if (i) {
          selIcon = i.dataset.i;
          rootEl.querySelectorAll('[data-i]').forEach(x => x.classList.toggle('btn-primary', x.dataset.i === selIcon));
        }
      });

      const btn = rootEl.querySelector('[data-sheet-act]:last-child');
      btn.addEventListener('click', async () => {
        const p = formData(rootEl.querySelector('#wt-form'));
        if (!p.name || !p.name.trim()) return toast('A name is required.', 'warn');
        p.icon = selIcon;
        p.colour = selColour;
        if (existing) { p.typeId = existing.typeId; p.active = !!p.active; }
        btn.disabled = true;
        btn.innerHTML = '<span class="spinner"></span>';
        try {
          await api.saveWorkType(p);
          close('saved');
        } catch (e) {
          btn.disabled = false;
          btn.textContent = 'Save';
          toast(e.message, 'err');
        }
      });
    }
  });

  if (action === 'saved') { toast('Work type saved.', 'ok'); await onSaved(); }

  if (action === 'delete' && existing) {
    const ok = await confirmSheet('Delete this work type?',
      'If any file uses it, it is hidden instead of deleted so history stays intact.',
      { danger: true, confirmLabel: 'Delete' });
    if (!ok) return;
    try {
      const r = await api.deleteWorkType(existing.typeId);
      toast(r.message || 'Deleted.', 'ok', 5000);
      await onSaved();
    } catch (e) { toast(e.message, 'err'); }
  }
}

/* ══════════════════════ Stage template editor ══════════════════════ */

async function stageEditor(typeId, data, onSaved) {
  const type = data.workTypes.find(t => t.typeId === typeId);
  const offices = data.offices.filter(o => o.active);
  let stages = data.templates
    .filter(t => t.typeId === typeId)
    .sort((a, b) => a.seq - b.seq)
    .map(t => ({ ...t }));

  const action = await sheet({
    title: type ? type.name : typeId,
    subtitle: 'Steps are followed in this order. Drag the arrows to reorder.',
    wide: true,
    body: html`<div id="stage-rows"></div>
      <button class="btn btn-sm mt-4" id="add-stage-row">${icon('plus', 15)} Add a step</button>
      <div class="banner mt-4">${icon('info', 17)}
        <div class="small">
          <strong>REQ</strong> — the file cannot be marked complete while this is open.<br>
          <strong>GATE</strong> — the next step cannot start until this one closes. This is what
          makes it impossible to record the Affidavit as done and skip the Notary.<br>
          <strong>ACK</strong> — staff must enter the office receipt number.
        </div>
      </div>`,
    actions: [
      { label: 'Cancel', value: null },
      { label: 'Save steps', value: 'save', kind: 'btn-primary', keepOpen: true }
    ],
    onMount(rootEl, close) {
      const host = rootEl.querySelector('#stage-rows');

      function paintRows() {
        render(host, html`
          <div class="col gap-2">
            ${stages.map((s, i) => html`
              <div class="stage-editor-row" data-i="${i}">
                <div class="col gap-1" style="align-items:center">
                  <button type="button" class="btn btn-ghost btn-icon btn-sm" data-up="${i}"
                          ${i === 0 ? 'disabled' : ''} aria-label="Move up"
                          style="width:22px;height:18px">${icon('chevronDown', 13)}</button>
                  <span class="tiny dim mono">${i + 1}</span>
                </div>

                <input type="text" value="${s.stageName}" data-f="stageName" data-i="${i}"
                       placeholder="Step name" aria-label="Step name">

                <select class="se-office" data-f="officeId" data-i="${i}" aria-label="Office">
                  ${offices.map(o => html`
                    <option value="${o.officeId}" ${s.officeId === o.officeId ? 'selected' : ''}>${o.short || o.name}</option>`)}
                </select>

                <input type="number" class="se-sla" value="${s.slaDays}" min="1" max="365"
                       data-f="slaDays" data-i="${i}" aria-label="Allowed days" title="Allowed days">

                <div class="row gap-1">
                  <button type="button" class="flag-btn ${s.mandatory ? 'on' : ''}" data-flag="mandatory" data-i="${i}"
                          title="Required — file cannot close without it">REQ</button>
                  <button type="button" class="flag-btn ${s.blocksNext ? 'on' : ''}" data-flag="blocksNext" data-i="${i}"
                          title="Gate — next step cannot start until this closes">GATE</button>
                  <button type="button" class="flag-btn ${s.requiresAck ? 'on' : ''}" data-flag="requiresAck" data-i="${i}"
                          title="Require an acknowledgement number">ACK</button>
                  <button type="button" class="btn btn-ghost btn-icon btn-sm" data-del="${i}" aria-label="Remove step">
                    ${icon('trash', 14)}
                  </button>
                </div>
              </div>`)}
          </div>`);
      }

      paintRows();

      host.addEventListener('click', (e) => {
        const up = e.target.closest('[data-up]');
        if (up) {
          const i = +up.dataset.up;
          [stages[i - 1], stages[i]] = [stages[i], stages[i - 1]];
          return paintRows();
        }
        const flag = e.target.closest('[data-flag]');
        if (flag) {
          const i = +flag.dataset.i;
          stages[i][flag.dataset.flag] = !stages[i][flag.dataset.flag];
          return paintRows();
        }
        const del = e.target.closest('[data-del]');
        if (del) {
          if (stages.length <= 1) return toast('A work type needs at least one step.', 'warn');
          stages.splice(+del.dataset.del, 1);
          return paintRows();
        }
      });

      host.addEventListener('input', (e) => {
        const el = e.target.closest('[data-f]');
        if (!el) return;
        const i = +el.dataset.i;
        const f = el.dataset.f;
        stages[i][f] = f === 'slaDays' ? (Number(el.value) || 1) : el.value;
      });
      host.addEventListener('change', (e) => {
        const el = e.target.closest('[data-f="officeId"]');
        if (el) stages[+el.dataset.i].officeId = el.value;
      });

      rootEl.querySelector('#add-stage-row').addEventListener('click', () => {
        stages.push({
          stageName: '', officeId: offices[0] ? offices[0].officeId : 'OFFICE',
          slaDays: 3, mandatory: true, blocksNext: true, requiresAck: false, active: true, hint: ''
        });
        paintRows();
        const inputs = host.querySelectorAll('[data-f="stageName"]');
        inputs[inputs.length - 1]?.focus();
      });

      const btn = rootEl.querySelector('[data-sheet-act]:last-child');
      btn.addEventListener('click', async () => {
        const blank = stages.findIndex(s => !String(s.stageName).trim());
        if (blank >= 0) return toast(`Step ${blank + 1} has no name.`, 'warn');
        btn.disabled = true;
        btn.innerHTML = '<span class="spinner"></span> Saving…';
        try {
          await api.saveTemplates({ typeId, stages });
          close('saved');
        } catch (e) {
          btn.disabled = false;
          btn.textContent = 'Save steps';
          toast(e.message, 'err', 6000);
        }
      });
    }
  });

  if (action === 'saved') {
    toast('Workflow saved. New files will follow it.', 'ok', 4500);
    await onSaved();
  }
}

/* ══════════════════════ Office form ══════════════════════ */

async function officeForm(existing, onSaved) {
  const o = existing || {};
  let selColour = o.colour || '#64748b';

  const action = await sheet({
    title: existing ? 'Edit location' : 'Add a location',
    body: html`
      <form id="office-form" class="col gap-4">
        <div class="field">
          <label>Name <span style="color:var(--risk-critical)">*</span></label>
          <input type="text" name="name" required value="${o.name || ''}"
                 placeholder="e.g. Circle Office, Rangiya">
        </div>
        <div class="grid-2">
          <div class="field"><label>Short label</label>
            <input type="text" name="short" value="${o.short || ''}" maxlength="12"></div>
          <div class="field"><label>Type</label>
            <select name="kind">
              ${[['govt', 'Government office'], ['party', 'A party (client, co-pattadar)'],
                 ['external', 'External (notary, bank, advocate)'], ['internal', 'Our own office']]
                .map(([v, l]) => html`<option value="${v}" ${o.kind === v ? 'selected' : ''}>${l}</option>`)}
            </select></div>
        </div>
        <div class="field"><label>Address</label>
          <textarea name="address">${o.address || ''}</textarea></div>
        <div class="grid-2">
          <div class="field"><label>Contact person</label>
            <input type="text" name="contact" value="${o.contact || ''}"></div>
          <div class="field"><label>Phone</label>
            <input type="tel" name="phone" value="${o.phone || ''}"></div>
        </div>
        <div class="field">
          <label>How many days this place normally takes</label>
          <input type="number" name="typicalDays" min="0" max="365" value="${o.typicalDays || 5}">
          <span class="help">Used to judge whether a file is sitting there too long.</span>
        </div>
        <div class="field">
          <label>Colour on the board</label>
          <div class="swatches">
            ${COLOUR_CHOICES.map(c => html`
              <button type="button" class="swatch ${selColour === c ? 'on' : ''}"
                      style="background:${c}" data-c="${c}" aria-label="${c}"></button>`)}
          </div>
        </div>
        ${existing ? html`
          <label class="switch">
            <input type="checkbox" name="active" ${o.active ? 'checked' : ''}>
            <span class="switch-track"></span>
            <span class="small">Available when building workflows</span>
          </label>` : ''}
      </form>`,
    actions: [
      { label: 'Cancel', value: null },
      ...(existing ? [{ label: 'Remove', value: 'delete', kind: 'btn-danger' }] : []),
      { label: 'Save', value: 'save', kind: 'btn-primary', keepOpen: true }
    ],
    onMount(rootEl, close) {
      rootEl.addEventListener('click', (e) => {
        const c = e.target.closest('[data-c]');
        if (c) {
          selColour = c.dataset.c;
          rootEl.querySelectorAll('[data-c]').forEach(x => x.classList.toggle('on', x.dataset.c === selColour));
        }
      });
      const btn = rootEl.querySelector('[data-sheet-act]:last-child');
      btn.addEventListener('click', async () => {
        const p = formData(rootEl.querySelector('#office-form'));
        if (!p.name || !p.name.trim()) return toast('A name is required.', 'warn');
        p.colour = selColour;
        if (existing) { p.officeId = existing.officeId; p.active = !!p.active; }
        btn.disabled = true;
        try {
          await api.saveOffice(p);
          close('saved');
        } catch (e) { btn.disabled = false; toast(e.message, 'err'); }
      });
    }
  });

  if (action === 'saved') { toast('Location saved.', 'ok'); await onSaved(); }
  if (action === 'delete' && existing) {
    const ok = await confirmSheet('Remove this location?',
      'If any workflow or file uses it, it is hidden instead of removed.',
      { danger: true, confirmLabel: 'Remove' });
    if (!ok) return;
    try {
      await api.deleteOffice(existing.officeId);
      toast('Removed.', 'ok');
      await onSaved();
    } catch (e) { toast(e.message, 'err'); }
  }
}

export { $$ };
