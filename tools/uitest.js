'use strict';
/**
 * UI smoke test — drives the real app against the real backend.
 *   node tools/uitest.js [baseUrl] [outDir]
 */

const { chromium } = require('playwright');
const fs = require('fs');

const BASE = process.argv[2] || 'http://localhost:8787';
const OUT = process.argv[3] || '/tmp/bt-shots';
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
const failures = [];
const consoleErrors = [];

const t = (name, cond, extra) => {
  if (cond) { pass++; console.log('  \x1b[32m✓\x1b[0m ' + name); }
  else { fail++; failures.push(name); console.log('  \x1b[31m✗\x1b[0m ' + name + (extra ? '  → ' + extra : '')); }
};
const section = s => console.log('\n\x1b[1m' + s + '\x1b[0m');

(async () => {
  const browser = await chromium.launch();

  /* ── Desktop ── */
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 950 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();

  const cspViolations = [];
  page.on('console', m => {
    const txt = m.text();
    if (/Content Security Policy|Refused to (execute|load|apply)/i.test(txt)) {
      cspViolations.push(txt);
      return;
    }
    if (m.type() === 'error' && !/favicon|sw\.js|ServiceWorker|push/i.test(txt)) {
      consoleErrors.push(txt);
    }
  });
  page.on('pageerror', e => consoleErrors.push('PAGEERROR: ' + e.message));

  const shot = async (name, p = page) => {
    await p.screenshot({ path: `${OUT}/${name}.png`, fullPage: false });
  };

  /** Navigate and wait for the header title to confirm the view swapped. */
  const go = async (hash, titleFragment, p = page) => {
    await p.evaluate(h => { location.hash = h; }, hash);
    if (titleFragment) {
      await p.waitForFunction(
        f => ((document.querySelector('#page-title') || {}).textContent || '').includes(f),
        titleFragment, { timeout: 15000 });
    }
    await p.waitForTimeout(900);
  };

  section('1 · Sign in');
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.auth-card', { timeout: 15000 });
  t('login screen renders', await page.locator('.auth-card').isVisible());
  t('brand name shown', (await page.locator('.auth-brand h1').textContent()).includes('Bhumi'));
  await shot('01-login-id');

  await page.fill('#staffId', 'ADMIN');
  await page.click('#id-form button[type=submit]');
  await page.waitForSelector('.keypad', { timeout: 8000 });
  t('PIN keypad appears', await page.locator('.keypad').isVisible());
  t('staff ID is shown back', (await page.locator('[data-act="change-id"]').textContent()).includes('ADMIN'));
  await shot('02-login-pin');

  // Wrong PIN first.
  for (const d of '9999') await page.click(`.key[data-k="${d}"]`);
  await page.click('.key.fn[data-k="go"]');
  await page.waitForSelector('.auth-error', { timeout: 10000 });
  t('a wrong PIN shows an error', await page.locator('.auth-error').isVisible());
  t('the error does not leak whether the ID exists',
    /incorrect/i.test(await page.locator('.auth-error').textContent()));

  for (const d of '1357') await page.click(`.key[data-k="${d}"]`);
  await page.click('.key.fn[data-k="go"]');
  await page.waitForSelector('.shell', { timeout: 20000 });
  t('correct PIN signs in', await page.locator('.shell').isVisible());

  section('2 · Today');
  await page.waitForSelector('.tiles .tile', { timeout: 15000 });
  const tileCount = await page.locator('.tiles .tile').count();
  t('stat tiles render', tileCount >= 4, String(tileCount));

  const headline = await page.locator('.content section.card h2').first().textContent();
  t('a plain-language headline is shown', headline.length > 8, headline);
  t('the headline names the real problem',
    /no update|need you|overdue|due today|on track/i.test(headline), headline);

  const attn = await page.locator('.attn-item').count();
  t('the attention queue has entries', attn > 0, String(attn));
  t('the office board is shown', await page.locator('.board-col').count() > 0);
  await page.waitForTimeout(400);
  await shot('03-dashboard');

  section('3 · Where are my files');
  await go('#/board', 'Where are my files');
  await page.waitForSelector('.board-col', { timeout: 12000 });
  const cols = await page.locator('.board-col').count();
  t('board columns render', cols > 0, String(cols));
  const dcCol = page.locator('.board-col', { hasText: 'Deputy Commissioner' });
  t('a Deputy Commissioner column exists', await dcCol.count() > 0);
  t('cards show a day counter', await page.locator('.day-badge').count() > 0);
  const hot = await page.locator('.day-badge.hot, .day-badge.warm').count();
  t('ageing files are visually flagged', hot > 0, String(hot));
  await shot('04-board');

  await page.click('[data-kind="govt"]');
  await page.waitForTimeout(400);
  t('filtering to government offices works', await page.locator('.board-col').count() > 0);

  section('4 · Attention queue');
  await go('#/attention', 'attention');
  await page.waitForSelector('.attn-item, .empty', { timeout: 12000 });
  t('attention page renders', await page.locator('.attn-item').count() > 0);
  const reasons = await page.locator('.attn-item .chip').allTextContents();
  t('each row explains why it is listed', reasons.some(r => r.trim().length > 3));
  await shot('05-attention');

  section('5 · Files');
  await go('#/files', 'files');
  await page.waitForSelector('.file-card', { timeout: 12000 });
  const cards = await page.locator('.file-card').count();
  t('file cards render', cards >= 8, String(cards));
  t('each card shows a reference number', await page.locator('.file-ref').count() >= 8);
  t('progress bars render', await page.locator('.progress').count() >= 8);
  await shot('06-files');

  await page.fill('#f-q', 'panikhaiti');
  await page.waitForTimeout(900);
  const filtered = await page.locator('.file-card').count();
  t('search narrows the list', filtered >= 1 && filtered < cards, `${filtered} of ${cards}`);
  await page.fill('#f-q', '');
  await page.waitForTimeout(900);

  section('6 · File journey');
  await page.fill('#f-q', 'BT-2026-0001');
  await page.waitForTimeout(1100);
  await page.locator('.file-card').first().click();
  await page.waitForSelector('.journey', { timeout: 12000 });
  await page.waitForTimeout(500);
  const steps = await page.locator('.jstep').count();
  t('the journey renders every step', steps >= 5, String(steps));
  t('completed steps are marked done', await page.locator('.jstep.done').count() > 0);
  t('the current step is highlighted', await page.locator('.jstep.current').count() === 1);
  t('gate flags are visible', await page.locator('.flag-btn').count() > 0);
  t('particulars panel renders', await page.locator('.kv dt').count() > 0);
  t('history is shown', await page.locator('.act-item').count() > 0);
  await shot('07-file-journey');

  section('7 · The sequence gate, in the UI');
  // The Affidavit workflow gates "Notary attestation" behind the Co-Pattadar
  // signature. Try to close the Notary step while that one is still open —
  // this is Example 1 from the brief, reproduced in the real UI.
  const notaryStep = page.locator('.jstep', { hasText: 'Notary attestation & seal' }).first();
  t('the Notary step is on the journey', await notaryStep.count() === 1);

  const copatStep = page.locator('.jstep', { hasText: 'Co-Pattadar consent' }).first();
  t('the Co-Pattadar step is still open',
    !(await copatStep.getAttribute('class')).includes('done'));

  await notaryStep.locator('[data-stage]').click();
  await page.waitForSelector('.sheet', { timeout: 8000 });
  t('the stage sheet opens', await page.locator('.sheet').count() === 1);

  await page.locator('.sheet [data-to="completed"]').click();
  await page.fill('.sheet #ackNo', 'REG-0001');
  await page.locator('.sheet-foot .btn-primary').click();
  await page.waitForTimeout(2000);

  const gateSheet = page.locator('.sheet', { hasText: 'earlier step is still open' });
  const blocked = await gateSheet.count() > 0;
  t('skipping ahead to the Notary is BLOCKED in the UI', blocked);
  if (blocked) {
    const txt = await gateSheet.textContent();
    t('the user is told which step must close first',
      /must be completed first/i.test(txt), txt.slice(0, 160));
    t('the blocking step is named', /Co-Pattadar/i.test(txt), txt.slice(0, 160));
    await shot('08-sequence-gate');
    await gateSheet.locator('.sheet-foot .btn').first().click();   // Cancel
  }
  // Make sure no modal is left open.
  for (let i = 0; i < 3 && await page.locator('.sheet').count(); i++) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(350);
  }
  t('all modals closed cleanly', await page.locator('.sheet').count() === 0);

  section('8 · Updating the current stage');
  const currentBtn = page.locator('.jstep.current [data-stage]');
  if (await currentBtn.count()) {
    await currentBtn.click();
    await page.waitForSelector('.sheet', { timeout: 8000 });
    t('the current stage opens for update', await page.locator('.sheet').count() === 1);
    t('an acknowledgement field is offered', await page.locator('#ackNo').count() === 1);
    t('a remark field is offered', await page.locator('#remarks').count() === 1);
    t('status options are offered', await page.locator('[data-to]').count() >= 4);
    await shot('09-stage-update');

    await page.locator('[data-to="submitted"]').click();
    await page.fill('#ackNo', 'DC/CASE/2026/777');
    await page.fill('#remarks', 'Submitted at the DC Office counter today. Receipt taken.');
    await page.locator('.sheet-foot .btn-primary').click();
    await page.waitForTimeout(2000);
    t('the update saves and the sheet closes', await page.locator('.sheet').count() === 0);
    const afterTxt = await page.locator('.content').textContent();
    t('the acknowledgement number now appears on the file',
      afterTxt.includes('DC/CASE/2026/777'));
  }

  section('9 · Alerts');
  await go('#/alerts', 'Alerts');
  await page.waitForSelector('.alert-item, .empty', { timeout: 12000 });
  const alertCount = await page.locator('.alert-item').count();
  t('alerts are listed', alertCount > 0, String(alertCount));
  const alertTxt = await page.locator('.alert-item').first().textContent();
  t('an alert explains itself in plain words', alertTxt.length > 40);
  t('alerts offer a handled action', await page.locator('[data-resolve]').count() > 0);
  await shot('10-alerts');

  section('10 · Team');
  await go('#/team', 'Team');
  await page.waitForSelector('.file-card, .empty', { timeout: 12000 });
  t('staff cards render', await page.locator('.file-card').count() >= 3);
  t('the scorecard table renders', await page.locator('.table').count() > 0);
  await shot('11-team');

  section('11 · Reports');
  await go('#/reports', 'Reports');
  await page.waitForSelector('.tiles, .card', { timeout: 12000 });
  t('reports overview renders', await page.locator('.card').count() > 0);
  for (const kind of ['aging', 'office', 'staff', 'throughput']) {
    await page.click(`[data-tab="${kind}"]`);
    await page.waitForTimeout(900);
    const ok = await page.locator('.card, .empty').count() > 0;
    t(`report "${kind}" renders`, ok);
  }
  await page.click('[data-tab="aging"]');
  await page.waitForTimeout(800);
  await shot('12-reports');

  section('12 · Settings & theme');
  await go('#/settings', 'Settings');
  await page.waitForSelector('[data-tab]', { timeout: 12000 });
  t('settings tabs render', await page.locator('[data-tab]').count() >= 6);

  await page.click('[data-tab="Appearance"]');
  await page.waitForSelector('.swatches', { timeout: 8000 });
  t('theme controls render', await page.locator('.swatch').count() === 8);

  await page.click('[data-theme-mode="dark"]');
  await page.waitForTimeout(500);
  const themeAttr = await page.evaluate(() => document.documentElement.dataset.theme);
  t('dark mode applies', themeAttr === 'dark', themeAttr);
  const bg = await page.evaluate(() =>
    getComputedStyle(document.body).backgroundColor);
  t('dark mode actually repaints the page', bg.includes('11, 16, 32') || bg.includes('rgb(11'), bg);
  await shot('13-settings-dark');

  await page.click('[data-accent="emerald"]');
  await page.waitForTimeout(400);
  const accent = await page.evaluate(() => document.documentElement.dataset.accent);
  t('accent colour changes', accent === 'emerald', accent);

  await page.click('[data-density="compact"]');
  await page.waitForTimeout(300);
  t('density changes', await page.evaluate(() => document.documentElement.dataset.density) === 'compact');

  // Persist across a reload.
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(1800);
  const persisted = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    accent: document.documentElement.dataset.accent
  }));
  t('theme survives a reload', persisted.theme === 'dark' && persisted.accent === 'emerald',
    JSON.stringify(persisted));

  await page.goto(BASE + '/#/settings?tab=Appearance', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  await page.click('[data-theme-mode="light"]');
  await page.click('[data-accent="indigo"]');
  await page.click('[data-density="comfortable"]');
  await page.waitForTimeout(400);

  section('13 · The workflow editor');
  await page.goto(BASE + '/#/settings?tab=Workflows', { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-edit-stages]', { timeout: 12000 });
  const types = await page.locator('[data-edit-stages]').count();
  t('all work types are listed for editing', types === 15, String(types));
  await shot('14-workflows');

  await page.locator('[data-edit-stages="BUYER_SELLER_AFF"]').click();
  await page.waitForSelector('.stage-editor-row', { timeout: 10000 });
  const rows = await page.locator('.stage-editor-row').count();
  t('the stage editor lists every step', rows === 12, String(rows));
  t('each row has an office selector', await page.locator('.stage-editor-row select').count() === 12);
  t('each row has an allowed-days box', await page.locator('.stage-editor-row input[type=number]').count() === 12);
  t('REQ / GATE / ACK flags are togglable', await page.locator('.flag-btn').count() === 36);
  await shot('15-stage-editor');

  // Change an SLA and save.
  await page.locator('.stage-editor-row input[type=number]').first().fill('4');
  await page.locator('.sheet-foot .btn-primary').click();
  await page.waitForTimeout(2200);
  t('the workflow saves', await page.locator('.sheet').count() === 0);

  section('14 · New file form');
  await page.goto(BASE + '/#/files/new', { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-type]', { timeout: 12000 });
  t('all work types are offered', await page.locator('[data-type]').count() === 15);
  t('land class list is Assam-specific', (await page.locator('#landClass').textContent()).includes('Rupit'));
  t('patta type list is Assam-specific', (await page.locator('#pattaType').textContent()).includes('Myadi'));
  t('area is captured in bigha/katha/lecha',
    await page.locator('input[name="areaBigha"]').count() === 1 &&
    await page.locator('input[name="areaLecha"]').count() === 1);
  t('co-pattadar field is present', await page.locator('#copattadars').count() === 1);
  await shot('16-new-file');

  // Submitting without a type should warn, not crash.
  await page.fill('#clientName', 'Test Client');
  await page.locator('#new-file button[type=submit]').click();
  await page.waitForTimeout(800);
  t('choosing a work type is enforced', await page.locator('.toast').count() > 0);

  await page.locator('[data-type="NOC"]').click();
  await page.fill('#dagNo', '999');
  await page.fill('#village', 'Test Village');
  await page.locator('#new-file button[type=submit]').click();
  await page.waitForSelector('.journey', { timeout: 15000 });
  t('a new file is created and opens its journey', await page.locator('.journey').isVisible());
  const newRef = await page.locator('.file-ref').first().textContent();
  t('it receives the next reference number', /BT-\d{4}-\d{4}/.test(newRef), newRef);

  section('15 · Search');
  await page.click('[data-act="search"]');
  await page.waitForSelector('#gs-input', { timeout: 8000 });
  await page.fill('#gs-input', 'hajo');
  await page.waitForTimeout(1400);
  t('global search returns results', await page.locator('#gs-results .file-card').count() > 0);
  await shot('17-search');
  await page.keyboard.press('Escape');

  section('16 · Staff role sees less');
  const ctx2 = await browser.newContext({ viewport: { width: 1400, height: 950 } });
  const p2 = await ctx2.newPage();
  await p2.goto(BASE, { waitUntil: 'networkidle' });
  await p2.waitForSelector('.auth-card');
  await p2.fill('#staffId', 'RAJU01');
  await p2.click('#id-form button[type=submit]');
  await p2.waitForSelector('.keypad');
  for (const d of '2468') await p2.click(`.key[data-k="${d}"]`);
  await p2.click('.key.fn[data-k="go"]');
  // Wait for the login card to be REPLACED, not merely present.
  await p2.waitForSelector('.shell, #pin-form', { timeout: 20000 });

  const needsPin = await p2.locator('#pin-form').count();
  t('staff is forced to set their own PIN on first sign-in', needsPin === 1);
  if (needsPin) {
    await p2.fill('#np', '5309');
    await p2.fill('#np2', '5309');
    await p2.locator('#pin-form button[type=submit]').click();
    await p2.waitForSelector('.shell', { timeout: 20000 });
  }
  await p2.waitForTimeout(1500);
  t('staff reaches the dashboard', await p2.locator('.shell').isVisible());
  t('staff does not see the Team link', await p2.locator('[data-nav="/team"]').count() === 0);
  t('staff does not see Reports', await p2.locator('[data-nav="/reports"]').count() === 0);

  await p2.goto(BASE + '/#/files', { waitUntil: 'networkidle' });
  await p2.waitForTimeout(1600);
  const staffCards = await p2.locator('.file-card').count();
  const adminTotal = cards;
  t('staff sees only their own files', staffCards > 0 && staffCards < adminTotal,
    `${staffCards} vs admin ${adminTotal}`);
  await p2.screenshot({ path: `${OUT}/18-staff-view.png` });

  section('17 · Phone layout');
  const mob = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2,
    isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
  });
  const mp = await mob.newPage();
  await mp.goto(BASE, { waitUntil: 'networkidle' });
  await mp.waitForSelector('.auth-card');
  await mp.fill('#staffId', 'ADMIN');
  await mp.click('#id-form button[type=submit]');
  await mp.waitForSelector('.keypad');
  await mp.screenshot({ path: `${OUT}/19-mobile-login.png` });
  for (const d of '1357') await mp.click(`.key[data-k="${d}"]`);
  await mp.click('.key.fn[data-k="go"]');
  await mp.waitForSelector('.shell', { timeout: 20000 });
  await mp.waitForTimeout(2000);

  t('the bottom tab bar appears on a phone', await mp.locator('.tabbar').isVisible());
  t('the desktop rail is hidden on a phone', !(await mp.locator('.rail').isVisible()));
  const hScroll = await mp.evaluate(() =>
    document.documentElement.scrollWidth > document.documentElement.clientWidth + 2);
  t('no horizontal scrolling on a phone', !hScroll);
  await mp.screenshot({ path: `${OUT}/20-mobile-dashboard.png` });

  await mp.locator('.tab[data-nav="/board"]').click();
  await mp.waitForTimeout(1500);
  t('the board works on a phone', await mp.locator('.board-col').count() > 0);
  await mp.screenshot({ path: `${OUT}/21-mobile-board.png` });

  await mp.locator('.tab[data-nav="/files"]').click();
  await mp.waitForTimeout(1500);
  await mp.locator('.file-card').first().click();
  await mp.waitForSelector('.journey', { timeout: 12000 });
  await mp.waitForTimeout(600);
  t('the file journey works on a phone', await mp.locator('.jstep').count() > 0);
  await mp.screenshot({ path: `${OUT}/22-mobile-journey.png` });

  await mp.locator('[data-act="menu"]').first().click();
  await mp.waitForTimeout(700);
  t('the More menu opens on a phone', await mp.locator('.sheet').isVisible());
  await mp.screenshot({ path: `${OUT}/23-mobile-menu.png` });
  await mp.keyboard.press('Escape');

  section('18 · Console health');
  t('no uncaught JavaScript errors', consoleErrors.length === 0,
    consoleErrors.slice(0, 4).join(' | '));
  t('no Content-Security-Policy violations', cspViolations.length === 0,
    cspViolations.slice(0, 4).join(' | '));

  await browser.close();

  console.log('\n' + '─'.repeat(64));
  console.log(`Screenshots → ${OUT}`);
  if (fail) {
    console.log(`\x1b[31m✗ ${fail} failed\x1b[0m, \x1b[32m${pass} passed\x1b[0m\n  ` + failures.join('\n  '));
    process.exit(1);
  }
  console.log(`\x1b[32m✓ All ${pass} UI checks passed\x1b[0m`);
})().catch(e => {
  console.error('\nUI test crashed:', e);
  process.exit(1);
});
