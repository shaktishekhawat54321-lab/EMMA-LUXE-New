'use strict';
/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  Local preview server — development only
 * ═══════════════════════════════════════════════════════════════════════════
 *      node tools/mockserver.js [port]
 *
 *  Serves public/ and answers /api using the REAL Apps Script backend running
 *  in-process through the shim. Lets you click through the whole app without
 *  a Google Sheet or a Netlify deploy.
 *
 *  Pass --seed to pre-populate realistic files.
 * ═══════════════════════════════════════════════════════════════════════════
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const { loadBackend } = require('./gas-shim');

const PORT = Number(process.argv.find(a => /^\d+$/.test(a))) || 8787;
const SEED = process.argv.includes('--seed');
const PUBLIC = path.join(__dirname, '..', 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

const be = loadBackend();

/* ── Install and seed ───────────────────────────────────────────────────── */

const installMsg = be.run('install');
const adminPin = (/PIN:\s+(\d{4})/.exec(installMsg) || [])[1];

let seedReport = '';
if (SEED) {
  const admin = be.api('auth.login', { staffId: 'ADMIN', pin: adminPin });
  const tok = admin.data.token;
  be.api('auth.changePin', { newPin: '1357' }, tok);
  const tok2 = be.api('auth.login', { staffId: 'ADMIN', pin: '1357' }).data.token;

  const people = [
    ['RAJU01', 'Raju Kalita', 'staff', 'Field Executive'],
    ['BINA02', 'Bina Sarma', 'staff', 'Documentation'],
    ['DIPU03', 'Dipankar Nath', 'manager', 'Office Manager']
  ];
  people.forEach(([id, name, role, desig]) =>
    be.api('staff.create', { staffId: id, name, role, designation: desig, pin: '2468' }, tok2));

  const files = [
    { typeId: 'BUYER_SELLER_AFF', clientName: 'Pranab Das', counterparty: 'Jitu Bora',
      copattadars: 'Rumi Bora, Hiren Bora', pattaNo: 'PP-118', dagNo: '452',
      village: 'Sonapur', mouza: 'Dimoria', circle: 'Sonapur',
      landClass: 'Faringati (dry / high land)', areaBigha: 2, areaKatha: 1,
      priority: 'High', assignedTo: 'RAJU01', advance: 3, lodgeAt: null },
    { typeId: 'SALE_PERMISSION', clientName: 'Nabajyoti Enterprise', pattaNo: 'PP-77',
      dagNo: '1207', village: 'Panikhaiti', mouza: 'Beltola', circle: 'Guwahati',
      landClass: 'Rupit (wet paddy)', areaBigha: 5, priority: 'Urgent',
      assignedTo: 'RAJU01', advance: 9, lodgeAt: 'DC' },
    { typeId: 'RECLASSIFICATION', clientName: 'Sangita Kalita', pattaNo: 'PP-233',
      dagNo: '904', village: 'Changsari', mouza: 'Rangmahal', circle: 'Rangiya',
      landClass: 'Rupit (wet paddy)', areaBigha: 3, assignedTo: 'BINA02',
      advance: 6, lodgeAt: 'LAT_MANDAL' },
    { typeId: 'PARTITION', clientName: 'Deka family',
      copattadars: 'Bhupen Deka, Mina Deka, Raju Deka, Anita Deka',
      pattaNo: 'PP-19', dagNo: '331', village: 'Hajo', mouza: 'Bongshor', circle: 'Hajo',
      assignedTo: 'BINA02', advance: 4, lodgeAt: 'COPATTADAR' },
    { typeId: 'NEC_FORM50', clientName: 'Imran Hussain', pattaNo: 'PP-402', dagNo: '55',
      village: 'Jalukbari', mouza: 'Guwahati', circle: 'Guwahati',
      assignedTo: 'RAJU01', advance: 4, lodgeAt: 'SRO' },
    { typeId: 'MUTATION', clientName: 'Ratan Baruah', pattaNo: 'PP-61', dagNo: '780',
      village: 'Azara', mouza: 'Ramcharani', circle: 'Guwahati',
      assignedTo: 'DIPU03', advance: 3, lodgeAt: 'CIRCLE' },
    { typeId: 'LAND_CLASS', clientName: 'Momita Begum', pattaNo: 'PP-300', dagNo: '12',
      village: 'Boko', circle: 'Boko', assignedTo: 'BINA02', advance: 2, lodgeAt: null },
    { typeId: 'SALE_DEED_REG', clientName: 'Hiren Medhi', pattaNo: 'PP-91', dagNo: '220',
      village: 'Mirza', circle: 'Palasbari', assignedTo: 'DIPU03', advance: 5, lodgeAt: 'SRO' }
  ];

  const made = [];
  files.forEach(spec => {
    const r = be.api('files.create', spec, tok2);
    if (!r.ok) return;
    const id = r.data.fileId;
    const d = be.api('files.get', { fileId: id }, tok2).data;
    for (let i = 0; i < Math.min(spec.advance, d.stages.length - 1); i++) {
      const st = d.stages[i];
      const p = { stageUid: st.stageUid, status: 'completed' };
      if (st.requiresAck) p.ackNo = 'ACK/' + (1000 + i);
      be.api('stages.update', p, tok2);
    }
    if (spec.lodgeAt) {
      const fresh = be.api('files.get', { fileId: id }, tok2).data;
      const open = fresh.stages.find(s => !['completed', 'skipped'].includes(s.status));
      if (open) {
        be.api('stages.update', {
          stageUid: open.stageUid, status: 'submitted',
          ackNo: open.officeId + '/2026/' + (100 + made.length),
          remarks: 'Submitted at the counter. Receipt taken.'
        }, tok2);
      }
    }
    made.push(r.data.refNo);
  });

  // Let time pass so the escalation engine has something real to find.
  be.advanceDays(6);
  be.run('invalidate_');
  be.run('recomputeAll_');
  const scan = be.run('scanEscalations_');

  be.api('clients.save', { name: 'Pranab Das', phone: '9864000001', village: 'Sonapur',
                           partyRole: 'Buyer', idType: 'Aadhaar', idNumber: '4521' }, tok2);
  be.api('clients.save', { name: 'Nabajyoti Enterprise', phone: '9864000002',
                           village: 'Panikhaiti', partyRole: 'Pattadar' }, tok2);
  be.api('clients.save', { name: 'Deka family', phone: '9864000003', village: 'Hajo',
                           partyRole: 'Co-Pattadar' }, tok2);

  seedReport = `seeded ${made.length} files · scan found ${scan.raised} alerts`;
}

/* ── HTTP ───────────────────────────────────────────────────────────────── */

/** The exact Content-Security-Policy Netlify serves, so the browser test
 *  catches anything the real deployment would block. */
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob: https://*.googleusercontent.com https://drive.google.com; " +
  "font-src 'self'; connect-src 'self' https://script.google.com https://script.googleusercontent.com; " +
  "worker-src 'self'; manifest-src 'self'; frame-ancestors 'self'; base-uri 'self'; form-action 'self'";

function send(res, status, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'Service-Worker-Allowed': '/',
    'Content-Security-Policy': CSP,
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (url.pathname === '/api') {
    if (req.method !== 'POST') return send(res, 405, 'POST only');
    let raw = '';
    req.on('data', c => { raw += c; });
    req.on('end', () => {
      let body;
      try { body = JSON.parse(raw || '{}'); }
      catch { return send(res, 400, JSON.stringify({ ok: false, error: { code: 'BAD_JSON', message: 'bad json' } }), MIME['.json']); }

      const action = String(body.action || '');

      if (action === 'config') {
        return send(res, 200, JSON.stringify({
          ok: true,
          data: {
            vapidPublicKey: 'BLocalPreviewKeyNotUsableForRealPush0000000000000000000000000000000000000000000000000',
            pushAvailable: false, backendConfigured: true, missing: [],
            serverTime: new Date().toISOString()
          }
        }), MIME['.json']);
      }
      if (action === 'diagnostics') {
        return send(res, 200, JSON.stringify({
          ok: true,
          data: {
            missing: [], pushConfigured: false,
            backend: be.api('health', {}, ''),
            serverTime: new Date().toISOString()
          }
        }), MIME['.json']);
      }
      if (action.startsWith('cron.')) {
        return send(res, 403, JSON.stringify({ ok: false, error: { code: 'FORBIDDEN', message: 'no' } }), MIME['.json']);
      }

      let out;
      try { out = be.api(action, body.payload || {}, body.token || ''); }
      catch (e) { out = { ok: false, error: { code: 'SERVER_ERROR', message: e.message } }; }

      const status = out.ok ? 200
        : out.error.code === 'UNAUTHENTICATED' ? 401
        : out.error.code === 'FORBIDDEN' ? 403
        : out.error.code === 'NOT_FOUND' ? 404 : 200;
      return send(res, status, JSON.stringify(out), MIME['.json']);
    });
    return;
  }

  // Static files, with SPA fallback.
  let p = decodeURIComponent(url.pathname);
  if (p === '/' || p === '') p = '/index.html';
  let file = path.join(PUBLIC, path.normalize(p).replace(/^(\.\.[/\\])+/, ''));
  if (!file.startsWith(PUBLIC)) return send(res, 403, 'forbidden');

  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    file = path.join(PUBLIC, 'index.html');
  }
  const ext = path.extname(file);
  try {
    send(res, 200, fs.readFileSync(file), MIME[ext] || 'application/octet-stream');
  } catch (e) {
    send(res, 404, 'not found');
  }
});

server.listen(PORT, () => {
  console.log(`\n  Bhumi Track preview → http://localhost:${PORT}`);
  console.log(`  Admin: ADMIN / ${SEED ? '1357' : adminPin}`);
  if (SEED) console.log(`  Staff: RAJU01 / 2468,  BINA02 / 2468,  DIPU03 / 2468`);
  if (seedReport) console.log(`  ${seedReport}`);
  console.log('');
});

module.exports = { server, be };
