'use strict';
/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  /api — the only door into the system
 * ═══════════════════════════════════════════════════════════════════════════
 *  The browser never sees the Google Apps Script URL or the shared secret.
 *  Everything the app does passes through here.
 * ═══════════════════════════════════════════════════════════════════════════
 */

const gas = require('./lib/gas');

/* Per-instance rate limiting. Resets on cold start, which is fine — it is a
   brake on runaway clients and PIN guessing, not a security boundary. */
const buckets = new Map();
const WINDOW_MS = 60000;
const LIMITS = { 'auth.login': 12, default: 240 };

function rateLimited(ip, action) {
  const now = Date.now();
  const key = ip + '|' + (action === 'auth.login' ? 'login' : 'all');
  const limit = LIMITS[action] || LIMITS.default;
  let b = buckets.get(key);
  if (!b || now - b.start > WINDOW_MS) { b = { start: now, n: 0 }; buckets.set(key, b); }
  b.n++;
  if (buckets.size > 5000) buckets.clear();
  return b.n > limit;
}

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store, max-age=0',
  'X-Content-Type-Options': 'nosniff'
};

const reply = (statusCode, obj) => ({
  statusCode,
  headers: JSON_HEADERS,
  body: JSON.stringify(obj)
});

/** Actions the browser is never allowed to invoke directly. */
const BLOCKED = new Set(['cron.scan', 'cron.pending', 'cron.marked']);

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: JSON_HEADERS };
  if (event.httpMethod !== 'POST') {
    return reply(405, { ok: false, error: { code: 'METHOD', message: 'POST only.' } });
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch (_) {
    return reply(400, { ok: false, error: { code: 'BAD_JSON', message: 'Malformed request.' } });
  }

  const action = String(body.action || '');
  const token = String(body.token || '');
  const payload = body.payload || {};

  const ip = (event.headers['x-nf-client-connection-ip']
           || event.headers['client-ip']
           || (event.headers['x-forwarded-for'] || '').split(',')[0]
           || 'unknown').trim();

  if (rateLimited(ip, action)) {
    return reply(429, {
      ok: false,
      error: { code: 'RATE_LIMIT', message: 'Too many requests. Wait a minute and try again.' }
    });
  }

  if (BLOCKED.has(action)) {
    return reply(403, { ok: false, error: { code: 'FORBIDDEN', message: 'Not available.' } });
  }

  /* ── Answered here, without touching the Sheet ────────────────────────── */
  if (action === 'config') {
    const c = gas.config();
    const missing = gas.missingConfig();
    if (!c.vapidPublic) missing.push('VAPID_PUBLIC_KEY');
    return reply(200, {
      ok: true,
      data: {
        vapidPublicKey: c.vapidPublic,
        pushAvailable: Boolean(c.vapidPublic && c.vapidPrivate),
        backendConfigured: missing.length === 0,
        missing,
        serverTime: new Date().toISOString()
      }
    });
  }

  if (action === 'diagnostics') {
    const missing = gas.missingConfig();
    const health = missing.length ? null : await gas.call('health', {}, '', 12000);
    return reply(200, {
      ok: true,
      data: {
        missing,
        backend: health,
        pushConfigured: Boolean(gas.config().vapidPublic && gas.config().vapidPrivate),
        serverTime: new Date().toISOString()
      }
    });
  }

  /* ── Everything else is forwarded ─────────────────────────────────────── */
  const missing = gas.missingConfig();
  if (missing.length) {
    return reply(503, {
      ok: false,
      error: {
        code: 'NOT_CONFIGURED',
        message: 'This site is not connected to its data yet. Missing: ' + missing.join(', '),
        detail: missing
      }
    });
  }

  // Pass the device fingerprint through so sessions are identifiable.
  if (action === 'auth.login' || action === 'push.subscribe') {
    payload.userAgent = payload.userAgent || event.headers['user-agent'] || '';
  }

  const result = await gas.call(action, payload, token);

  let status = 200;
  if (!result.ok && result.error) {
    const code = result.error.code;
    if (code === 'UNAUTHENTICATED') status = 401;
    else if (code === 'FORBIDDEN') status = 403;
    else if (code === 'NOT_FOUND') status = 404;
    else if (code === 'RATE_LIMIT' || code === 'LOCKED') status = 429;
    else if (code === 'TIMEOUT' || code === 'NETWORK' || code === 'GAS_NOT_PUBLIC') status = 502;
    else if (String(code).startsWith('BACKEND_')) status = 502;
  }

  return reply(status, result);
};
