/* ══════════════════════════════════════════════════════════════════════════
   UI kit — safe templating, icons, toasts, sheets, formatters
   ══════════════════════════════════════════════════════════════════════════ */

/* ───────────────────── Safe templating ───────────────────── */

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, c => ESCAPES[c]);
}

const RAW = Symbol('raw');

/** Mark a string as already-safe HTML. */
export function raw(s) { return { [RAW]: String(s) }; }

function serialize(v) {
  if (v == null || v === false || v === true) return '';
  if (Array.isArray(v)) return v.map(serialize).join('');
  if (typeof v === 'object' && RAW in v) return v[RAW];
  return esc(v);
}

/**
 * Tagged template that escapes every interpolation unless it came from
 * html`` or raw(). Nesting composes safely.
 */
export function html(strings, ...vals) {
  let out = strings[0];
  for (let i = 0; i < vals.length; i++) out += serialize(vals[i]) + strings[i + 1];
  return raw(out);
}

export function render(target, content) {
  const node = typeof target === 'string' ? document.querySelector(target) : target;
  if (!node) return null;
  node.innerHTML = serialize(content);
  return node;
}

export const $  = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/** Event delegation: on(root, 'click', '[data-x]', handler) */
export function on(root, type, selector, handler) {
  const node = typeof root === 'string' ? document.querySelector(root) : root;
  if (!node) return () => {};
  const fn = (e) => {
    const match = e.target.closest(selector);
    if (match && node.contains(match)) handler(e, match);
  };
  node.addEventListener(type, fn);
  return () => node.removeEventListener(type, fn);
}

/* ───────────────────────── Icons ─────────────────────────── */

const PATHS = {
  home: 'M3 10.5 12 3l9 7.5M5 9.5V21h5v-6h4v6h5V9.5',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z',
  layers: 'm12 2 9 5-9 5-9-5 9-5Zm9 10-9 5-9-5m18 5-9 5-9-5',
  files: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M9 13h6M9 17h6',
  'file-text': 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M9 13h6M9 17h4',
  'file-signature': 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 18s1-3 2.5-3 1.5 2 3 2 2.5-2 2.5-2',
  bell: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
  'bell-off': 'M8.7 3A6 6 0 0 1 18 8c0 2.3.3 4 .8 5.3M18.6 18.6A1 1 0 0 1 18 19H3s3-2 3-9c0-.7.1-1.3.3-2M2 2l20 20M13.7 21a2 2 0 0 1-3.4 0',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
  'user-check': 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM16 11l2 2 4-4',
  'user-plus': 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM19 8v6M22 11h-6',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM21 21l-4.3-4.3',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  x: 'M18 6 6 18M6 6l12 12',
  check: 'M20 6 9 17l-5-5',
  'check-circle': 'M22 11.1V12a10 10 0 1 1-5.9-9.1M22 4 12 14l-3-3',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 6v6l4 2',
  alert: 'm10.3 3.9-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3l-8-14a2 2 0 0 0-3.4 0ZM12 9v4M12 17h.01',
  'alert-circle': 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 8v4M12 16h.01',
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 16v-4M12 8h.01',
  building: 'M3 21h18M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16M9 7h1M9 11h1M9 15h1M14 7h1M14 11h1M14 15h1',
  landmark: 'M3 21h18M5 21V10M19 21V10M9 21v-6h6v6M2 10h20L12 3 2 10Z',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z',
  city: 'M3 21h18M5 21V7l5-4v18M19 21V11l-5-4M9 9h.01M9 13h.01M9 17h.01',
  'map-pin': 'M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0ZM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  map: 'm9 3 6 3 6-3v15l-6 3-6-3-6 3V6l6-3Zm0 0v15m6-12v15',
  stamp: 'M5 22h14M6 18h12v-2a4 4 0 0 0-1.6-3.2A4 4 0 0 1 15 9.5V7a3 3 0 0 0-6 0v2.5c0 1.3-.6 2.5-1.4 3.3A4 4 0 0 0 6 16v2Z',
  scale: 'M12 3v18M7 7l-4 7h8l-4-7ZM17 7l-4 7h8l-4-7ZM5 21h14M12 3l5 4M12 3 7 7',
  gavel: 'm14 13-7.5 7.5a2.1 2.1 0 0 1-3-3L11 10M15 6l3 3M12.5 3.5 20.5 11.5M10.5 5.5l8 8M3 21h8',
  bank: 'M3 10h18M5 10v8M9 10v8M15 10v8M19 10v8M2 21h20M12 2 2 8h20L12 2Z',
  ruler: 'M21.3 8.7 8.7 21.3a1 1 0 0 1-1.4 0l-4.6-4.6a1 1 0 0 1 0-1.4L15.3 2.7a1 1 0 0 1 1.4 0l4.6 4.6a1 1 0 0 1 0 1.4ZM7.5 10.5l2 2M10.5 7.5l2 2M13.5 4.5l2 2M4.5 13.5l2 2',
  key: 'M15.5 7.5a4.5 4.5 0 1 1-4.3 5.8L4 20.5 2 18.5l1.5-1.5 1.5 1.5 1.5-1.5-1.5-1.5 4.7-4.7A4.5 4.5 0 0 1 15.5 7.5Zm1.5 3h.01',
  repeat: 'm17 2 4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v2a4 4 0 0 1-4 4H3',
  split: 'M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5',
  copy: 'M20 9h-9a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2ZM5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1',
  edit: 'M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M18.5 2.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5Z',
  trash: 'M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6',
  chart: 'M3 3v18h18M7 16V10M12 16V6M17 16v-4',
  'trending-up': 'm22 7-8.5 8.5-5-5L2 17M16 7h6v6',
  handshake: 'm11 17 2 2a1 1 0 1 0 3-3M14 14l2.5 2.5a1 1 0 1 0 3-3l-3.9-3.9a2 2 0 0 1 0-2.8l.8-.8a2 2 0 0 1 2.8 0L21 7M18 12l-5.3-5.3a2 2 0 0 0-2.8 0L7 9.6a2 2 0 0 0 0 2.8L9 14M3 7l3-3',
  network: 'M9 2h6v6H9zM2 16h6v6H2zM16 16h6v6h-6zM12 8v4M6 16v-2a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2',
  send: 'M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z',
  megaphone: 'm3 11 18-5v12L3 14v-3ZM11.6 16.8a3 3 0 1 1-5.8-1.6M3 11v3a2 2 0 0 0 2 2h1',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
  refresh: 'M21 2v6h-6M3 22v-6h6M3.5 9a9 9 0 0 1 14.8-3.4L21 8M21 15a9 9 0 0 1-14.8 3.4L3 16',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  lock: 'M19 11H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2ZM7 11V7a5 5 0 0 1 10 0v4',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10ZM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  palette: 'M12 22a10 10 0 1 1 0-20c5 0 9 3.6 9 8 0 3-2.4 5-5 5h-2a2 2 0 0 0-1.4 3.4c.3.3.4.7.4 1.1A2.5 2.5 0 0 1 12 22ZM7.5 11a1 1 0 1 0 0-2 1 1 0 0 0 0 2ZM12 8a1 1 0 1 0 0-2 1 1 0 0 0 0 2ZM16.5 11a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z',
  phone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2 4.2 2 2 0 0 1 4 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.1a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z',
  menu: 'M3 12h18M3 6h18M3 18h18',
  chevronRight: 'm9 18 6-6-6-6',
  chevronLeft: 'm15 18-6-6 6-6',
  chevronDown: 'm6 9 6 6 6-6',
  arrowLeft: 'M19 12H5M12 19l-7-7 7-7',
  arrowRight: 'M5 12h14M12 5l7 7-7 7',
  play: 'm6 3 14 9-14 9V3Z',
  pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  filter: 'M22 3H2l8 9.5V19l4 2v-8.5L22 3Z',
  calendar: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z',
  inbox: 'M22 12h-6l-2 3h-4l-2-3H2M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1Z',
  wifi: 'M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M2 9a15 15 0 0 1 20 0M12 20h.01',
  'wifi-off': 'M2 2l20 20M8.5 16a5 5 0 0 1 7 0M5 12.5a10 10 0 0 1 4-2.5M2 9a15 15 0 0 1 4.4-2.8M16.8 10.3a10 10 0 0 1 2.2 2.2M12 20h.01',
  sparkle: 'M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4L12 3ZM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z',
  flag: 'M4 22V4M4 4h11l-1 3 1 3H4M15 4h5v9h-6',
  note: 'M15 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h9l7-7V5a2 2 0 0 0-2-2ZM21 14h-5a2 2 0 0 0-2 2v5',
  pause_circle: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM10 9v6M14 9v6',
  'eye': 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z'
};

export function icon(name, size = 18, extraClass = '') {
  const d = PATHS[name] || PATHS.info;
  const parts = d.split(/(?=M)/).filter(Boolean);
  const body = parts.map(p => `<path d="${p.trim()}"/>`).join('');
  return raw(
    `<svg class="icn ${esc(extraClass)}" width="${+size}" height="${+size}" viewBox="0 0 24 24" ` +
    `fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" ` +
    `stroke-linejoin="round" aria-hidden="true">${body}</svg>`
  );
}

export const hasIcon = (n) => Object.prototype.hasOwnProperty.call(PATHS, n);

/* ───────────────────────── Toasts ────────────────────────── */

let toastHost = null;

function ensureToastHost() {
  if (!toastHost) {
    toastHost = document.createElement('div');
    toastHost.className = 'toast-stack';
    toastHost.setAttribute('role', 'status');
    toastHost.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastHost);
  }
  return toastHost;
}

export function toast(message, kind = '', ms = 3600) {
  const host = ensureToastHost();
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  const ic = kind === 'err' ? 'alert-circle' : kind === 'ok' ? 'check-circle' : 'info';
  el.innerHTML = serialize(html`${icon(ic, 18)}<span class="grow">${message}</span>`);
  host.appendChild(el);
  const kill = () => {
    el.style.transition = 'opacity .2s, transform .2s';
    el.style.opacity = '0';
    el.style.transform = 'translateY(8px)';
    setTimeout(() => el.remove(), 220);
  };
  const timer = setTimeout(kill, ms);
  el.addEventListener('click', () => { clearTimeout(timer); kill(); });
  return kill;
}

/* ───────────────────────── Sheets (modals) ───────────────── */

let openSheets = 0;

/**
 * Show a modal. `opts.body` is html``; `opts.actions` is an array of
 * { label, kind, value, primary }. Resolves with the chosen value, or null.
 */
export function sheet(opts = {}) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'sheet-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');

    const actions = opts.actions || [{ label: 'Close', value: null }];
    backdrop.innerHTML = serialize(html`
      <div class="sheet ${opts.wide ? 'wide' : ''}">
        ${opts.title ? html`
          <div class="sheet-head">
            <div class="grow">
              <h2>${opts.title}</h2>
              ${opts.subtitle ? html`<div class="small muted mt-2">${opts.subtitle}</div>` : ''}
            </div>
            <button class="btn btn-ghost btn-icon btn-sm" data-sheet-close aria-label="Close">
              ${icon('x', 18)}
            </button>
          </div>` : ''}
        <div class="sheet-body">${opts.body || ''}</div>
        ${actions.length ? html`
          <div class="sheet-foot">
            ${actions.map((a, i) => html`
              <button class="btn ${a.kind || (a.primary ? 'btn-primary' : '')}" data-sheet-act="${i}">
                ${a.label}
              </button>`)}
          </div>` : ''}
      </div>`);

    const close = (value) => {
      document.removeEventListener('keydown', onKey);
      backdrop.remove();
      openSheets--;
      if (openSheets <= 0) { document.body.style.overflow = ''; openSheets = 0; }
      resolve(value);
    };

    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(null); }
    };

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop && opts.dismissible !== false) return close(null);
      const closeBtn = e.target.closest('[data-sheet-close]');
      if (closeBtn) return close(null);
      const act = e.target.closest('[data-sheet-act]');
      if (act) {
        const a = actions[+act.dataset.sheetAct];
        if (a.onClick) {
          const r = a.onClick(backdrop, close);
          if (r === false) return;
        }
        if (a.keepOpen) return;
        return close(a.value === undefined ? a.label : a.value);
      }
    });

    document.addEventListener('keydown', onKey);
    document.body.appendChild(backdrop);
    document.body.style.overflow = 'hidden';
    openSheets++;

    if (opts.onMount) opts.onMount(backdrop, close);
    const focusTarget = backdrop.querySelector('[autofocus], input, textarea, select, button');
    if (focusTarget && !opts.noAutofocus) setTimeout(() => focusTarget.focus(), 60);
  });
}

export function confirmSheet(title, message, { danger = false, confirmLabel = 'Confirm' } = {}) {
  return sheet({
    title,
    body: html`<p class="muted">${message}</p>`,
    actions: [
      { label: 'Cancel', value: false },
      { label: confirmLabel, value: true, kind: danger ? 'btn-danger' : 'btn-primary' }
    ]
  });
}

/* ───────────────────────── Formatters ───────────────────────── */

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

export function fmtDate(iso, withYear = true) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d)) return '—';
  const y = d.getFullYear() === new Date().getFullYear() && !withYear ? '' : ' ' + d.getFullYear();
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${y}`;
}

export function fmtDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d)) return '—';
  return `${d.getDate()} ${MONTHS[d.getMonth()]}, ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
}

export function timeAgo(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d)) return '—';
  const s = (Date.now() - d.getTime()) / 1000;
  if (s < 45) return 'just now';
  if (s < 3600) return Math.round(s / 60) + 'm ago';
  if (s < 86400) return Math.round(s / 3600) + 'h ago';
  if (s < 604800) return Math.round(s / 86400) + 'd ago';
  return fmtDate(iso, false);
}

export function days(n) {
  const v = Math.round(Number(n) || 0);
  return v + (v === 1 ? ' day' : ' days');
}

export function initials(name) {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function colourFor(seed) {
  const palette = ['#6366f1','#0ea5e9','#14b8a6','#22c55e','#f59e0b','#f97316','#ef4444','#ec4899','#8b5cf6','#64748b'];
  let h = 0;
  const s = String(seed || '');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return palette[h % palette.length];
}

export function avatar(name, colour, size = '') {
  return html`<span class="avatar ${size}" style="--av-c:${colour || colourFor(name)}"
                     title="${name || ''}">${initials(name)}</span>`;
}

export const RISK_LABEL = {
  ok: 'On track', warn: 'Due soon', overdue: 'Overdue',
  critical: 'Critical', stale: 'No update', hold: 'On hold'
};

export function riskChip(risk, extra) {
  const r = risk || 'ok';
  return html`<span class="chip ${r}"><i class="chip-dot"></i>${RISK_LABEL[r] || r}${extra ? ' · ' + extra : ''}</span>`;
}

export const STAGE_LABEL = {
  pending: 'Not started', in_progress: 'In progress', submitted: 'At office',
  awaiting: 'Awaiting', completed: 'Done', blocked: 'Blocked', skipped: 'Skipped'
};

export function num(n) {
  return new Intl.NumberFormat('en-IN').format(Math.round(Number(n) || 0));
}

export function money(n) {
  const v = Number(n) || 0;
  return '₹' + new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(v);
}

/** Read every [name] field inside a container into a plain object. */
export function formData(root) {
  const out = {};
  $$('[name]', root).forEach(el => {
    const k = el.getAttribute('name');
    if (el.type === 'checkbox') out[k] = el.checked;
    else if (el.type === 'number') out[k] = el.value === '' ? '' : Number(el.value);
    else out[k] = el.value;
  });
  return out;
}

export function debounce(fn, ms = 260) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export function skeleton(rows = 4) {
  return html`<div class="col gap-2">
    ${Array.from({ length: rows }, (_, i) =>
      html`<div class="skel" style="height:${i === 0 ? 64 : 56}px"></div>`)}
  </div>`;
}

export function emptyState(iconName, title, text, action) {
  return html`<div class="empty">
    <div class="empty-icon">${icon(iconName, 26)}</div>
    <h3>${title}</h3>
    ${text ? html`<p class="small mt-2">${text}</p>` : ''}
    ${action ? html`<div class="mt-4">${action}</div>` : ''}
  </div>`;
}
