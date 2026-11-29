'use strict';
/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  Self-check — runs the real Apps Script backend in Node
 * ═══════════════════════════════════════════════════════════════════════════
 *      npm run check
 *
 *  Exercises installation, authentication, the stage sequence gate, the
 *  holding clock, the escalation engine and the push delivery queue.
 * ═══════════════════════════════════════════════════════════════════════════
 */

const { loadBackend } = require('./gas-shim');

function parseDateSafe(v) {
  if (!v) return null;
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
}

let pass = 0, fail = 0;
const failures = [];

function t(name, cond, extra) {
  if (cond) { pass++; console.log('  \x1b[32m✓\x1b[0m ' + name); }
  else {
    fail++; failures.push(name);
    console.log('  \x1b[31m✗\x1b[0m ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra) : ''));
  }
}
function section(title) { console.log('\n\x1b[1m' + title + '\x1b[0m'); }

function expectOk(res, label) {
  if (!res || !res.ok) {
    t(label, false, res && res.error);
    return null;
  }
  t(label, true);
  return res.data;
}

(function main() {
  const be = loadBackend();

  /* ────────────────────────── 1. Install ────────────────────────── */
  section('1 · Installation');

  const installMsg = be.run('install');
  t('install() completes', typeof installMsg === 'string' && installMsg.includes('installed'));
  t('spreadsheet id stored', !!be.scriptProps.get('SPREADSHEET_ID'));
  t('shared secret generated', (be.scriptProps.get('API_SHARED_SECRET') || '').length >= 40);

  const tabs = [...be.spreadsheet._sheets.keys()];
  const wanted = ['Settings', 'Staff', 'Sessions', 'Offices', 'WorkTypes', 'StageTemplates',
                  'Clients', 'Files', 'FileStages', 'Activity', 'Comments', 'Alerts',
                  'PushSubs', 'Holidays'];
  t(`all ${wanted.length} tabs created`, wanted.every(w => tabs.includes(w)),
    wanted.filter(w => !tabs.includes(w)));

  const health = expectOk(be.api('health'), 'health endpoint responds');
  t('offices seeded (16)', be.run('readTable_', 'Offices').length === 16,
    be.run('readTable_', 'Offices').length);
  t('work types seeded (15)', be.run('readTable_', 'WorkTypes').length === 15,
    be.run('readTable_', 'WorkTypes').length);

  const templates = be.run('readTable_', 'StageTemplates');
  t('stage templates seeded (130+)', templates.length >= 130, templates.length);
  t('every template points at a real office', (() => {
    const ids = new Set(be.run('readTable_', 'Offices').map(o => String(o.office_id)));
    return templates.every(s => ids.has(String(s.office_id)));
  })());
  t('every work type has at least 5 stages', (() => {
    const byType = {};
    templates.forEach(s => { byType[s.type_id] = (byType[s.type_id] || 0) + 1; });
    return be.run('readTable_', 'WorkTypes').every(w => (byType[w.type_id] || 0) >= 5);
  })());
  t('settings seeded (60+)', be.run('readTable_', 'Settings').length >= 60,
    be.run('readTable_', 'Settings').length);
  t('first admin created', be.run('readTable_', 'Staff').length === 1);

  // Recover the generated admin PIN from the install message.
  const pinMatch = /PIN:\s+(\d{4})/.exec(installMsg);
  const adminPin = pinMatch ? pinMatch[1] : null;
  t('admin PIN surfaced to the installer', !!adminPin);

  t('install is idempotent', (() => {
    be.run('install');
    return be.run('readTable_', 'WorkTypes').length === 15
        && be.run('readTable_', 'Staff').length === 1;
  })());

  /* ────────────────────────── 2. Auth ────────────────────────── */
  section('2 · Authentication');

  t('rejects a wrong shared key', (() => {
    const r = be.run('handle_', { action: 'health', key: 'nope' });
    return !r.ok && r.error.code === 'FORBIDDEN';
  })());

  const badLogin = be.api('auth.login', { staffId: 'ADMIN', pin: '0000' });
  t('rejects a wrong PIN', !badLogin.ok && badLogin.error.code === 'BAD_CREDENTIALS');

  const unknown = be.api('auth.login', { staffId: 'NOBODY', pin: '1234' });
  t('does not reveal whether an ID exists', !unknown.ok
    && unknown.error.message.startsWith('Staff ID or PIN is incorrect'));

  const login = expectOk(be.api('auth.login', { staffId: 'ADMIN', pin: adminPin }), 'admin signs in');
  let adminToken = login && login.token;
  t('session token issued', !!adminToken && adminToken.length > 30);
  t('first sign-in demands a new PIN', login && login.mustChangePin === true);
  t('PIN hash is never returned', JSON.stringify(login).indexOf('pin_hash') === -1);

  t('raw PIN is not stored in the Sheet', (() => {
    const row = be.run('readTable_', 'Staff')[0];
    return String(row.pin_hash) !== adminPin && String(row.pin_hash).length === 64;
  })());

  t('unauthenticated calls are refused', (() => {
    const r = be.api('files.list', {}, 'bogus-token');
    return !r.ok && r.error.code === 'UNAUTHENTICATED';
  })());

  expectOk(be.api('auth.changePin', { newPin: '7391' }, adminToken), 'admin sets a real PIN');
  t('weak PIN rejected (repeated digits)', (() => {
    const r = be.api('auth.changePin', { currentPin: '7391', newPin: '1111' }, adminToken);
    return !r.ok && /same digit/.test(r.error.message);
  })());
  t('weak PIN rejected (sequence)', (() => {
    const r = be.api('auth.changePin', { currentPin: '7391', newPin: '2345' }, adminToken);
    return !r.ok && /consecutive/.test(r.error.message);
  })());

  /* ────────────────────────── 3. Staff ────────────────────────── */
  section('3 · Staff management');

  const staff1 = expectOk(be.api('staff.create',
    { staffId: 'RAJU01', name: 'Raju Kalita', role: 'staff', phone: '9000000001', mustChangePin: true },
    adminToken), 'admin adds a staff member');
  t('a starting PIN is generated', staff1 && /^\d{4}$/.test(staff1.pin));

  t('duplicate Staff ID refused', (() => {
    const r = be.api('staff.create', { staffId: 'RAJU01', name: 'Clash' }, adminToken);
    return !r.ok && r.error.code === 'DUPLICATE';
  })());
  t('invalid Staff ID refused', (() => {
    const r = be.api('staff.create', { staffId: 'bad id!', name: 'X' }, adminToken);
    return !r.ok && r.error.code === 'BAD_INPUT';
  })());

  const staffLogin = expectOk(
    be.api('auth.login', { staffId: 'RAJU01', pin: staff1.pin }), 'staff signs in');
  let staffToken = staffLogin && staffLogin.token;
  expectOk(be.api('auth.changePin', { newPin: '4826' }, staffToken), 'staff sets their own PIN');

  /** Sessions last 30 days, and these tests move the clock months forward. */
  function relogin() {
    const a = be.api('auth.login', { staffId: 'ADMIN', pin: '7391' });
    if (a.ok) adminToken = a.data.token;
    const s2 = be.api('auth.login', { staffId: 'RAJU01', pin: '4826' });
    if (s2.ok) staffToken = s2.data.token;
  }

  t('staff cannot add staff', (() => {
    const r = be.api('staff.create', { staffId: 'X1', name: 'X' }, staffToken);
    return !r.ok && r.error.code === 'FORBIDDEN';
  })());
  t('cannot demote the only admin', (() => {
    const r = be.api('staff.update', { staffId: 'ADMIN', role: 'staff' }, adminToken);
    return !r.ok && r.error.code === 'LAST_ADMIN';
  })());

  t('account locks after repeated wrong PINs', (() => {
    let last;
    for (let i = 0; i < 6; i++) last = be.api('auth.login', { staffId: 'RAJU01', pin: '0001' });
    return !last.ok && last.error.code === 'LOCKED';
  })());
  expectOk(be.api('staff.update', { staffId: 'RAJU01', unlock: true }, adminToken), 'admin unlocks the account');
  t('staff can sign in again after unlock',
    be.api('auth.login', { staffId: 'RAJU01', pin: '4826' }).ok);

  /* ────────────────────────── 4. File lifecycle ────────────────────────── */
  section('4 · Opening a file');

  const cat = expectOk(be.api('catalogue', {}, adminToken), 'catalogue loads');
  t('catalogue exposes offices and types', cat && cat.offices.length === 16 && cat.workTypes.length === 15);
  t('catalogue hides the telegram token',
    cat && Object.keys(cat.settings).every(k => k.indexOf('telegram_token') === -1));

  const created = expectOk(be.api('files.create', {
    typeId: 'BUYER_SELLER_AFF',
    clientName: 'Pranab Das',
    counterparty: 'Jitu Bora',
    copattadars: 'Rumi Bora, Hiren Bora',
    pattaNo: 'PP-118', dagNo: '452', village: 'Sonapur', mouza: 'Dimoria',
    circle: 'Sonapur', landClass: 'Faringati (dry / high land)',
    areaBigha: 2, priority: 'High', assignedTo: 'RAJU01'
  }, adminToken), 'Buyer–Seller Affidavit file opened');

  const fileId = created && created.fileId;
  t('reference number follows BT-YYYY-0001', /^BT-\d{4}-0001$/.test(created.refNo), created.refNo);

  const detail = expectOk(be.api('files.get', { fileId }, adminToken), 'file detail loads');
  t('12 stages materialised from the template', detail && detail.stages.length === 12, detail.stages.length);
  t('first stage starts automatically', detail.stages[0].status === 'in_progress');
  t('later stages are pending', detail.stages[1].status === 'pending');
  t('stage 1 has a due date', !!detail.stages[0].dueAt);
  t('file reports its current office', detail.file.currentOffice === 'OFFICE');
  t('progress starts at 0%', detail.file.progressPct === 0);

  const stages = detail.stages;
  const byName = n => stages.find(s => s.stageName.toLowerCase().includes(n));

  t('Co-Pattadar signature stage exists and is a gate', (() => {
    const s = byName('co-pattadar');
    return s && s.mandatory && s.blocksNext;
  })());
  t('Notary attestation requires an acknowledgement number', (() => {
    const s = byName('notary attestation');
    return s && s.requiresAck;
  })());

  t('second file gets the next number', (() => {
    const r = be.api('files.create',
      { typeId: 'NEC_FORM50', clientName: 'Sangita Kalita', assignedTo: 'RAJU01' }, adminToken);
    return r.ok && /-0002$/.test(r.data.refNo);
  })());

  /* ───────────────── 5. THE SEQUENCE GATE (Example 1) ───────────────── */
  section('5 · The sequence gate — Affidavit done, Notary skipped');

  // Close the first few stages honestly.
  const close = (uid, extra = {}) =>
    be.api('stages.update', { stageUid: uid, status: 'completed', ...extra }, adminToken);

  t('stage 1 completes', close(stages[0].stageUid).ok);
  t('stage 2 completes', close(stages[1].stageUid).ok);
  t('stage 3 (draft affidavit) completes', close(stages[2].stageUid).ok);

  // Now try to jump ahead to the Notary attestation, skipping the
  // Co-Pattadar signature — exactly the failure the owner described.
  const notary = byName('notary attestation');
  const jump = be.api('stages.update',
    { stageUid: notary.stageUid, status: 'completed', ackNo: 'N-9912' }, adminToken);

  t('jumping to Notary is BLOCKED', !jump.ok && jump.error.code === 'SEQUENCE_BLOCKED', jump.error);
  t('the blocking stage is named in the error',
    jump.error && /Co-Pattadar|Buyer signature|Seller signature|stamp|Witness/i.test(jump.error.message),
    jump.error && jump.error.message);
  t('the error carries the blocker id for a deep link',
    jump.error && jump.error.detail && !!jump.error.detail.blockerUid);

  // Close the stages in order up to the Co-Pattadar one.
  const order = ['stamp paper', 'seller signature', 'buyer signature'];
  order.forEach(n => { const s = byName(n); if (s) close(s.stageUid); });

  const copat = byName('co-pattadar');
  const stillBlocked = be.api('stages.update',
    { stageUid: notary.stageUid, status: 'completed', ackNo: 'N-9912' }, adminToken);
  t('still blocked while Co-Pattadar signature is open',
    !stillBlocked.ok && stillBlocked.error.code === 'SEQUENCE_BLOCKED');

  t('Co-Pattadar signature closes', close(copat.stageUid).ok);
  t('witness signatures close', close(byName('witness').stageUid).ok);
  t('identification before Notary closes', close(byName('identification').stageUid).ok);

  const noAck = be.api('stages.update',
    { stageUid: notary.stageUid, status: 'completed' }, adminToken);
  t('Notary cannot close without the register number',
    !noAck.ok && noAck.error.code === 'ACK_REQUIRED', noAck.error);

  const withAck = be.api('stages.update',
    { stageUid: notary.stageUid, status: 'completed', ackNo: 'REG-9912' }, adminToken);
  t('Notary closes once the register number is entered', withAck.ok, withAck.error);

  const afterNotary = expectOk(be.api('files.get', { fileId }, adminToken), 'file reloads after Notary');
  t('progress advanced past 70%', afterNotary.file.progressPct >= 70, afterNotary.file.progressPct);
  t('file auto-advanced to the next open stage',
    afterNotary.file.currentStage && !/notary attestation/i.test(afterNotary.file.currentStage),
    afterNotary.file.currentStage);

  t('a mandatory stage cannot be skipped by non-admins', (() => {
    const open = afterNotary.stages.find(s => s.status !== 'completed' && s.mandatory);
    const r = be.api('stages.update',
      { stageUid: open.stageUid, status: 'skipped', remarks: 'nah' }, staffToken);
    return !r.ok && r.error.code === 'FORBIDDEN';
  })());

  t('the file cannot be closed while required stages are open', (() => {
    const r = be.api('files.update', { fileId, status: 'completed' }, adminToken);
    return !r.ok && r.error.code === 'INCOMPLETE';
  })());

  /* ───────────── 6. THE HOLDING CLOCK (Example 2 — DC Office) ───────────── */
  section('6 · The holding clock — file lodged at the DC Office');

  const permit = expectOk(be.api('files.create', {
    typeId: 'SALE_PERMISSION', clientName: 'Nabajyoti Enterprise',
    dagNo: '1207', village: 'Panikhaiti', circle: 'Guwahati', assignedTo: 'RAJU01'
  }, adminToken), 'Sale Permission file opened');

  const pDetail = expectOk(be.api('files.get', { fileId: permit.fileId }, adminToken), 'its stages load');
  const pStages = pDetail.stages;
  t('Sale Permission has a DC Office stage', pStages.some(s => s.officeId === 'DC'));

  // Walk it forward to the DC Office scrutiny stage.
  for (const s of pStages) {
    if (s.officeId === 'DC') break;
    const payload = { stageUid: s.stageUid, status: 'completed' };
    if (s.requiresAck) payload.ackNo = 'ACK-' + s.seq;
    be.api('stages.update', payload, adminToken);
  }

  const dcStage = pStages.find(s => s.officeId === 'DC');
  const lodge = be.api('stages.update', {
    stageUid: dcStage.stageUid, status: 'submitted', ackNo: 'DC/CASE/2026/441'
  }, adminToken);
  t('file lodged at the DC Office with a case number', lodge.ok, lodge.error);

  let board = expectOk(be.api('dashboard', {}, adminToken), 'dashboard loads');
  const dcCol = board.board.find(c => c.officeId === 'DC');
  t('the Office Board shows it sitting at the DC Office', !!dcCol && dcCol.count === 1);
  t('no alert while it is fresh', (() => {
    be.run('scanEscalations_');
    const open = be.run('filter_', 'Alerts',
      a => String(a.kind) === 'no_update' && String(a.file_id) === permit.fileId);
    return open.length === 0;
  })());

  // Now let two days pass with no update at all.
  be.advanceDays(2);
  be.run('invalidate_');
  be.run('recomputeAll_');
  const scan2 = be.run('scanEscalations_');
  const noUpdate2 = be.run('filter_', 'Alerts',
    a => String(a.kind) === 'no_update' && String(a.file_id) === permit.fileId);

  t('2 days with no word: the alert fires — exactly the case the owner described',
    noUpdate2.length === 1, noUpdate2.map(a => a.title));

  be.advanceDays(2);                    // now 4 days with no word
  be.run('invalidate_');
  be.run('recomputeAll_');
  be.run('scanEscalations_');

  const noUpdate4 = be.run('filter_', 'Alerts',
    a => String(a.kind) === 'no_update' && String(a.file_id) === permit.fileId);
  t('it stays a single alert as the days pass, not one per scan', noUpdate4.length === 1,
    noUpdate4.map(a => a.title));

  const alert = noUpdate4[0];
  t('the alert names the office', /DC/i.test(String(alert.title) + String(alert.body)));
  t('the alert says how long it has been', /day/i.test(String(alert.body)));
  t('the alert quotes the case number', String(alert.body).includes('DC/CASE/2026/441'));
  t('the alert is addressed to the admin', String(alert.target_role) === 'admin');
  t('the alert deep-links to the file', String(alert.deeplink).includes(permit.fileId));
  t('severity is high or critical', ['high', 'critical'].includes(String(alert.severity)));

  t('repeat scans do not duplicate the alert', (() => {
    be.run('scanEscalations_');
    be.run('scanEscalations_');
    const again = be.run('filter_', 'Alerts',
      a => String(a.kind) === 'no_update' && String(a.file_id) === permit.fileId);
    return again.length === 1;
  })());

  t('the file now reads as at risk', (() => {
    const f = be.run('findBy_', 'Files', 'file_id', permit.fileId);
    return ['stale', 'overdue', 'critical'].includes(String(f.risk));
  })());

  t('the attention queue surfaces it', (() => {
    const d = be.api('dashboard', {}, adminToken).data;
    return d.attention.some(a => a.fileId === permit.fileId);
  })());

  t('updating a stage resets the file\'s "no update" clock', (() => {
    const before = be.run('findBy_', 'Files', 'file_id', permit.fileId);
    const wasStale = ['stale', 'overdue', 'critical'].includes(String(before.risk));
    be.api('stages.update', {
      stageUid: dcStage.stageUid, status: 'submitted', ackNo: 'DC/CASE/2026/441',
      remarks: 'Visited the office. Dealing assistant says the report is due this week.'
    }, adminToken);
    const after = be.run('findBy_', 'Files', 'file_id', permit.fileId);
    const touched = parseDateSafe(after.last_activity_at);
    const fresh = touched && (Date.now() + be.offsetMs - touched.getTime()) < 60000;
    return wasStale && fresh && String(after.risk) === 'ok';
  })());

  t('updating the stage resolves the alert', (() => {
    be.api('stages.update', {
      stageUid: dcStage.stageUid, status: 'submitted',
      ackNo: 'DC/CASE/2026/441',
      remarks: 'Spoke to the dealing assistant — file is with the Circle Officer for report.'
    }, adminToken);
    const open = be.run('filter_', 'Alerts', a =>
      String(a.stage_uid) === dcStage.stageUid &&
      ['new', 'sent', 'read'].includes(String(a.status)));
    return open.length === 0;
  })());

  /* ───────────── 7. Overdue, idle and nudges ───────────── */
  section('7 · Overdue, idle files and nudges');

  be.advanceDays(25);
  be.run('invalidate_');
  be.run('recomputeAll_');
  const scanLate = be.run('scanEscalations_');
  relogin();

  t('the escalation scan reports what it found',
    scanLate && typeof scanLate.scanned === 'number' && scanLate.scanned >= 2, scanLate);
  t('overdue stages are detected', scanLate.overdue > 0, scanLate);

  const overdueAlerts = be.run('filter_', 'Alerts',
    a => ['stage_overdue', 'stage_critical'].includes(String(a.kind)));
  t('overdue alerts raised', overdueAlerts.length > 0);
  t('an overdue alert states how many days over',
    overdueAlerts.length && /overdue/i.test(String(overdueAlerts[0].title)));

  const nudge = be.api('nudge',
    { fileId: permit.fileId, message: 'Please visit the DC Office today.' }, adminToken);
  t('admin can nudge the assigned staff', nudge.ok && nudge.data.to === 'RAJU01', nudge.error);
  t('the nudge is addressed to that staff member', (() => {
    const n = be.run('filter_', 'Alerts', a => String(a.kind) === 'nudge');
    return n.length === 1 && String(n[0].target_staff) === 'RAJU01';
  })());
  t('staff cannot nudge', (() => {
    const r = be.api('nudge', { fileId: permit.fileId }, staffToken);
    return !r.ok && r.error.code === 'FORBIDDEN';
  })());

  /* ───────────── 8. Scoping and permissions ───────────── */
  section('8 · What each role can see');

  const adminFiles = be.api('files.list', {}, adminToken).data;
  const staffFiles = be.api('files.list', {}, staffToken).data;
  t('admin sees every file', adminFiles.total === 3, adminFiles.total);
  t('staff sees only their own', staffFiles.files.every(f => f.assignedTo === 'RAJU01'));

  const other = be.api('files.create',
    { typeId: 'NOC', clientName: 'Someone Else', assignedTo: 'ADMIN' }, adminToken).data;
  t('staff cannot open a file assigned to someone else', (() => {
    const r = be.api('files.get', { fileId: other.fileId }, staffToken);
    return !r.ok && r.error.code === 'FORBIDDEN';
  })());
  t('staff cannot reassign a file', (() => {
    const r = be.api('files.update', { fileId: permit.fileId, assignedTo: 'ADMIN' }, staffToken);
    return !r.ok && r.error.code === 'FORBIDDEN';
  })());
  t('staff cannot change settings', (() => {
    const r = be.api('settings.save', { changes: { 'org.name': 'Hacked' } }, staffToken);
    return !r.ok && r.error.code === 'FORBIDDEN';
  })());
  t('staff cannot read the reports', (() => {
    const r = be.api('reports', { kind: 'staff' }, staffToken);
    return !r.ok && r.error.code === 'FORBIDDEN';
  })());

  /* ───────────── 9. Settings and workflow authoring ───────────── */
  section('9 · Editing the system from Settings');

  const settings = expectOk(be.api('settings.all', {}, adminToken), 'settings load');
  t('settings arrive grouped for the UI', settings && Object.keys(settings.groups).length >= 6,
    settings && Object.keys(settings.groups));
  t('admin may edit', settings.canEdit === true);
  t('hidden meta keys are not exposed',
    !Object.values(settings.groups).flat().some(s => s.key.startsWith('_meta')));

  expectOk(be.api('settings.save',
    { changes: { 'sla.stale_days': '1', 'org.name': 'Brahmaputra Land Services' } }, adminToken),
    'admin changes the no-update threshold');
  t('the new value is live', be.run('setting_', 'sla.stale_days', '2') === '1');
  t('organisation name updated', be.run('setting_', 'org.name', '') === 'Brahmaputra Land Services');

  const newType = expectOk(be.api('workTypes.save',
    { name: 'Tenancy Certificate', category: 'Certificate', slaDays: 20 }, adminToken),
    'admin creates a new work type');
  t('the new type is usable immediately', (() => {
    const tmpl = be.run('filter_', 'StageTemplates', s => String(s.type_id) === newType.typeId);
    return tmpl.length === 6;
  })());

  expectOk(be.api('templates.save', {
    typeId: newType.typeId,
    stages: [
      { stageName: 'Collect documents', officeId: 'OFFICE', slaDays: 2, mandatory: true, blocksNext: true },
      { stageName: 'Submit at Circle Office', officeId: 'CIRCLE', slaDays: 1, mandatory: true, blocksNext: true, requiresAck: true },
      { stageName: 'Certificate issued', officeId: 'CIRCLE', slaDays: 12, mandatory: true, blocksNext: true },
      { stageName: 'Handover', officeId: 'ARCHIVE', slaDays: 1, mandatory: true }
    ]
  }, adminToken), 'admin rewrites that workflow');

  t('the workflow now has exactly 4 steps', (() => {
    const tmpl = be.run('filter_', 'StageTemplates', s => String(s.type_id) === newType.typeId);
    return tmpl.length === 4;
  })());

  t('a file opened on the new workflow follows it', (() => {
    const f = be.api('files.create',
      { typeId: newType.typeId, clientName: 'Test Tenant', assignedTo: 'ADMIN' }, adminToken);
    if (!f.ok) return false;
    const d = be.api('files.get', { fileId: f.data.fileId }, adminToken).data;
    return d.stages.length === 4 && d.stages[1].requiresAck === true;
  })());

  t('files already open keep their original steps', (() => {
    const d = be.api('files.get', { fileId }, adminToken).data;
    return d.stages.length === 12;
  })());

  expectOk(be.api('offices.save',
    { name: 'Circle Office, Rangiya', kind: 'govt', typicalDays: 12, phone: '0361-000000' }, adminToken),
    'admin adds a new office');

  t('turning the sequence rule off relaxes the gate', (() => {
    be.api('settings.save', { changes: { 'rules.enforce_sequence': 'false' } }, adminToken);
    const f = be.api('files.create',
      { typeId: 'MUTATION', clientName: 'Gate Test', assignedTo: 'ADMIN' }, adminToken).data;
    const d = be.api('files.get', { fileId: f.fileId }, adminToken).data;
    const later = d.stages[4];
    const r = be.api('stages.update',
      { stageUid: later.stageUid, status: 'in_progress' }, adminToken);
    be.api('settings.save', { changes: { 'rules.enforce_sequence': 'true' } }, adminToken);
    return r.ok;
  })());

  /* ───────────── 10. Push delivery queue ───────────── */
  section('10 · Push delivery');

  expectOk(be.api('push.subscribe', {
    endpoint: 'https://fcm.googleapis.com/fcm/send/TESTENDPOINT',
    p256dh: 'BPtest', auth: 'authtest', device: 'Android · Chrome'
  }, adminToken), 'admin registers a phone for push');

  expectOk(be.api('push.test', {}, adminToken), 'a test alert is queued');

  const pending = expectOk(be.run('pendingPushes_', {}), 'the delivery queue is readable');
  t('there are messages waiting', pending.messages.length > 0, pending.messages.length);
  t('each message carries its devices',
    pending.messages.every(m => Array.isArray(m.devices)));
  t('the admin device is targeted',
    pending.messages.some(m => m.devices.some(d => d.endpoint.includes('TESTENDPOINT'))));
  t('messages carry a deep link', pending.messages.every(m => typeof m.url === 'string'));
  t('payload stays under the 4KB push limit',
    pending.messages.every(m => JSON.stringify({
      title: m.title, body: m.body, url: m.url, tag: m.tag
    }).length < 3500));

  const delivered = pending.messages.map(m => m.alertId);
  expectOk(be.run('markPushed_', { delivered, okSubs: [] }), 'delivery is reported back');
  t('delivered alerts are not sent twice', (() => {
    const again = be.run('pendingPushes_', {});
    return again.data.messages.length === 0;
  })());

  t('an expired subscription is deactivated', (() => {
    const sub = be.run('readTable_', 'PushSubs')[0];
    be.run('markPushed_', { delivered: [], expired: [String(sub.sub_id)] });
    const after = be.run('readTable_', 'PushSubs')[0];
    return !String(after.active);
  })());

  t('quiet hours hold back non-critical push', (() => {
    be.api('settings.save',
      { changes: { 'alerts.quiet_start': '0', 'alerts.quiet_end': '23' } }, adminToken);
    be.run('raiseAlert_', {
      kind: 'file_idle', severity: 'warn', title: 'Quiet test', body: 'x',
      target_role: 'admin', fingerprint: 'quiet-test-' + Date.now()
    });
    const q = be.run('pendingPushes_', {});
    const held = q.data.inQuiet === true;
    be.api('settings.save',
      { changes: { 'alerts.quiet_start': '22', 'alerts.quiet_end': '7' } }, adminToken);
    return held;
  })());

  /* ───────────── 11. Reports, search and export ───────────── */
  section('11 · Reports, search and export');

  ['overview', 'aging', 'office', 'stageTiming', 'staff', 'throughput'].forEach(kind => {
    const r = be.api('reports', { kind }, adminToken);
    t(`report "${kind}" renders`, r.ok, r.error);
  });

  const search = expectOk(be.api('search', { q: 'panikhaiti' }, adminToken), 'search finds a file by village');
  t('search matched the right file', search.files.some(f => f.fileId === permit.fileId));
  t('short queries are ignored',
    be.api('search', { q: 'a' }, adminToken).data.files.length === 0);

  const csv = expectOk(be.api('export.csv', {}, adminToken), 'CSV export works');
  t('CSV has a header row and data', csv.csv.split('\n').length > 2);
  t('CSV escapes commas safely', !/,\s*Affidavit —[^"]*,/.test(csv.csv.split('\n')[1] || ''));
  t('CSV filename is dated', /^bhumi-files-\d{4}-\d{2}-\d{2}\.csv$/.test(csv.filename), csv.filename);

  /* ───────────── 12. Clients, comments, audit ───────────── */
  section('12 · Clients, comments and the audit trail');

  const client = expectOk(be.api('clients.save',
    { name: 'Pranab Das', phone: '9876500000', village: 'Sonapur', partyRole: 'Buyer' }, adminToken),
    'a client is saved');
  t('the client list counts their files', (() => {
    const list = be.api('clients.list', {}, adminToken).data.clients;
    return list.length === 1 && list[0].name === 'Pranab Das';
  })());
  expectOk(be.api('clients.save',
    { clientId: client.clientId, name: 'Pranab Das', phone: '9876511111' }, adminToken),
    'the client is updated');

  expectOk(be.api('comments.add',
    { fileId, body: 'Client will bring the stamp paper on Monday.' }, adminToken),
    'a comment is added');
  t('the comment appears on the file', (() => {
    const d = be.api('files.get', { fileId }, adminToken).data;
    return d.comments.length === 1 && d.comments[0].body.includes('stamp paper');
  })());

  const activity = expectOk(be.api('activity.list', { fileId }, adminToken), 'the audit log reads back');
  t('every stage change was recorded', activity.activity.length >= 10, activity.activity.length);
  t('the log names who did it',
    activity.activity.every(a => a.actorId));
  t('the log records the sequence of stage changes',
    activity.activity.some(a => a.action === 'stage_completed'));

  /* ───────────── 13. Holidays and working days ───────────── */
  section('13 · Working days and holidays');

  expectOk(be.api('holidays.save', {
    holidays: [{ date: '2026-04-14', name: 'Bohag Bihu' }, { date: '2026-04-15', name: 'Bohag Bihu' }]
  }, adminToken), 'holidays are saved');
  t('two holidays stored', be.run('readTable_', 'Holidays').length === 2);

  t('working-day maths skips Sundays', (() => {
    const s = be.run('settings_');
    // A Thursday + 3 working days should land on the following Tuesday.
    const start = new Date('2026-01-01T06:00:00Z');   // Thursday
    const end = be.run('addWorkingDays_', start, 3, s);
    return end.getDay() !== 0;
  })());

  /* ───────────── 14. Hold, resume and completion ───────────── */
  section('14 · Hold, resume and completion');

  expectOk(be.api('files.update',
    { fileId: permit.fileId, status: 'on_hold', holdReason: 'Client arranging the premium amount' },
    adminToken), 'a file can be put on hold');
  t('a held file raises no new alerts', (() => {
    const before = be.run('readTable_', 'Alerts').length;
    be.advanceDays(10);
    be.run('invalidate_');
    be.run('recomputeAll_');
    be.run('scanEscalations_');
    const held = be.run('filter_', 'Alerts',
      a => String(a.file_id) === permit.fileId && String(a.kind) === 'no_update'
        && ['new'].includes(String(a.status)));
    return held.length === 0;
  })());
  relogin();
  expectOk(be.api('files.update', { fileId: permit.fileId, status: 'active' }, adminToken),
    'the file resumes after signing in again');

  t('completing every stage completes the file', (() => {
    const f = be.api('files.create',
      { typeId: 'CERTIFIED_COPY', clientName: 'Quick One', assignedTo: 'ADMIN' }, adminToken).data;
    let d = be.api('files.get', { fileId: f.fileId }, adminToken).data;
    for (const s of d.stages) {
      const p = { stageUid: s.stageUid, status: 'completed' };
      if (s.requiresAck) p.ackNo = 'A' + s.seq;
      be.api('stages.update', p, adminToken);
    }
    d = be.api('files.get', { fileId: f.fileId }, adminToken).data;
    return d.file.status === 'completed' && d.file.progressPct === 100;
  })());

  t('a completion alert reaches the admin', (() => {
    const done = be.run('filter_', 'Alerts', a => String(a.kind) === 'file_completed');
    return done.length >= 1;
  })());

  /* ───────────── 15. Robustness ───────────── */
  section('15 · Robustness');

  t('unknown actions are rejected cleanly', (() => {
    const r = be.api('nonsense.action', {}, adminToken);
    return !r.ok && r.error.code === 'UNKNOWN_ACTION';
  })());
  t('a missing file id gives NOT_FOUND', (() => {
    const r = be.api('files.get', { fileId: 'nope' }, adminToken);
    return !r.ok && r.error.code === 'NOT_FOUND';
  })());
  t('creating a file with no work type is refused', (() => {
    const r = be.api('files.create', { clientName: 'X' }, adminToken);
    return !r.ok && r.error.code === 'BAD_INPUT';
  })());
  t('browser GET reveals nothing', (() => {
    const out = be.run('doGet', { parameter: {} });
    return out.getContent().includes('POST requests only');
  })());
  t('signing out revokes the session', (() => {
    const tmp = be.api('auth.login', { staffId: 'RAJU01', pin: '4826' }).data.token;
    be.api('auth.logout', {}, tmp);
    const r = be.api('files.list', {}, tmp);
    return !r.ok && r.error.code === 'UNAUTHENTICATED';
  })());
  t('deactivating an account ends its sessions', (() => {
    const tmp = be.api('auth.login', { staffId: 'RAJU01', pin: '4826' }).data.token;
    be.api('staff.update', { staffId: 'RAJU01', status: 'inactive' }, adminToken);
    const r = be.api('files.list', {}, tmp);
    be.api('staff.update', { staffId: 'RAJU01', status: 'active' }, adminToken);
    return !r.ok && r.error.code === 'UNAUTHENTICATED';
  })());
  t('nightly maintenance runs without error', (() => {
    try { be.run('nightlyMaintenance'); return true; } catch { return false; }
  })());
  t('the demo data seeder works', (() => {
    const out = be.run('seedDemoData');
    return typeof out === 'string' && out.includes('BT-');
  })());

  // Last, because it moves the clock a month forward.
  t('a session older than 30 days is rejected', (() => {
    const tmp = be.api('auth.login', { staffId: 'RAJU01', pin: '4826' }).data.token;
    t('  (a fresh session works first)', be.api('files.list', {}, tmp).ok);
    be.advanceDays(31);
    be.run('invalidate_');
    const r = be.api('files.list', {}, tmp);
    return !r.ok && r.error.code === 'UNAUTHENTICATED';
  })());

  /* ───────────── Summary ───────────── */
  console.log('\n' + '─'.repeat(64));
  if (fail) {
    console.log(`\x1b[31m✗ ${fail} failed\x1b[0m, \x1b[32m${pass} passed\x1b[0m`);
    console.log('\nFailures:\n  ' + failures.join('\n  '));
    process.exit(1);
  } else {
    console.log(`\x1b[32m✓ All ${pass} checks passed\x1b[0m`);
  }
})();
