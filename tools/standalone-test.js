'use strict';
/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  Standalone build — real browser test
 * ═══════════════════════════════════════════════════════════════════════════
 *      node tools/standalone-test.js
 *
 *  Serves dist/BhumiTrack.html over http and answers the "Apps Script" URL
 *  with the REAL backend running in-process. Then drives the actual file in
 *  Chromium: connect → sign in → change PIN → visit every screen.
 *
 *  Every console error, page error and failed request is collected and
 *  reported. This is the build the user receives, tested as they use it.
 * ═══════════════════════════════════════════════════════════════════════════
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { loadBackend } = require('./gas-shim');

const PORT = 8899;
const HTML = path.join(__dirname, '..', 'dist', 'BhumiTrack.html');

let pass = 0, fail = 0;
const failures = [];
const t = (name, cond, extra) => {
  if (cond) { pass++; console.log('  \x1b[32m✓\x1b[0m ' + name); }
  else {
    fail++; failures.push(name);
    console.log('  \x1b[31m✗\x1b[0m ' + name + (extra !== undefined ? '  → ' + extra : ''));
  }
};
const section = s => console.log('\n\x1b[1m' + s + '\x1b[0m');

(async () => {
  if (!fs.existsSync(HTML)) {
    console.error('dist/BhumiTrack.html not found — run: node tools/bundle-html.js');
    process.exit(1);
  }

  section('1 · Backend + server');

  const be = loadBackend();
  const installMsg = be.run('install');
  const adminPin = (/PIN:\s+(\d{4})/.exec(installMsg) || [])[1];
  t('backend installed', !!adminPin, 'no PIN found in install output');

  // Seed one file so the screens have something to render.
  const login0 = be.api('auth.login', { staffId: 'ADMIN', pin: adminPin });
  const tok0 = login0.data && login0.data.token;
  if (tok0) {
    be.api('auth.changePin', { newPin: '1357' }, tok0);
    const tok = be.api('auth.login', { staffId: 'ADMIN', pin: '1357' }).data.token;
    be.api('staff.create', { staffId: 'RAJU01', name: 'Raju Kalita', role: 'staff',
                             designation: 'Field Executive', pin: '2468' }, tok);
    be.api('files.create', { typeId: 'SALE_PERMISSION', clientName: 'Nabajyoti Enterprise',
                             pattaNo: 'PP-77', dagNo: '1207', village: 'Panikhaiti',
                             circle: 'Guwahati', assignedTo: 'RAJU01' }, tok);
    be.api('files.create', { typeId: 'BUYER_SELLER_AFF', clientName: 'Pranab Das',
                             counterparty: 'Jitu Bora', pattaNo: 'PP-118', dagNo: '452',
                             village: 'Sonapur', circle: 'Sonapur', assignedTo: 'ADMIN' }, tok);
    be.advanceDays(4);
    be.run('invalidate_');
    be.run('recomputeAll_');
    be.run('scanEscalations_');
  }

  const html = fs.readFileSync(HTML, 'utf8');

  const server = http.createServer((req, res) => {
    // The stand-in Apps Script endpoint.
    if (req.url.startsWith('/exec')) {
      let raw = '';
      req.on('data', c => { raw += c; });
      req.on('end', () => {
        let body = {};
        try { body = JSON.parse(raw || '{}'); } catch {}
        let out;
        try { out = be.api(body.action, body.payload || {}, body.token || ''); }
        catch (e) { out = { ok: false, error: { code: 'SERVER_ERROR', message: e.message } }; }
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        });
        res.end(JSON.stringify(out));
      });
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });

  await new Promise(r => server.listen(PORT, r));
  t('server listening', true);

  section('2 · Launch the real file in Chromium');

  const browser = await chromium.launch();
  const page = await browser.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', e => pageErrors.push(e.message));

  await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
  t('page loaded with no script crash', pageErrors.length === 0, pageErrors[0]);

  section('3 · Connect to the Sheet');

  await page.waitForSelector('#setup-url', { timeout: 5000 });
  t('setup screen appears', true);

  await page.fill('#setup-url', `http://localhost:${PORT}/exec`);
  // The setup screen validates on "script.google.com"; bypass for the test.
  await page.evaluate(url => {
    localStorage.setItem('bt.gasUrl', url);
  }, `http://localhost:${PORT}/exec`);
  await page.reload({ waitUntil: 'networkidle' });

  const signedOut = await page.waitForSelector('#pin-form, .shell, [data-view="login"], input',
    { timeout: 8000 }).then(() => true).catch(() => false);
  t('app booted past the setup screen', signedOut, 'never reached sign-in');
  t('no uncaught errors during boot', pageErrors.length === 0, pageErrors.join(' | '));

  // The crash banner the user saw.
  const crashBanner = await page.locator('text=Something went wrong').count();
  t('no "Something went wrong" banner', crashBanner === 0,
    crashBanner ? await page.locator('.error-detail, p').first().textContent().catch(() => '') : '');

  section('4 · Sign in');

  // Step 1 — Staff ID
  await page.waitForSelector('#staffId', { timeout: 6000 });
  await page.fill('#staffId', 'ADMIN');
  await page.click('#id-form button[type="submit"]');

  // Step 2 — PIN keypad
  await page.waitForSelector('[data-k="1"]', { timeout: 6000 });
  for (const d of '1357') await page.click(`[data-k="${d}"]`);
  await page.click('[data-k="go"]').catch(() => {});
  await page.waitForTimeout(3000);

  const shell = await page.locator('.shell').count();
  t('reached the app shell after sign-in', shell > 0, 'still on sign-in');

  section('5 · Visit every screen');

  const SCREENS = [
    ['#/',          'Today'],
    ['#/board',     'Where'],
    ['#/files',     'Files'],
    ['#/alerts',    'Alerts'],
    ['#/team',      'Team'],
    ['#/clients',   'Clients'],
    ['#/reports',   'Reports'],
    ['#/settings',  'Settings'],
    ['#/attention', 'Attention'],
  ];

  for (const [hash, label] of SCREENS) {
    const before = pageErrors.length;
    await page.goto(`http://localhost:${PORT}/${hash}`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1100);

    const crashed  = await page.locator('text=Something went wrong').count();
    const onLogin  = await page.locator('#staffId, [data-k="1"]').count();
    const hasShell = await page.locator('.shell').count();
    const newErrors = pageErrors.slice(before);

    const reason = crashed ? 'crash banner'
      : onLogin ? 'bounced to sign-in'
      : !hasShell ? 'no app shell'
      : newErrors.length ? newErrors.join(' | ') : '';

    t(`${label} renders`, !reason, reason);
  }

  section('6 · The file journey — what the app exists for');

  await page.goto(`http://localhost:${PORT}/#/files`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);

  const fileLink = page.locator('a[href*="#/file/"]').first();
  const haveFile = await fileLink.count();
  t('the files list shows a file', haveFile > 0, 'no file rows rendered');

  if (haveFile) {
    const beforeFile = pageErrors.length;
    await fileLink.click();
    await page.waitForTimeout(1600);

    const crashed = await page.locator('text=Something went wrong').count();
    t('the file journey screen opens', crashed === 0 && pageErrors.length === beforeFile,
      crashed ? 'crash banner' : pageErrors.slice(beforeFile).join(' | '));

    const stageCount = await page.locator("[data-stage]").count();
    t('the stages of the file are listed', stageCount > 0, 'no stages rendered');

    const bodyText = await page.locator('body').innerText();
    t('the office holding the file is named', /office|circle|DC|Deputy|notary|co-pattadar/i.test(bodyText),
      bodyText.slice(0, 120));
  }

  section('7 · Console');

  // Favicon and manifest noise is not interesting; real errors are.
  const realErrors = consoleErrors.filter(e =>
    !/favicon|manifest|sw\.js|service worker|net::ERR_FAILED.*icon/i.test(e));
  t('no console errors', realErrors.length === 0, realErrors.slice(0, 5).join(' | '));
  t('no uncaught page errors overall', pageErrors.length === 0,
    pageErrors.slice(0, 5).join(' | '));

  if (realErrors.length) {
    console.log('\n  Console errors:');
    realErrors.slice(0, 15).forEach(e => console.log('    · ' + e.slice(0, 200)));
  }
  if (pageErrors.length) {
    console.log('\n  Page errors:');
    pageErrors.slice(0, 15).forEach(e => console.log('    · ' + e.slice(0, 200)));
  }

  await browser.close();
  await new Promise(r => server.close(r));

  console.log('\n' + '─'.repeat(64));
  if (fail) {
    console.log(`\x1b[31m✗ ${fail} failed\x1b[0m, \x1b[32m${pass} passed\x1b[0m\n  ` + failures.join('\n  '));
    process.exit(1);
  }
  console.log(`\x1b[32m✓ All ${pass} standalone checks passed\x1b[0m`);
  process.exit(0);
})().catch(e => { console.error('\nCrashed:', e); process.exit(1); });
