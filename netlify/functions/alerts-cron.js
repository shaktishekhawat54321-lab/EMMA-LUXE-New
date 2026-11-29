'use strict';
/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  alerts-cron — the thing that makes the admin's phone buzz
 * ═══════════════════════════════════════════════════════════════════════════
 *  Scheduled in netlify.toml (every 15 minutes). Each run:
 *
 *    1. asks the backend to re-score every live file and raise alerts
 *    2. collects the alerts that still need delivering, with their devices
 *    3. encrypts and posts each one to the browser's push service
 *    4. tells the backend what was delivered and which devices are dead
 *
 *  Can also be invoked manually: POST /api/../alerts-cron with
 *  { secret: CRON_SECRET } — useful for testing without waiting.
 * ═══════════════════════════════════════════════════════════════════════════
 */

const gas = require('./lib/gas');
const webpush = require('./lib/webpush');

const URGENCY = { critical: 'high', high: 'high', warn: 'normal', info: 'low', success: 'low' };
const MAX_PARALLEL = 8;

async function pool(items, worker, size = MAX_PARALLEL) {
  const out = [];
  let i = 0;
  const runners = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
  return out;
}

/** Keep the push payload small — push services cap it at ~4 KB. */
function buildPayload(msg) {
  const body = String(msg.body || '');
  return JSON.stringify({
    title: String(msg.title || 'Bhumi Track').slice(0, 120),
    body: body.length > 300 ? body.slice(0, 297) + '…' : body,
    tag: String(msg.tag || msg.alertId || '').slice(0, 60),
    url: String(msg.url || '#/alerts'),
    severity: msg.severity || 'warn',
    kind: msg.kind || '',
    ref: msg.fileRef || '',
    alertId: msg.alertId || '',
    requireInteraction: Boolean(msg.requireInteraction),
    ts: Date.now()
  });
}

async function run({ scan = true } = {}) {
  const started = Date.now();
  const report = {
    ranAt: new Date().toISOString(),
    scan: null, messages: 0, devices: 0,
    delivered: 0, failed: 0, expired: 0, errors: []
  };

  const missing = gas.missingConfig();
  if (missing.length) {
    report.errors.push('Not configured: ' + missing.join(', '));
    return report;
  }

  /* 1 ── re-score and raise */
  if (scan) {
    const scanRes = await gas.call('cron.scan', {}, '', 50000);
    report.scan = scanRes.ok ? scanRes.data : null;
    if (!scanRes.ok) report.errors.push('scan: ' + (scanRes.error && scanRes.error.message));
  }

  /* 2 ── collect what needs delivering */
  const pending = await gas.call('cron.pending', {}, '', 25000);
  if (!pending.ok) {
    report.errors.push('pending: ' + (pending.error && pending.error.message));
    return report;
  }

  const messages = (pending.data && pending.data.messages) || [];
  const markIds = (pending.data && pending.data.markIds) || [];
  report.messages = messages.length;
  report.inQuiet = Boolean(pending.data && pending.data.inQuiet);

  const cfg = gas.config();
  if (!cfg.vapidPublic || !cfg.vapidPrivate) {
    report.errors.push('VAPID keys are not set — run `npm run vapid` and add them to Netlify.');
    return report;
  }

  /* 3 ── deliver */
  const jobs = [];
  for (const msg of messages) {
    const payload = buildPayload(msg);
    for (const d of msg.devices || []) {
      jobs.push({ msg, device: d, payload });
    }
  }
  report.devices = jobs.length;

  const delivered = new Set();
  const expired = new Set();
  const okSubs = new Set();

  await pool(jobs, async (job) => {
    const res = await webpush.sendNotification(
      { endpoint: job.device.endpoint, keys: { p256dh: job.device.p256dh, auth: job.device.auth } },
      job.payload,
      {
        vapidPublicKey: cfg.vapidPublic,
        vapidPrivateKey: cfg.vapidPrivate,
        vapidSubject: cfg.vapidSubject,
        ttl: job.msg.severity === 'critical' ? 172800 : 86400,
        urgency: URGENCY[job.msg.severity] || 'normal',
        topic: job.msg.tag ? job.msg.tag.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) : null
      }
    );

    if (res.ok) {
      report.delivered++;
      delivered.add(job.msg.alertId);
      okSubs.add(job.device.subId);
    } else if (res.expired) {
      report.expired++;
      expired.add(job.device.subId);
    } else {
      report.failed++;
      if (report.errors.length < 12) {
        report.errors.push(`${job.msg.alertId}: ${res.error || 'HTTP ' + res.status}`);
      }
    }
  });

  /* 4 ── report back */
  const marked = await gas.call('cron.marked', {
    delivered: [...delivered],
    expired: [...expired],
    okSubs: [...okSubs],
    markIds
  }, '', 25000);
  if (!marked.ok) report.errors.push('marked: ' + (marked.error && marked.error.message));

  report.ms = Date.now() - started;
  return report;
}

exports.handler = async (event) => {
  // Manual invocation needs the cron secret when one is configured.
  if (event && event.httpMethod === 'POST') {
    const want = gas.config().cronSecret;
    let given = '';
    try { given = (JSON.parse(event.body || '{}').secret) || ''; } catch (_) {}
    if (want && given !== want) {
      return {
        statusCode: 403,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ok: false, error: 'Bad cron secret.' })
      };
    }
  }

  let report;
  try {
    report = await run({ scan: true });
  } catch (e) {
    report = { ranAt: new Date().toISOString(), errors: ['fatal: ' + e.message] };
  }

  console.log('[alerts-cron]', JSON.stringify(report));

  return {
    statusCode: 200,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ok: true, data: report })
  };
};

exports.run = run;
