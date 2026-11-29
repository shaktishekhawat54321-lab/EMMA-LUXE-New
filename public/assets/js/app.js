/* ══════════════════════════════════════════════════════════════════════════
   BHUMI TRACK — application bootstrap
   ══════════════════════════════════════════════════════════════════════════ */

import { html, render, icon, toast, $, on, sheet } from './core/ui.js';
import { api, session, setUnauthenticatedHandler, flushOutbox, outbox, onOutboxChange, ApiError } from './core/api.js';
import { store } from './core/store.js';
import * as theme from './core/theme.js';
import * as router from './core/router.js';
import * as push from './core/push.js';

import { renderLogin, renderChangePin } from './views/login.js';
import { renderDashboard } from './views/dashboard.js';
import { renderBoard } from './views/board.js';
import { renderFiles, renderNewFile } from './views/files.js';
import { renderFile } from './views/file.js';
import { renderAlerts } from './views/alerts.js';
import { renderTeam } from './views/team.js';
import { renderClients } from './views/clients.js';
import { renderReports } from './views/reports.js';
import { renderSettings } from './views/settings.js';
import { renderAttention } from './views/attention.js';

const APP_ROOT = '#app';

/* ───────────────────────── Navigation model ───────────────────────── */

const NAV = [
  { path: '/',          label: 'Today',     icon: 'home',      tab: true },
  { path: '/attention', label: 'Attention', icon: 'alert',     tab: false, badge: 'attention' },
  { path: '/board',     label: 'Where',     icon: 'grid',      tab: true,  flag: 'feature.office_board' },
  { path: '/files',     label: 'Files',     icon: 'files',     tab: true },
  { path: '/alerts',    label: 'Alerts',    icon: 'bell',      tab: true,  badge: 'alerts' },
  { path: '/team',      label: 'Team',      icon: 'users',     manager: true },
  { path: '/clients',   label: 'Clients',   icon: 'user',      flag: 'feature.clients' },
  { path: '/reports',   label: 'Reports',   icon: 'chart',     manager: true, flag: 'feature.analytics' },
  { path: '/settings',  label: 'Settings',  icon: 'settings' }
];

function visibleNav() {
  return NAV.filter(n => {
    if (n.manager && !store.isManager()) return false;
    if (n.flag && !store.flag(n.flag, true)) return false;
    return true;
  });
}

/* ───────────────────────── Shell ───────────────────────── */

function shellMarkup() {
  const u = store.get('user') || {};
  const orgName = store.setting('org.name', 'Bhumi Track');
  const items = visibleNav();
  const tabs = items.filter(n => n.tab).slice(0, 4);

  return html`
    <div class="shell">
      <aside class="rail" role="navigation" aria-label="Main">
        <div class="brand">
          <div class="brand-mark">${icon('layers', 21)}</div>
          <div class="grow" style="min-width:0">
            <div class="brand-name truncate">${orgName}</div>
            <div class="brand-sub truncate">${store.setting('org.tagline', 'Land & Revenue Files')}</div>
          </div>
        </div>

        <nav class="nav">
          ${items.map(n => html`
            <a class="nav-item" href="#${n.path}" data-nav="${n.path}">
              ${icon(n.icon, 18)}<span class="grow">${n.label}</span>
              <span class="nav-badge hide" data-badge="${n.badge || ''}"></span>
            </a>`)}
        </nav>

        <div class="rail-foot">
          <div class="divider"></div>
          <button class="nav-item" data-act="profile">
            <span class="avatar sm" style="--av-c:${u.colour || '#6366f1'}">${(u.name || '?').slice(0,1).toUpperCase()}</span>
            <span class="grow truncate">
              <span class="truncate" style="display:block;font-weight:600">${u.name || ''}</span>
              <span class="tiny dim">${u.staffId || ''} · ${roleLabel(u.role)}</span>
            </span>
          </button>
        </div>
      </aside>

      <div class="main">
        <div id="net-bar"></div>
        <header class="topbar">
          <button class="btn btn-ghost btn-icon mobile-only" data-act="menu" aria-label="Menu">
            ${icon('menu', 20)}
          </button>
          <h1 class="grow truncate" id="page-title">Today</h1>
          <div id="topbar-actions" class="row gap-2"></div>
          <button class="btn btn-ghost btn-icon" data-act="search" aria-label="Search">
            ${icon('search', 19)}
          </button>
          <a class="btn btn-ghost btn-icon desktop-only" href="#/alerts" aria-label="Alerts" style="position:relative">
            ${icon('bell', 19)}
            <span class="nav-badge hide" data-badge="alerts"
                  style="position:absolute;top:2px;right:2px;min-width:17px;height:17px;font-size:10px"></span>
          </a>
        </header>

        <main class="content" id="view" tabindex="-1"></main>
      </div>
    </div>

    <nav class="tabbar" role="navigation" aria-label="Sections">
      ${tabs.map(n => html`
        <a class="tab" href="#${n.path}" data-nav="${n.path}">
          ${icon(n.icon, 21)}<span>${n.label}</span>
          <span class="nav-badge hide" data-badge="${n.badge || ''}"></span>
        </a>`)}
      <button class="tab" data-act="menu">
        ${icon('menu', 21)}<span>More</span>
      </button>
    </nav>`;
}

function roleLabel(r) {
  return { admin: 'Admin', manager: 'Manager', staff: 'Staff' }[r] || 'Staff';
}

let shellMounted = false;

function mountShell() {
  if (shellMounted) return;
  render(APP_ROOT, shellMarkup());
  shellMounted = true;
  wireShell();
  updateNetBar();
}

function unmountShell() { shellMounted = false; }

function wireShell() {
  on(APP_ROOT, 'click', '[data-act="menu"]', openMenu);
  on(APP_ROOT, 'click', '[data-act="search"]', openSearch);
  on(APP_ROOT, 'click', '[data-act="profile"]', () => router.navigate('/settings?tab=Profile'));
}

export function setTitle(t, actions) {
  const el = $('#page-title');
  if (el) el.textContent = t;
  document.title = t === 'Today' ? 'Bhumi Track' : `${t} · Bhumi Track`;
  const bar = $('#topbar-actions');
  if (bar) {
    // Drop the previous view's handler, or its buttons keep answering here.
    bar.onclick = null;
    render(bar, actions || '');
  }
}

/**
 * Swap in a brand-new #view element before rendering a route.
 *
 * Views attach delegated listeners to this node. Replacing it rather than
 * just clearing innerHTML discards those listeners with it — otherwise the
 * Reports tab handler would still be live on the Settings page and would
 * hijack clicks meant for Settings.
 */
function freshViewRoot() {
  const old = $('#view');
  if (!old) return null;
  const next = document.createElement('main');
  next.className = 'content';
  next.id = 'view';
  next.tabIndex = -1;
  old.replaceWith(next);
  return next;
}

export function highlightNav(path) {
  document.querySelectorAll('[data-nav]').forEach(a => {
    const p = a.dataset.nav;
    const active = p === '/' ? (path === '/' ) : path.startsWith(p);
    a.classList.toggle('active', active);
  });
}

export function viewRoot() { return $('#view'); }

/* ───────────────────────── Badges ───────────────────────── */

export function setBadge(name, count) {
  document.querySelectorAll(`[data-badge="${name}"]`).forEach(el => {
    if (count > 0) { el.textContent = count > 99 ? '99+' : String(count); el.classList.remove('hide'); }
    else el.classList.add('hide');
  });
  if (name === 'alerts' && 'setAppBadge' in navigator) {
    try { count > 0 ? navigator.setAppBadge(count) : navigator.clearAppBadge(); } catch {}
  }
}

let alertPollTimer = null;

export async function refreshAlerts({ silent = true } = {}) {
  if (!session.token) return;
  try {
    const data = await api.alerts({ limit: 60 });
    store.set({ alerts: { list: data.alerts || [], unread: data.unread || 0 } });
    setBadge('alerts', data.unread || 0);
  } catch (e) {
    if (!silent) console.warn('alerts refresh failed', e);
  }
}

function startAlertPolling() {
  stopAlertPolling();
  alertPollTimer = setInterval(() => {
    if (document.visibilityState === 'visible' && navigator.onLine) refreshAlerts();
  }, 90000);
}
function stopAlertPolling() { if (alertPollTimer) clearInterval(alertPollTimer); alertPollTimer = null; }

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && session.token) { refreshAlerts(); flushOutbox(); }
});

/* ───────────────────────── Connectivity bar ───────────────────────── */

function updateNetBar() {
  const bar = $('#net-bar');
  if (!bar) return;
  const online = navigator.onLine;
  const queued = outbox.size;

  if (online && !queued) { bar.innerHTML = ''; return; }

  render(bar, online
    ? html`<div class="offline-bar">${icon('refresh', 15)} Syncing ${queued} saved update${queued === 1 ? '' : 's'}…</div>`
    : html`<div class="offline-bar">${icon('wifi-off', 15)} No connection${queued ? ` · ${queued} update${queued === 1 ? '' : 's'} waiting to sync` : ' · you can keep working'}</div>`);
}

window.addEventListener('online', async () => {
  updateNetBar();
  const r = await flushOutbox();
  updateNetBar();
  if (r.sent) {
    toast(`Synced ${r.sent} update${r.sent === 1 ? '' : 's'}.`, 'ok');
    router.resolve();
  }
  if (r.failed) toast(`${r.failed} saved update${r.failed === 1 ? ' was' : 's were'} rejected by the server. Check the file.`, 'err', 7000);
});
window.addEventListener('offline', updateNetBar);
onOutboxChange(updateNetBar);

/* ───────────────────────── Menu & search ───────────────────────── */

async function openMenu() {
  const u = store.get('user') || {};
  const items = visibleNav();
  const choice = await sheet({
    title: u.name || 'Menu',
    subtitle: `${u.staffId || ''} · ${roleLabel(u.role)}`,
    body: html`
      <div class="col gap-1">
        ${items.map(n => html`
          <button class="nav-item" data-menu="${n.path}">
            ${icon(n.icon, 18)}<span class="grow">${n.label}</span>
            ${icon('chevronRight', 15)}
          </button>`)}
        <div class="divider"></div>
        <button class="nav-item" data-menu="__logout" style="color:var(--risk-critical)">
          ${icon('logout', 18)}<span class="grow">Sign out</span>
        </button>
      </div>`,
    actions: [],
    onMount(root, close) {
      root.addEventListener('click', (e) => {
        const b = e.target.closest('[data-menu]');
        if (b) close(b.dataset.menu);
      });
    }
  });

  if (!choice) return;
  if (choice === '__logout') return doLogout();
  router.navigate(choice);
}

async function openSearch() {
  await sheet({
    title: 'Search',
    subtitle: 'File number, client, patta, dag, village…',
    body: html`
      <input type="search" id="gs-input" placeholder="Type at least 2 characters" autocomplete="off" autofocus>
      <div id="gs-results" class="mt-4"></div>`,
    actions: [],
    onMount(root, close) {
      const input = root.querySelector('#gs-input');
      const out = root.querySelector('#gs-results');
      let t = null;
      input.addEventListener('input', () => {
        clearTimeout(t);
        const q = input.value.trim();
        if (q.length < 2) { out.innerHTML = ''; return; }
        t = setTimeout(async () => {
          render(out, html`<div class="row center"><span class="spinner"></span></div>`);
          try {
            const r = await api.search(q);
            const files = r.files || [], clients = r.clients || [];
            if (!files.length && !clients.length) {
              render(out, html`<p class="muted small center-text">Nothing matched “${q}”.</p>`);
              return;
            }
            render(out, html`
              ${files.length ? html`
                <div class="upper dim mb-2">Files</div>
                <div class="col gap-2 mb-4">
                  ${files.map(f => html`
                    <button class="file-card" data-go="#/file/${f.fileId}" data-risk="${f.risk}">
                      <div class="row between">
                        <span class="file-ref">${f.refNo}</span>
                        <span class="chip ${f.risk}">${f.currentOfficeShort || f.currentOfficeName}</span>
                      </div>
                      <div class="file-title">${f.title}</div>
                      <div class="tiny dim">${f.clientName || '—'} · ${f.currentStage}</div>
                    </button>`)}
                </div>` : ''}
              ${clients.length ? html`
                <div class="upper dim mb-2">Clients</div>
                <div class="col gap-2">
                  ${clients.map(c => html`
                    <button class="file-card" data-go="#/clients?focus=${c.clientId}">
                      <div class="file-title">${c.name}</div>
                      <div class="tiny dim">${[c.phone, c.village, c.mouza].filter(Boolean).join(' · ') || '—'}</div>
                    </button>`)}
                </div>` : ''}`);
          } catch (e) {
            render(out, html`<p class="small" style="color:var(--risk-critical)">${e.message}</p>`);
          }
        }, 280);
      });
      out.addEventListener('click', (e) => {
        const b = e.target.closest('[data-go]');
        if (b) { close(null); router.navigate(b.dataset.go.replace('#', '')); }
      });
    }
  });
}

/* ───────────────────────── Auth lifecycle ───────────────────────── */

export async function doLogout() {
  try { await api.logout(); } catch {}
  session.clear();
  outbox.clear();
  stopAlertPolling();
  store.set({ user: null, alerts: { list: [], unread: 0 } });
  unmountShell();
  location.hash = '';
  renderLogin({ onSuccess: afterLogin });
}

export async function afterLogin(result) {
  session.token = result.token;
  session.user = result.user;
  store.set({ user: result.user });

  if (result.mustChangePin) {
    return renderChangePin({
      firstTime: true,
      onDone: async () => { await bootApp(); enterApp(); }
    });
  }
  await bootApp();
  enterApp();
}

/**
 * Hand control to the router once a session exists. Honours a deep link the
 * user arrived on (for example from a notification), otherwise goes Today.
 */
function enterApp() {
  const deep = location.hash && location.hash.length > 2 ? location.hash : '';
  if (!deep) history.replaceState(null, '', '#/');
  router.start();
}

/* ───────────────────────── Boot ───────────────────────── */

async function loadContext() {
  const cat = await api.catalogue();
  store.set({
    catalogue: {
      offices: cat.offices || [],
      workTypes: cat.workTypes || [],
      landClasses: cat.landClasses || [],
      pattaTypes: cat.pattaTypes || [],
      partyRoles: cat.partyRoles || [],
      priorities: cat.priorities || []
    },
    settings: cat.settings || {}
  });
  theme.init(cat.settings || {});
}

async function bootApp() {
  await loadContext();
  unmountShell();
  mountShell();
  await refreshAlerts();
  startAlertPolling();
  flushOutbox();

  // Offer notifications once, gently, after the user has actually signed in.
  maybeOfferPush();
}

async function maybeOfferPush() {
  if (!store.flag('alerts.push_enabled', true)) return;
  const s = await push.refreshStatus();
  if (s.state !== 'default') return;
  if (localStorage.getItem('bt.pushAsked') === '1') return;

  setTimeout(async () => {
    const yes = await sheet({
      title: 'Get alerted on this phone',
      body: html`
        <p class="muted">Bhumi Track can notify you here the moment a file stalls — for example when it has been sitting at the DC Office for two days with no update.</p>
        <div class="banner mt-4">${icon('info', 17)}
          <span>You can change this any time in Settings → Notifications.</span></div>`,
      actions: [
        { label: 'Not now', value: false },
        { label: 'Turn on alerts', value: true, kind: 'btn-primary' }
      ]
    });
    localStorage.setItem('bt.pushAsked', '1');
    if (!yes) return;
    try {
      await push.enable();
      await push.sendTest();
      toast('Notifications are on for this device.', 'ok');
    } catch (e) {
      toast(e.message, 'err', 7000);
    }
  }, 1600);
}

/* ───────────────────────── Routes ───────────────────────── */

function guard() {
  if (!session.token) { renderLogin({ onSuccess: afterLogin }); return false; }
  if (!shellMounted) mountShell();
  return true;
}

function defineRoutes() {
  const page = (fn, title) => async (params, query, route) => {
    highlightNav(route.path);
    const root = freshViewRoot();
    if (!root) return;
    try {
      await fn(root, params, query);
    } catch (e) {
      console.error(e);
      if (e instanceof ApiError && e.code === 'UNAUTHENTICATED') return;
      render(root, html`
        <div class="card">
          <div class="banner danger">${icon('alert-circle', 18)}
            <div><strong>Could not load this page.</strong><div class="small mt-2">${e.message}</div></div>
          </div>
          <button class="btn mt-4" data-act="reload">Reload</button>
        </div>`);
    }
    root.scrollTo?.(0, 0);
    window.scrollTo(0, 0);
  };

  router.setGuard(() => guard());

  router.route('/',           page(renderDashboard));
  router.route('/attention',  page(renderAttention));
  router.route('/board',      page(renderBoard));
  router.route('/files',      page(renderFiles));
  router.route('/files/new',  page(renderNewFile));
  router.route('/file/:id',   page(renderFile));
  router.route('/alerts',     page(renderAlerts));
  router.route('/team',       page(renderTeam));
  router.route('/clients',    page(renderClients));
  router.route('/reports',    page(renderReports));
  router.route('/settings',   page(renderSettings));

  router.setNotFound((path) => {
    highlightNav('');
    setTitle('Not found');
    render(viewRoot(), html`
      <div class="card center-text">
        <h2>Page not found</h2>
        <p class="muted mt-2 mb-4">Nothing lives at <span class="mono">${path}</span>.</p>
        <a class="btn btn-primary" href="#/">Go to Today</a>
      </div>`);
  });
}

/* ───────────────────────── Setup screen ───────────────────────── */

function renderSetupNeeded(missing) {
  document.getElementById('boot')?.classList.add('gone');
  render(APP_ROOT, html`
    <div class="auth-wrap">
      <div class="auth-card" style="width:min(560px,100%)">
        <div class="auth-brand">
          <div class="brand-mark">${icon('settings', 24)}</div>
          <h1>Nearly there</h1>
          <p class="muted small mt-2">This site is deployed but not yet connected to its Google Sheet.</p>
        </div>
        <div class="banner warn">${icon('alert', 18)}
          <div>
            <strong>Missing settings</strong>
            <div class="small mt-2 mono">${missing.join(', ')}</div>
          </div>
        </div>
        <ol class="muted small mt-4" style="padding-left:20px;line-height:1.9">
          <li>Open your Google Sheet → Extensions → Apps Script.</li>
          <li>Run <span class="mono">install()</span>, then Deploy → New deployment → Web app
              (Execute as <em>Me</em>, Access <em>Anyone</em>).</li>
          <li>In Netlify → Site configuration → Environment variables, add
              <span class="mono">GAS_URL</span>, <span class="mono">API_SHARED_SECRET</span>,
              <span class="mono">VAPID_PUBLIC_KEY</span> and <span class="mono">VAPID_PRIVATE_KEY</span>.</li>
          <li>Redeploy the site.</li>
        </ol>
        <button class="btn btn-primary btn-block mt-5" data-act="reload">Check again</button>
      </div>
    </div>`);
}

/* ───────────────────────── Entry point ───────────────────────── */

async function main() {
  // Inline handlers are blocked by our Content-Security-Policy, so the
  // reload buttons are wired up here instead.
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-act="reload"]')) location.reload();
  });

  setUnauthenticatedHandler(() => {
    stopAlertPolling();
    unmountShell();
    toast('Your session expired. Please sign in again.', 'warn');
    renderLogin({ onSuccess: afterLogin });
  });

  push.registerServiceWorker();

  push.listenForMessages((msg) => {
    if (msg.type === 'notification-click' && msg.url) {
      router.navigate(String(msg.url).replace(/^#/, ''));
      refreshAlerts();
    }
    if (msg.type === 'push-received') refreshAlerts();
    if (msg.type === 'resubscribe') push.enable().catch(() => {});
  });

  defineRoutes();

  let cfg = null;
  try { cfg = await api.config(); } catch { /* offline — carry on with cache */ }

  if (cfg && !cfg.backendConfigured) {
    return renderSetupNeeded(cfg.missing || ['GAS_URL', 'API_SHARED_SECRET']);
  }

  document.getElementById('boot')?.classList.add('gone');
  setTimeout(() => document.getElementById('boot')?.remove(), 400);

  if (session.token) {
    store.set({ user: session.user });
    try {
      const me = await api.me();
      store.set({ user: me.user, settings: me.settings || {} });
      session.user = me.user;
      await bootApp();
    } catch (e) {
      if (e.code === 'UNAUTHENTICATED') { session.clear(); return renderLogin({ onSuccess: afterLogin }); }
      // Offline: run from the cached session so the staff member can still work.
      theme.init(store.get('settings'));
      mountShell();
      toast('Working offline — showing the last loaded data.', 'warn', 5000);
    }
  }

  store.set({ booted: true });
  // With no session the route guard renders the sign-in screen.
  router.start();
}

main().catch(err => {
  console.error('Boot failed', err);
  document.getElementById('boot')?.remove();
  render(APP_ROOT, html`
    <div class="auth-wrap"><div class="auth-card center-text">
      <h2>Something went wrong</h2>
      <p class="muted small mt-2 mb-4">${err.message || 'The app could not start.'}</p>
      <button class="btn btn-primary" data-act="reload">Reload</button>
    </div></div>`);
});

export { router, store, theme, push };
