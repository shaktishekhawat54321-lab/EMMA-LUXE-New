'use strict';
/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  End-to-end notification test
 * ═══════════════════════════════════════════════════════════════════════════
 *      node tools/pushtest.js
 *
 *  Wires the whole alert chain together with nothing stubbed but the two
 *  external endpoints:
 *
 *    escalation engine  →  Apps Script (real code, in-memory Sheet)
 *                       →  Netlify alerts-cron (real code)
 *                       →  RFC 8291 encryption (real code)
 *                       →  a stand-in push service that DECRYPTS the payload
 *                          with a subscription key pair we control
 *
 *  If this passes, the only thing between the owner and their phone is
 *  Google's own push service.
 * ═══════════════════════════════════════════════════════════════════════════
 */

const http = require('http');
const crypto = require('crypto');
const { loadBackend } = require('./gas-shim');
const webpush = require('../netlify/functions/lib/webpush');
const { b64u } = webpush;

let pass = 0, fail = 0;
const failures = [];
const t = (name, cond, extra) => {
  if (cond) { pass++; console.log('  \x1b[32m✓\x1b[0m ' + name); }
  else { fail++; failures.push(name); console.log('  \x1b[31m✗\x1b[0m ' + name + (extra !== undefined ? '  → ' + extra : '')); }
};
const section = s => console.log('\n\x1b[1m' + s + '\x1b[0m');

const listen = (server, port) => new Promise(r => server.listen(port, () => r(server)));
const readBody = req => new Promise(r => {
  const chunks = [];
  req.on('data', c => chunks.push(c));
  req.on('end', () => r(Buffer.concat(chunks)));
});

(async () => {
  section('1 · Set the scene');

  const be = loadBackend();
  be.run('install');

  // Set a known PIN rather than scraping the generated one.
  be.run('update_', 'Staff', 'staff_id', 'ADMIN', {
    pin_salt: 'testsalt', pin_hash: be.run('hashPin_', '2468', 'testsalt'),
    must_change_pin: '', failed_attempts: 0, locked_until: ''
  });
  be.run('invalidate_');

  const login = be.api('auth.login', { staffId: 'ADMIN', pin: '2468' });
  t('admin signs in', login.ok, login.error);
  const token = login.data.token;

  // A subscription key pair standing in for the browser's.
  const ua = crypto.createECDH('prime256v1');
  ua.generateKeys();
  const uaPublic = ua.getPublicKey();
  const authSecret = crypto.randomBytes(16);

  section('2 · Stand-in push service');

  const received = [];
  const pushService = http.createServer(async (req, res) => {
    const body = await readBody(req);
    const auth = req.headers.authorization || '';
    const entry = {
      path: req.url,
      auth,
      ttl: req.headers.ttl,
      urgency: req.headers.urgency,
      encoding: req.headers['content-encoding'],
      contentType: req.headers['content-type'],
      bytes: body.length,
      plaintext: null,
      error: null
    };

    // Decrypt exactly as a browser would.
    try {
      const salt = body.subarray(0, 16);
      const idlen = body.readUInt8(20);
      const asPublic = body.subarray(21, 21 + idlen);
      const ciphertext = body.subarray(21 + idlen);

      const hmac = (k, d) => crypto.createHmac('sha256', k).update(d).digest();
      const hkdf = (s2, ikm, info, len) =>
        hmac(hmac(s2, ikm), Buffer.concat([info, Buffer.from([1])])).subarray(0, len);

      const shared = ua.computeSecret(asPublic);
      const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]);
      const ikm = hkdf(authSecret, shared, keyInfo, 32);
      const cek = hkdf(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
      const nonce = hkdf(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12);

      const dec = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
      dec.setAuthTag(ciphertext.subarray(ciphertext.length - 16));
      const plain = Buffer.concat([
        dec.update(ciphertext.subarray(0, ciphertext.length - 16)), dec.final()
      ]);
      entry.plaintext = JSON.parse(plain.subarray(0, plain.length - 1).toString('utf8'));
    } catch (e) {
      entry.error = e.message;
    }

    received.push(entry);
    res.writeHead(201);
    res.end();
  });
  await listen(pushService, 8911);
  t('stand-in push service listening', true);

  const endpoint = 'http://localhost:8911/push/DEVICE-A';
  const sub = be.api('push.subscribe', {
    endpoint,
    p256dh: b64u.encode(uaPublic),
    auth: b64u.encode(authSecret),
    device: 'Android · Chrome'
  }, token);
  t('the admin phone is registered', sub.ok, sub.error);

  section('3 · Stand-in Apps Script endpoint');

  const SECRET = be.scriptProps.get('API_SHARED_SECRET');
  let rejectedBadKey = false;

  const gasServer = http.createServer(async (req, res) => {
    const raw = await readBody(req);
    let body = {};
    try { body = JSON.parse(raw.toString('utf8')); } catch {}
    if (body.key !== SECRET) {
      rejectedBadKey = true;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: { code: 'FORBIDDEN', message: 'bad key' } }));
    }
    let out;
    try { out = be.api(body.action, body.payload || {}, body.token || ''); }
    catch (e) { out = { ok: false, error: { code: 'SERVER_ERROR', message: e.message } }; }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(out));
  });
  await listen(gasServer, 8912);
  t('stand-in Apps Script endpoint listening', true);

  section('4 · A file goes quiet at the DC Office');

  const file = be.api('files.create', {
    typeId: 'SALE_PERMISSION', clientName: 'Nabajyoti Enterprise',
    dagNo: '1207', village: 'Panikhaiti', circle: 'Guwahati', assignedTo: 'ADMIN'
  }, token);
  t('file opened', file.ok, file.error);

  const detail = be.api('files.get', { fileId: file.data.fileId }, token).data;
  for (const s of detail.stages) {
    if (s.officeId === 'DC') break;
    const p = { stageUid: s.stageUid, status: 'completed' };
    if (s.requiresAck) p.ackNo = 'ACK-' + s.seq;
    be.api('stages.update', p, token);
  }
  const dcStage = detail.stages.find(s => s.officeId === 'DC');
  const lodged = be.api('stages.update', {
    stageUid: dcStage.stageUid, status: 'submitted', ackNo: 'DC/CASE/2026/441'
  }, token);
  t('lodged at the DC Office with a case number', lodged.ok, lodged.error);

  be.advanceDays(3);
  be.run('invalidate_');

  section('5 · Run the real Netlify scheduled function');

  const vapid = webpush.generateVAPIDKeys();
  process.env.GAS_URL = 'http://localhost:8912';
  process.env.API_SHARED_SECRET = SECRET;
  process.env.VAPID_PUBLIC_KEY = vapid.publicKey;
  process.env.VAPID_PRIVATE_KEY = vapid.privateKey;
  process.env.VAPID_SUBJECT = 'mailto:owner@example.com';

  const cron = require('../netlify/functions/alerts-cron');
  const report = await cron.run({ scan: true });

  t('the scan ran against the backend', report.scan && report.scan.scanned >= 1,
    JSON.stringify(report.scan));
  t('it found the quiet file', report.scan && report.scan.noUpdate >= 1,
    JSON.stringify(report.scan));
  t('it had messages to deliver', report.messages >= 1, JSON.stringify({
    messages: report.messages, devices: report.devices, errors: report.errors
  }));
  t('it delivered to the phone', report.delivered >= 1, JSON.stringify(report));
  t('nothing failed', report.failed === 0 && report.errors.length === 0,
    JSON.stringify(report.errors));
  t('the shared secret was accepted', rejectedBadKey === false);

  section('6 · What the phone actually received');

  t('a push arrived', received.length >= 1, String(received.length));
  const msg = received[0];

  if (msg) {
    t('it decrypted successfully', msg.plaintext !== null, msg.error);
    t('Content-Encoding is aes128gcm', msg.encoding === 'aes128gcm', msg.encoding);
    t('Content-Type is a binary stream', msg.contentType === 'application/octet-stream', msg.contentType);
    t('a TTL was set', Number(msg.ttl) > 0, msg.ttl);
    t('urgency is high for a serious alert', msg.urgency === 'high', msg.urgency);
    t('the VAPID header is well formed',
      /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]+$/.test(msg.auth), msg.auth && msg.auth.slice(0, 50));

    const jwt = (msg.auth.match(/t=([^,]+)/) || [])[1] || '';
    const payload = jwt ? JSON.parse(b64u.decode(jwt.split('.')[1])) : {};
    t('the JWT audience is the push service origin',
      payload.aud === 'http://localhost:8911', payload.aud);
    t('the JWT carries the contact subject',
      payload.sub === 'mailto:owner@example.com', payload.sub);

    const p = msg.plaintext || {};
    console.log('\n    ── what would appear on the phone ──');
    console.log('    ' + (p.title || ''));
    console.log('    ' + (p.body || ''));
    console.log('    ────────────────────────────────────\n');

    t('the title names the file', /BT-\d{4}-\d{4}/.test(p.title || ''), p.title);
    t('the title names the office', /DC|Deputy Commissioner/i.test(p.title || ''), p.title);
    t('the body says how long it has been quiet', /day/i.test(p.body || ''), p.body);
    t('the body quotes the case number', String(p.body).includes('DC/CASE/2026/441'), p.body);
    t('it deep-links to the file', String(p.url).includes('#/file/'), p.url);
    t('severity is carried through', ['high', 'critical'].includes(p.severity), p.severity);
    t('it asks to stay on screen', p.requireInteraction === true, String(p.requireInteraction));
    t('the payload is small enough for every push service',
      JSON.stringify(p).length < 3000, String(JSON.stringify(p).length));
  }

  section('7 · It does not nag');

  const second = await cron.run({ scan: true });
  t('a second run sends nothing new', second.delivered === 0,
    JSON.stringify({ delivered: second.delivered, messages: second.messages }));
  t('still only one push received', received.length === 1, String(received.length));

  const alertRow = be.run('filter_', 'Alerts', a => String(a.kind) === 'no_update')[0];
  t('the alert is marked sent in the Sheet', String(alertRow.status) === 'sent', alertRow && alertRow.status);
  t('its sent timestamp was recorded', !!String(alertRow.sent_at));

  section('8 · A dead subscription is retired');

  // Replace the service with one that reports the subscription is gone.
  await new Promise(r => pushService.close(r));
  const goneService = http.createServer((req, res) => { res.writeHead(410); res.end(); });
  await listen(goneService, 8911);

  be.run('raiseAlert_', {
    kind: 'stage_overdue', severity: 'high', file_id: file.data.fileId,
    file_ref: 'BT-TEST', title: 'Second alert', body: 'x',
    target_role: 'admin', fingerprint: 'second-' + Date.now()
  });

  const third = await cron.run({ scan: false });
  t('the push service reported the subscription gone', third.expired >= 1, JSON.stringify(third));
  t('the device was deactivated in the Sheet', (() => {
    const s2 = be.run('readTable_', 'PushSubs')[0];
    return !String(s2.active);
  })());

  await new Promise(r => goneService.close(r));
  await new Promise(r => gasServer.close(r));

  console.log('\n' + '─'.repeat(64));
  if (fail) {
    console.log(`\x1b[31m✗ ${fail} failed\x1b[0m, \x1b[32m${pass} passed\x1b[0m\n  ` + failures.join('\n  '));
    process.exit(1);
  }
  console.log(`\x1b[32m✓ All ${pass} end-to-end notification checks passed\x1b[0m`);
  process.exit(0);
})().catch(e => { console.error('\nCrashed:', e); process.exit(1); });
