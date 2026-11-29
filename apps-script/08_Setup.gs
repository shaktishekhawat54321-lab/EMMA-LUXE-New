/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  BHUMI TRACK — Installer
 * ═══════════════════════════════════════════════════════════════════════════
 *  Run `install()` once from the Apps Script editor, or use the
 *  "⚙ Bhumi Track" menu that appears inside the Spreadsheet.
 * ═══════════════════════════════════════════════════════════════════════════
 */

function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('⚙ Bhumi Track')
      .addItem('① Install / repair', 'install')
      .addItem('② Show connection keys', 'showKeys')
      .addSeparator()
      .addItem('Add a staff member', 'menuAddStaff')
      .addItem('Reset a staff PIN', 'menuResetPin')
      .addSeparator()
      .addItem('Run escalation scan now', 'menuScanNow')
      .addItem('Re-seed workflow templates', 'menuReseedWorkflows')
      .addItem('Install background triggers', 'installTriggers')
      .addSeparator()
      .addItem('System health check', 'menuHealth')
      .addToUi();
  } catch (e) { /* not opened from a Sheet */ }
}

/* ───────────────────────────── Install ────────────────────────────────── */

function install() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Open this script from inside its Google Sheet, then run install() again.');

  var props = PropertiesService.getScriptProperties();
  props.setProperty(APP.SHEET_ID_PROP, ss.getId());
  _ss = ss;

  // 1 ── Create every tab
  Object.keys(SCHEMA).forEach(function (name) { sheet_(name, true); });
  invalidate_();
  _headerCache = {};

  // 2 ── Shared secret
  var secret = props.getProperty(APP.SHARED_SECRET_PROP);
  if (!secret) {
    secret = randomToken_(64);
    props.setProperty(APP.SHARED_SECRET_PROP, secret);
  }

  // 3 ── Seed reference data (only fills what is missing — never overwrites)
  var seeded = seedAll_();

  // 4 ── First admin
  var adminCreated = null;
  if (readTable_('Staff').length === 0) {
    var pin = String(Math.floor(1000 + Math.random() * 9000));
    var salt = randomToken_(16);
    insert_('Staff', {
      staff_id: 'ADMIN', name: 'Administrator', role: 'admin',
      designation: 'Owner', pin_hash: hashPin_(pin, salt), pin_salt: salt,
      must_change_pin: 'true', status: 'active', colour: '#6366f1',
      notify_push: 'true', failed_attempts: 0,
      created_at: iso_(now_()), created_by: 'install'
    });
    adminCreated = { staffId: 'ADMIN', pin: pin };
  }

  // 5 ── Cosmetics & protection
  beautify_();
  installTriggers();

  saveSetting_('_meta.seeded_at', iso_(now_()), 'install');
  saveSetting_('_meta.schema_version', '1', 'install');

  var msg = [
    '✅  ' + APP.NAME + ' v' + APP.VERSION + ' installed.',
    '',
    'SPREADSHEET_ID      ' + ss.getId(),
    'API_SHARED_SECRET   ' + secret,
    '',
    'Seeded: ' + seeded.offices + ' offices, ' + seeded.workTypes + ' work types, ' +
      seeded.stages + ' stage templates, ' + seeded.settings + ' settings.'
  ];
  if (adminCreated) {
    msg.push('', '👤 First Admin account');
    msg.push('    Staff ID: ' + adminCreated.staffId);
    msg.push('    PIN:      ' + adminCreated.pin + '   (you will be asked to change it on first sign-in)');
  }
  msg.push('', 'Next: Deploy → New deployment → Web app → Execute as "Me", Access "Anyone".');
  msg.push('Then paste the /exec URL and the secret above into Netlify environment variables.');

  var out = msg.join('\n');
  try { SpreadsheetApp.getUi().alert(out); } catch (e) {}
  console.log(out);
  return out;
}

function seedAll_() {
  var counts = { offices: 0, workTypes: 0, stages: 0, settings: 0 };

  // Offices
  var haveOffices = {};
  readTable_('Offices').forEach(function (o) { haveOffices[str_(o.office_id)] = true; });
  var newOffices = SEED_OFFICES.filter(function (r) { return !haveOffices[r[0]]; })
    .map(function (r, i) {
      return {
        office_id: r[0], name: r[1], short: r[2], kind: r[3],
        typical_days: r[4], colour: r[5], icon: r[6],
        active: 'true', sort: SEED_OFFICES.indexOf(r) + 1
      };
    });
  counts.offices = insertMany_('Offices', newOffices);

  // Work types
  var haveTypes = {};
  readTable_('WorkTypes').forEach(function (t) { haveTypes[str_(t.type_id)] = true; });
  var newTypes = SEED_WORKTYPES.filter(function (r) { return !haveTypes[r[0]]; })
    .map(function (r) {
      return {
        type_id: r[0], name: r[1], short: r[2], category: r[3],
        icon: r[4], colour: r[5], default_sla_days: r[6],
        default_fee: 0, active: 'true', sort: SEED_WORKTYPES.indexOf(r) + 1,
        description: ''
      };
    });
  counts.workTypes = insertMany_('WorkTypes', newTypes);

  // Stage templates — only for work types that have none yet
  var existingByType = {};
  readTable_('StageTemplates').forEach(function (t) { existingByType[str_(t.type_id)] = true; });
  var allStages = [];
  Object.keys(SEED_STAGES).forEach(function (typeId) {
    if (existingByType[typeId]) return;
    SEED_STAGES[typeId].forEach(function (r, i) {
      allStages.push({
        template_id: uid_('tpl'), type_id: typeId, seq: i + 1,
        stage_name: r[0], office_id: r[1], sla_days: r[2],
        warn_days: Math.max(1, Math.round(r[2] * 0.7)),
        mandatory: r[3] ? 'true' : '',
        requires_ack: r[4] ? 'true' : '',
        requires_remark: '',
        blocks_next: r[5] ? 'true' : '',
        hint: r[6] || '', active: 'true'
      });
    });
  });
  counts.stages = insertMany_('StageTemplates', allStages);

  // Settings
  var haveSettings = {};
  readTable_('Settings').forEach(function (s) { haveSettings[str_(s.key)] = true; });
  var newSettings = SEED_SETTINGS.filter(function (r) { return !haveSettings[r[0]]; })
    .map(function (r, i) {
      return {
        key: r[0], value: r[1], type: r[2], group: r[3],
        label: r[4], help: r[5], options: r[6],
        sort: SEED_SETTINGS.indexOf(r), updated_at: iso_(now_()), updated_by: 'install'
      };
    });
  counts.settings = insertMany_('Settings', newSettings);
  _settingsCache = null;

  return counts;
}

/** Column widths, freezes, banding and validation so the Sheet is readable. */
function beautify_() {
  var ss = ss_();
  var widths = {
    Settings:       [220, 260, 90, 140, 240, 360, 200, 60, 160, 110],
    Staff:          [110, 180, 90, 150, 130, 200, 120, 100, 110, 90, 90, 160, 100, 100, 110, 160, 160, 160, 160, 110, 240],
    Files:          [140, 120, 300, 150, 140, 180, 180, 220, 120, 160, 110, 160, 90, 90, 90, 140, 140, 140, 140, 110, 90, 100, 200, 90, 220, 140, 160, 160, 160, 120, 90, 90, 110, 110, 140, 160, 160, 220, 160, 110, 160, 110],
    FileStages:     [140, 140, 60, 300, 130, 110, 110, 80, 160, 160, 160, 160, 160, 220, 300, 110, 90, 90, 90, 90, 160, 80, 90],
    Activity:       [140, 160, 140, 140, 110, 160, 140, 120, 200, 200, 380, 90],
    Alerts:         [140, 160, 130, 90, 140, 120, 140, 320, 460, 100, 110, 90, 260, 90, 160, 160, 160, 160, 110, 80, 200],
    StageTemplates: [140, 160, 60, 320, 130, 90, 90, 90, 100, 110, 100, 360, 70],
    WorkTypes:      [160, 300, 130, 140, 320, 110, 90, 110, 100, 70, 60],
    Offices:        [130, 280, 100, 100, 260, 160, 130, 100, 90, 110, 70, 60, 240],
    Clients:        [140, 200, 130, 130, 130, 200, 260, 140, 140, 140, 140, 110, 160, 240, 160, 110],
    Comments:       [140, 140, 140, 110, 160, 160, 460, 70],
    PushSubs:       [140, 110, 420, 200, 140, 160, 220, 160, 160, 90, 70],
    Sessions:       [320, 110, 160, 160, 160, 260, 80, 160],
    Holidays:       [120, 260, 120]
  };

  Object.keys(SCHEMA).forEach(function (name) {
    var sh = ss.getSheetByName(name);
    if (!sh) return;
    try {
      sh.setFrozenRows(1);
      var w = widths[name];
      if (w) for (var i = 0; i < w.length && i < sh.getMaxColumns(); i++) sh.setColumnWidth(i + 1, w[i]);
      var head = sh.getRange(1, 1, 1, sh.getLastColumn());
      head.setFontWeight('bold').setBackground('#1e293b').setFontColor('#ffffff')
          .setVerticalAlignment('middle').setWrap(false);
      sh.setRowHeight(1, 30);
    } catch (e) { logErr_('beautify/' + name, e); }
  });

  // Hide credential columns from casual view.
  try {
    var staff = ss.getSheetByName('Staff');
    var head = headers_('Staff');
    [['pin_hash'], ['pin_salt']].forEach(function (pair) {
      var idx = head.indexOf(pair[0]);
      if (idx >= 0) staff.hideColumns(idx + 1);
    });
  } catch (e) {}

  // Move operational tabs to the front.
  try {
    ['Files', 'FileStages', 'Alerts', 'Staff', 'Settings'].forEach(function (n, i) {
      var sh = ss.getSheetByName(n);
      if (sh) { ss.setActiveSheet(sh); ss.moveActiveSheet(i + 1); }
    });
    ss.setActiveSheet(ss.getSheetByName('Files'));
  } catch (e) {}
}

/* ───────────────────────────── Triggers ──────────────────────────────── */

/**
 * Background triggers. Netlify's scheduled function is the primary driver
 * for push, but these keep the escalation data fresh (and drive the email /
 * Telegram fallback channels) even if Netlify functions are not deployed.
 */
function installTriggers() {
  var wanted = { tickHourly: 'hourly', nightlyMaintenance: 'nightly' };
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (wanted[t.getHandlerFunction()]) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('tickHourly').timeBased().everyHours(1).create();
  ScriptApp.newTrigger('nightlyMaintenance').timeBased().atHour(2).everyDays(1)
    .inTimezone(APP.TZ).create();
  return 'Background triggers installed.';
}

function tickHourly() {
  try {
    withLock_(function () {
      recomputeAll_();
      scanEscalations_();
    });
    deliverFallbackChannels_();
  } catch (e) { logErr_('tickHourly', e); }
}

function nightlyMaintenance() {
  try {
    pruneSessions_();
    // Trim the activity log so the Sheet stays fast.
    var rows = readTable_('Activity');
    if (rows.length > 8000) {
      var sh = sheet_('Activity');
      sh.deleteRows(2, rows.length - 6000);
      invalidate_('Activity');
    }
    // Archive resolved alerts older than 60 days.
    removeWhere_('Alerts', function (a) {
      var d = parseDate_(a.resolved_at);
      return d && d < addDays_(now_(), -60);
    });
  } catch (e) { logErr_('nightlyMaintenance', e); }
}

/* ─────────────── Fallback channels: email & Telegram ─────────────────── */

/**
 * Optional backup for phone push. Both are off by default and switched on
 * from Settings → Notifications.
 */
function deliverFallbackChannels_() {
  var s = settings_();
  var wantEmail = truthy_(s['alerts.email_enabled']);
  var wantTg = truthy_(s['alerts.telegram_enabled']);
  if (!wantEmail && !wantTg) return 0;

  var pending = filter_('Alerts', function (a) {
    return str_(a.status) === 'new' && SEVERITY_RANK[str_(a.severity)] >= 1;
  });
  if (!pending.length) return 0;

  var lines = pending.map(function (a) {
    return '• [' + str_(a.severity).toUpperCase() + '] ' + str_(a.title) + '\n  ' + str_(a.body);
  });

  if (wantEmail) {
    var to = str_(s['alerts.email_to']);
    if (!to) {
      var admin = findOne_('Staff', function (x) {
        return roleRank_(x.role) >= ROLES.admin && str_(x.email);
      });
      to = admin ? str_(admin.email) : '';
    }
    if (to) {
      try {
        MailApp.sendEmail({
          to: to,
          subject: '[' + str_(setting_('org.name', APP.NAME)) + '] ' + pending.length + ' file alert(s)',
          body: lines.join('\n\n') + '\n\n— ' + APP.NAME
        });
      } catch (e) { logErr_('email', e); }
    }
  }

  if (wantTg) {
    var token = str_(s['alerts.telegram_token']);
    var chat = str_(s['alerts.telegram_chat']);
    if (token && chat) {
      try {
        UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
          method: 'post',
          payload: { chat_id: chat, text: lines.join('\n\n').substring(0, 3900) },
          muteHttpExceptions: true
        });
      } catch (e) { logErr_('telegram', e); }
    }
  }

  // Mark as sent so push does not duplicate them later.
  pending.forEach(function (a) {
    update_('Alerts', 'alert_id', a.alert_id, { status: 'sent', sent_at: iso_(now_()) });
  });
  return pending.length;
}

/* ───────────────────────────── Menu actions ──────────────────────────── */

function showKeys() {
  var props = PropertiesService.getScriptProperties();
  var ui = SpreadsheetApp.getUi();
  ui.alert(
    'Connection keys',
    'Paste these into Netlify → Site settings → Environment variables:\n\n' +
    'API_SHARED_SECRET\n' + str_(props.getProperty(APP.SHARED_SECRET_PROP)) + '\n\n' +
    'GAS_URL\n(Deploy → Manage deployments → copy the Web app URL ending in /exec)\n\n' +
    'SPREADSHEET_ID\n' + str_(props.getProperty(APP.SHEET_ID_PROP)),
    ui.ButtonSet.OK
  );
}

function menuAddStaff() {
  var ui = SpreadsheetApp.getUi();
  var id = ui.prompt('Add staff — step 1 of 3', 'Staff ID (letters/numbers, e.g. RAJU01):', ui.ButtonSet.OK_CANCEL);
  if (id.getSelectedButton() !== ui.Button.OK) return;
  var nm = ui.prompt('Add staff — step 2 of 3', 'Full name:', ui.ButtonSet.OK_CANCEL);
  if (nm.getSelectedButton() !== ui.Button.OK) return;
  var rl = ui.prompt('Add staff — step 3 of 3', 'Role — type admin, manager or staff:', ui.ButtonSet.OK_CANCEL);
  if (rl.getSelectedButton() !== ui.Button.OK) return;

  var fakeCtx = { user: { staffId: 'SHEET', name: 'Sheet Admin', role: 'admin' } };
  var res = staffCreate_(fakeCtx, {
    staffId: id.getResponseText(), name: nm.getResponseText(),
    role: rl.getResponseText(), mustChangePin: true
  });
  if (res.ok) {
    ui.alert('Staff added\n\nStaff ID: ' + res.data.staffId + '\nTemporary PIN: ' + res.data.pin +
             '\n\nThey will be asked to set their own PIN on first sign-in.');
  } else {
    ui.alert('Could not add staff\n\n' + res.error.message);
  }
}

function menuResetPin() {
  var ui = SpreadsheetApp.getUi();
  var id = ui.prompt('Reset PIN', 'Staff ID:', ui.ButtonSet.OK_CANCEL);
  if (id.getSelectedButton() !== ui.Button.OK) return;
  var fakeCtx = { user: { staffId: 'SHEET', name: 'Sheet Admin', role: 'admin' } };
  var res = staffResetPin_(fakeCtx, { staffId: id.getResponseText() });
  ui.alert(res.ok ? ('New temporary PIN: ' + res.data.pin) : res.error.message);
}

function menuScanNow() {
  var summary = withLock_(function () { recomputeAll_(); return scanEscalations_(); });
  var n = deliverFallbackChannels_();
  SpreadsheetApp.getUi().alert(
    'Escalation scan complete\n\n' +
    'Files scanned:     ' + summary.scanned + '\n' +
    'Overdue stages:    ' + summary.overdue + '\n' +
    'No update:         ' + summary.noUpdate + '\n' +
    'Idle files:        ' + summary.idle + '\n' +
    'Blocked:           ' + summary.blocked + '\n' +
    'Sequence gaps:     ' + summary.gaps + '\n' +
    'Alerts raised:     ' + summary.raised + '\n' +
    'Fallback messages: ' + n
  );
}

function menuReseedWorkflows() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.alert('Re-seed workflow templates',
    'This adds any missing work types and their stage templates. ' +
    'Work types you have already customised are left untouched. Continue?',
    ui.ButtonSet.YES_NO);
  if (r !== ui.Button.YES) return;
  var c = seedAll_();
  ui.alert('Added ' + c.workTypes + ' work types, ' + c.stages + ' stages, ' +
           c.offices + ' offices and ' + c.settings + ' settings.');
}

function menuHealth() {
  var props = PropertiesService.getScriptProperties();
  var issues = [];
  if (!props.getProperty(APP.SHEET_ID_PROP)) issues.push('• Spreadsheet not bound — run Install.');
  if (!props.getProperty(APP.SHARED_SECRET_PROP)) issues.push('• No shared secret — run Install.');
  if (!readTable_('Staff').length) issues.push('• No staff accounts.');
  if (!readTable_('WorkTypes').length) issues.push('• No work types — run Re-seed.');
  var admins = filter_('Staff', function (s) { return roleRank_(s.role) >= ROLES.admin; });
  if (!admins.length) issues.push('• No Admin account.');
  var triggers = ScriptApp.getProjectTriggers().length;
  if (!triggers) issues.push('• No background triggers — run Install background triggers.');

  SpreadsheetApp.getUi().alert(
    APP.NAME + ' health check\n\n' +
    'Version        ' + APP.VERSION + '\n' +
    'Files          ' + readTable_('Files').length + '\n' +
    'Live stages    ' + filter_('FileStages', function (s) { return STAGE_CLOSED.indexOf(str_(s.status)) === -1; }).length + '\n' +
    'Staff          ' + readTable_('Staff').length + '\n' +
    'Work types     ' + readTable_('WorkTypes').length + '\n' +
    'Open alerts    ' + filter_('Alerts', function (a) { return ['new','sent','read'].indexOf(str_(a.status)) >= 0; }).length + '\n' +
    'Push devices   ' + filter_('PushSubs', function (x) { return truthy_(x.active); }).length + '\n' +
    'Triggers       ' + triggers + '\n\n' +
    (issues.length ? 'Issues found:\n' + issues.join('\n') : '✅ Everything looks healthy.')
  );
}

/* ─────────────────────── Demo data (optional) ────────────────────────── */

/**
 * Creates a handful of realistic files so you can see the system working
 * before entering real data. Safe to run once; delete the rows afterwards.
 */
function seedDemoData() {
  var ctx = { user: { staffId: 'ADMIN', name: 'Administrator', role: 'admin' } };
  var samples = [
    { typeId: 'BUYER_SELLER_AFF', title: 'Affidavit — Bora to Das', clientName: 'Pranab Das',
      counterparty: 'Jitu Bora', copattadars: 'Rumi Bora, Hiren Bora',
      pattaNo: 'PP-118', dagNo: '452', village: 'Sonapur', mouza: 'Dimoria', circle: 'Sonapur',
      landClass: 'Faringati (dry / high land)', areaBigha: 2, areaKatha: 1, priority: 'High' },
    { typeId: 'RECLASSIFICATION', title: 'Agri → Non-Agri, Dag 1207', clientName: 'Nabajyoti Enterprise',
      pattaNo: 'PP-77', dagNo: '1207', village: 'Panikhaiti', mouza: 'Beltola', circle: 'Guwahati',
      landClass: 'Rupit (wet paddy)', areaBigha: 5, priority: 'Urgent' },
    { typeId: 'NEC_FORM50', title: 'NEC 30 years — Dag 904', clientName: 'Sangita Kalita',
      pattaNo: 'PP-233', dagNo: '904', village: 'Changsari', mouza: 'Rangmahal', circle: 'Rangiya',
      priority: 'Normal' },
    { typeId: 'PARTITION', title: 'Partition among 4 co-pattadars', clientName: 'Deka family',
      copattadars: 'Bhupen Deka, Mina Deka, Raju Deka, Anita Deka',
      pattaNo: 'PP-19', dagNo: '331', village: 'Hajo', mouza: 'Bongshor', circle: 'Hajo',
      priority: 'Normal' },
    { typeId: 'MUTATION', title: 'Namjari after sale — Dag 55', clientName: 'Imran Hussain',
      pattaNo: 'PP-402', dagNo: '55', village: 'Jalukbari', mouza: 'Guwahati', circle: 'Guwahati',
      priority: 'High' }
  ];
  var made = [];
  samples.forEach(function (s) {
    var r = fileCreate_(ctx, s);
    if (r.ok) made.push(r.data.refNo);
  });
  return 'Created: ' + made.join(', ');
}
