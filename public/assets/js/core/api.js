/* ══════════════════════════════════════════════════════════════════════════
   API client — talks only to /api, with an offline outbox
   ══════════════════════════════════════════════════════════════════════════ */

const TOKEN_KEY = 'bt.token';
const USER_KEY  = 'bt.user';
const QUEUE_KEY = 'bt.outbox';

export class ApiError extends Error {
  constructor(code, message, detail, status) {
    super(message || 'Request failed');
    this.name = 'ApiError';
    this.code = code || 'ERROR';
    this.detail = detail;
    this.status = status || 0;
  }
}

/* ───────────────────────── Session storage ───────────────────────── */

export const session = {
  get token() { try { return localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; } },
  set token(v) { try { v ? localStorage.setItem(TOKEN_KEY, v) : localStorage.removeItem(TOKEN_KEY); } catch {} },
  get user() {
    try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch { return null; }
  },
  set user(u) {
    try { u ? localStorage.setItem(USER_KEY, JSON.stringify(u)) : localStorage.removeItem(USER_KEY); } catch {}
  },
  clear() { this.token = ''; this.user = null; }
};

/* ───────────────────────── Offline outbox ───────────────────────── */

/** Actions that are safe to replay once the signal comes back. */
const QUEUEABLE = new Set([
  'stages.update', 'files.update', 'comments.add', 'files.create',
  'clients.save', 'alerts.action', 'profile.update'
]);

function readQueue() {
  try { return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]'); } catch { return []; }
}
function writeQueue(q) {
  try { localStorage.setItem(QUEUE_KEY, JSON.stringify(q.slice(-120))); } catch {}
}

export const outbox = {
  get size() { return readQueue().length; },
  all() { return readQueue(); },
  add(action, payload) {
    const q = readQueue();
    q.push({ id: 'q' + Date.now() + Math.random().toString(36).slice(2, 7), action, payload, at: Date.now() });
    writeQueue(q);
    notify();
    return q.length;
  },
  clear() { writeQueue([]); notify(); }
};

const listeners = new Set();
export function onOutboxChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function notify() { listeners.forEach(fn => { try { fn(outbox.size); } catch {} }); }

let flushing = false;

/** Replay everything the phone could not send while it was offline. */
export async function flushOutbox() {
  if (flushing || !navigator.onLine) return { sent: 0, failed: 0 };
  const q = readQueue();
  if (!q.length) return { sent: 0, failed: 0 };

  flushing = true;
  let sent = 0, failed = 0;
  const remaining = [];

  for (const item of q) {
    try {
      await call(item.action, item.payload, { noQueue: true, timeout: 20000 });
      sent++;
    } catch (e) {
      // Permanent rejections must not block the queue forever.
      const permanent = ['SEQUENCE_BLOCKED', 'ACK_REQUIRED', 'REMARK_REQUIRED',
                         'FORBIDDEN', 'NOT_FOUND', 'BAD_INPUT', 'DUPLICATE',
                         'UNAUTHENTICATED'].includes(e.code);
      if (permanent) { failed++; }
      else if (Date.now() - item.at > 7 * 86400000) { failed++; }
      else remaining.push(item);
    }
  }

  writeQueue(remaining);
  flushing = false;
  notify();
  return { sent, failed, remaining: remaining.length };
}

/* ───────────────────────────── Core call ───────────────────────────── */

let onUnauthenticated = null;
export function setUnauthenticatedHandler(fn) { onUnauthenticated = fn; }

const inflight = new Map();

export async function call(action, payload = {}, opts = {}) {
  const { timeout = 30000, noQueue = false, dedupe = false } = opts;

  if (dedupe && inflight.has(action)) return inflight.get(action);

  const run = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);

    try {
      const res = await fetch('/api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, payload, token: session.token }),
        signal: controller.signal,
        cache: 'no-store'
      });

      let json;
      try { json = await res.json(); }
      catch { throw new ApiError('BAD_RESPONSE', 'The server sent an unreadable reply.', null, res.status); }

      if (json && json.ok) return json.data;

      const err = (json && json.error) || {};
      if (err.code === 'UNAUTHENTICATED') {
        session.clear();
        if (onUnauthenticated) onUnauthenticated();
      }
      throw new ApiError(err.code, err.message, err.detail, res.status);

    } catch (e) {
      if (e instanceof ApiError) throw e;

      const offline = !navigator.onLine || e.name === 'AbortError' || e.name === 'TypeError';
      if (offline && !noQueue && QUEUEABLE.has(action)) {
        outbox.add(action, payload);
        throw new ApiError('QUEUED',
          'No signal — saved on this phone and will sync automatically.', null, 0);
      }
      throw new ApiError(
        e.name === 'AbortError' ? 'TIMEOUT' : 'OFFLINE',
        e.name === 'AbortError'
          ? 'The server took too long to answer.'
          : 'No connection. Check your mobile data or Wi-Fi.',
        null, 0
      );
    } finally {
      clearTimeout(timer);
      if (dedupe) inflight.delete(action);
    }
  })();

  if (dedupe) inflight.set(action, run);
  return run;
}

/* ───────────────────────── Convenience wrappers ───────────────────── */

export const api = {
  call,
  config:        ()          => call('config', {}, { dedupe: true, timeout: 12000 }),
  diagnostics:   ()          => call('diagnostics', {}, { timeout: 20000 }),

  login:         (p)         => call('auth.login', p, { timeout: 25000 }),
  me:            ()          => call('auth.me'),
  logout:        ()          => call('auth.logout'),
  changePin:     (p)         => call('auth.changePin', p),
  updateProfile: (p)         => call('profile.update', p),

  catalogue:     ()          => call('catalogue', {}, { dedupe: true }),
  dashboard:     (p = {})    => call('dashboard', p),

  files:         (p = {})    => call('files.list', p),
  file:          (fileId)    => call('files.get', { fileId }),
  createFile:    (p)         => call('files.create', p),
  updateFile:    (p)         => call('files.update', p),
  deleteFile:    (fileId)    => call('files.delete', { fileId }),

  updateStage:   (p)         => call('stages.update', p),
  addStage:      (p)         => call('stages.add', p),
  removeStage:   (stageUid)  => call('stages.remove', { stageUid }),

  addComment:    (p)         => call('comments.add', p),
  nudge:         (p)         => call('nudge', p),

  alerts:        (p = {})    => call('alerts.list', p),
  alertAction:   (p)         => call('alerts.action', p),

  pushSubscribe: (p)         => call('push.subscribe', p),
  pushUnsub:     (endpoint)  => call('push.unsubscribe', { endpoint }),
  pushTest:      ()          => call('push.test'),

  clients:       (p = {})    => call('clients.list', p),
  saveClient:    (p)         => call('clients.save', p),
  deleteClient:  (clientId)  => call('clients.delete', { clientId }),

  staff:         ()          => call('staff.list'),
  createStaff:   (p)         => call('staff.create', p),
  updateStaff:   (p)         => call('staff.update', p),
  resetPin:      (p)         => call('staff.resetPin', p),
  staffSessions: ()          => call('staff.sessions'),
  revokeSessions:(staffId)   => call('staff.revoke', { staffId }),

  settings:      ()          => call('settings.all'),
  saveSettings:  (changes)   => call('settings.save', { changes }),
  saveWorkType:  (p)         => call('workTypes.save', p),
  deleteWorkType:(typeId)    => call('workTypes.delete', { typeId }),
  saveTemplates: (p)         => call('templates.save', p),
  saveOffice:    (p)         => call('offices.save', p),
  deleteOffice:  (officeId)  => call('offices.delete', { officeId }),
  saveHolidays:  (holidays)  => call('holidays.save', { holidays }),

  reports:       (kind, p={}) => call('reports', { kind, ...p }),
  exportCsv:     (p = {})    => call('export.csv', p),
  search:        (q)         => call('search', { q }),
  activity:      (p = {})    => call('activity.list', p)
};

/* Auto-flush when the signal comes back. */
window.addEventListener('online', () => { flushOutbox(); });
