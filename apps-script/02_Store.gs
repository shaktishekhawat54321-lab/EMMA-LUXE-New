/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  BHUMI TRACK — Google Sheets data layer
 * ═══════════════════════════════════════════════════════════════════════════
 *  Every tab is treated as a table whose first row is the header. Rows are
 *  read as plain objects keyed by header name. A short-lived script cache
 *  keeps repeat reads inside a single request cheap.
 * ═══════════════════════════════════════════════════════════════════════════
 */

var _ss = null;
var _tableCache = {};
var _headerCache = {};

function ss_() {
  if (_ss) return _ss;
  var id = PropertiesService.getScriptProperties().getProperty(APP.SHEET_ID_PROP);
  _ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
  if (!_ss) throw new Error('No spreadsheet bound. Run Setup → Install first.');
  return _ss;
}

function sheet_(name, createIfMissing) {
  var ss = ss_();
  var sh = ss.getSheetByName(name);
  if (!sh && createIfMissing) {
    sh = ss.insertSheet(name);
    var cols = SCHEMA[name];
    if (cols) {
      sh.getRange(1, 1, 1, cols.length).setValues([cols]);
      sh.setFrozenRows(1);
      sh.getRange(1, 1, 1, cols.length)
        .setFontWeight('bold')
        .setBackground('#1e293b')
        .setFontColor('#ffffff');
    }
  }
  if (!sh) throw new Error('Sheet tab not found: ' + name);
  return sh;
}

function headers_(name) {
  if (_headerCache[name]) return _headerCache[name];
  var sh = sheet_(name, true);
  var lastCol = sh.getLastColumn();
  var head = lastCol > 0 ? sh.getRange(1, 1, 1, lastCol).getValues()[0] : [];
  head = head.map(function (h) { return String(h || '').trim(); });
  // Self-heal: append any schema column that is missing.
  var want = SCHEMA[name] || [];
  var missing = want.filter(function (c) { return head.indexOf(c) === -1; });
  if (missing.length) {
    sh.getRange(1, head.length + 1, 1, missing.length).setValues([missing])
      .setFontWeight('bold').setBackground('#1e293b').setFontColor('#ffffff');
    head = head.concat(missing);
  }
  _headerCache[name] = head;
  return head;
}

/** Read an entire tab as an array of objects. */
function readTable_(name) {
  if (_tableCache[name]) return _tableCache[name];
  var sh = sheet_(name, true);
  var head = headers_(name);
  var lastRow = sh.getLastRow();
  if (lastRow < 2 || !head.length) { _tableCache[name] = []; return []; }

  var values = sh.getRange(2, 1, lastRow - 1, head.length).getValues();
  var out = [];
  for (var r = 0; r < values.length; r++) {
    var row = values[r];
    // Skip fully blank rows
    var blank = true;
    for (var c = 0; c < row.length; c++) { if (row[c] !== '' && row[c] !== null) { blank = false; break; } }
    if (blank) continue;
    var obj = { _row: r + 2 };
    for (var i = 0; i < head.length; i++) obj[head[i]] = row[i];
    out.push(obj);
  }
  _tableCache[name] = out;
  return out;
}

function invalidate_(name) {
  if (name) delete _tableCache[name]; else _tableCache = {};
}

/** Append one object as a row. */
function insert_(name, obj) {
  var sh = sheet_(name, true);
  var head = headers_(name);
  var row = head.map(function (h) {
    var v = obj[h];
    if (v === undefined || v === null) return '';
    if (v instanceof Date) return iso_(v);
    if (typeof v === 'object') return JSON.stringify(v);
    return v;
  });
  sh.appendRow(row);
  invalidate_(name);
  return obj;
}

/** Append many objects in one write — far faster than repeated appendRow. */
function insertMany_(name, objs) {
  if (!objs || !objs.length) return 0;
  var sh = sheet_(name, true);
  var head = headers_(name);
  var rows = objs.map(function (obj) {
    return head.map(function (h) {
      var v = obj[h];
      if (v === undefined || v === null) return '';
      if (v instanceof Date) return iso_(v);
      if (typeof v === 'object') return JSON.stringify(v);
      return v;
    });
  });
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, head.length).setValues(rows);
  invalidate_(name);
  return rows.length;
}

/** Patch specific fields of the row identified by keyField === keyValue. */
function update_(name, keyField, keyValue, patch) {
  var sh = sheet_(name, true);
  var head = headers_(name);
  var rows = readTable_(name);
  var target = null;
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][keyField]) === String(keyValue)) { target = rows[i]; break; }
  }
  if (!target) return null;

  var rowIdx = target._row;
  var updates = [];
  Object.keys(patch).forEach(function (k) {
    var col = head.indexOf(k);
    if (col === -1) return;
    var v = patch[k];
    if (v === undefined) return;
    if (v === null) v = '';
    else if (v instanceof Date) v = iso_(v);
    else if (typeof v === 'object') v = JSON.stringify(v);
    updates.push({ col: col + 1, v: v });
    target[k] = v;
  });

  // Group contiguous columns into single setValues calls.
  updates.sort(function (a, b) { return a.col - b.col; });
  var i2 = 0;
  while (i2 < updates.length) {
    var start = i2, vals = [updates[i2].v];
    while (i2 + 1 < updates.length && updates[i2 + 1].col === updates[i2].col + 1) {
      i2++; vals.push(updates[i2].v);
    }
    sh.getRange(rowIdx, updates[start].col, 1, vals.length).setValues([vals]);
    i2++;
  }
  invalidate_(name);
  return target;
}

/** Patch many rows at once. ops = [{key, patch}] */
function updateMany_(name, keyField, ops) {
  var done = 0;
  for (var i = 0; i < ops.length; i++) {
    if (update_(name, keyField, ops[i].key, ops[i].patch)) done++;
  }
  return done;
}

function remove_(name, keyField, keyValue) {
  var sh = sheet_(name, true);
  var rows = readTable_(name);
  for (var i = rows.length - 1; i >= 0; i--) {
    if (String(rows[i][keyField]) === String(keyValue)) {
      sh.deleteRow(rows[i]._row);
      invalidate_(name);
      return true;
    }
  }
  return false;
}

function removeWhere_(name, predicate) {
  var sh = sheet_(name, true);
  var rows = readTable_(name);
  var victims = rows.filter(predicate).map(function (r) { return r._row; }).sort(function (a, b) { return b - a; });
  victims.forEach(function (r) { sh.deleteRow(r); });
  if (victims.length) invalidate_(name);
  return victims.length;
}

function findOne_(name, predicate) {
  var rows = readTable_(name);
  for (var i = 0; i < rows.length; i++) if (predicate(rows[i])) return rows[i];
  return null;
}

function findBy_(name, field, value) {
  return findOne_(name, function (r) { return String(r[field]) === String(value); });
}

function filter_(name, predicate) {
  return readTable_(name).filter(predicate);
}

/** Replace an entire tab's data rows in one operation. */
function replaceTable_(name, objs) {
  var sh = sheet_(name, true);
  var head = headers_(name);
  var last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, sh.getLastColumn()).clearContent();
  if (objs && objs.length) {
    var rows = objs.map(function (obj) {
      return head.map(function (h) {
        var v = obj[h];
        if (v === undefined || v === null) return '';
        if (v instanceof Date) return iso_(v);
        if (typeof v === 'object') return JSON.stringify(v);
        return v;
      });
    });
    sh.getRange(2, 1, rows.length, head.length).setValues(rows);
  }
  invalidate_(name);
  return (objs || []).length;
}

/* ───────────────────────────── Settings ───────────────────────────────── */

var _settingsCache = null;

function settings_() {
  if (_settingsCache) return _settingsCache;
  var rows = readTable_('Settings');
  var map = {};
  rows.forEach(function (r) {
    if (!r.key) return;
    map[String(r.key)] = r.value;
  });
  _settingsCache = map;
  return map;
}

function setting_(key, dflt) {
  var v = settings_()[key];
  return (v === undefined || v === '' || v === null) ? dflt : v;
}

function settingBool_(key, dflt) {
  var v = settings_()[key];
  if (v === undefined || v === '' || v === null) return !!dflt;
  return truthy_(v);
}

function settingNum_(key, dflt) {
  return num_(settings_()[key], dflt);
}

function saveSetting_(key, value, actor) {
  var existing = findBy_('Settings', 'key', key);
  if (existing) {
    update_('Settings', 'key', key, {
      value: value, updated_at: iso_(now_()), updated_by: actor || ''
    });
  } else {
    insert_('Settings', {
      key: key, value: value, type: 'text', group: 'Custom',
      label: key, updated_at: iso_(now_()), updated_by: actor || ''
    });
  }
  _settingsCache = null;
}

/* ───────────────────────────── Locking ────────────────────────────────── */

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  var acquired = false;
  try {
    acquired = lock.tryLock(APP.LOCK_WAIT_MS);
    if (!acquired) throw new Error('System busy — please try again in a moment.');
    return fn();
  } finally {
    if (acquired) { try { lock.releaseLock(); } catch (e) {} }
  }
}

/* ───────────────────────── Reference numbers ──────────────────────────── */

function nextRefNo_() {
  var prefix = str_(setting_('org.ref_prefix', 'BT')).toUpperCase() || 'BT';
  var year = Utilities.formatDate(now_(), APP.TZ, 'yyyy');
  var rows = readTable_('Files');
  var max = 0;
  var re = new RegExp('^' + prefix + '-' + year + '-(\\d+)$');
  rows.forEach(function (f) {
    var m = re.exec(str_(f.ref_no).trim());
    if (m) { var n = parseInt(m[1], 10); if (n > max) max = n; }
  });
  var next = max + 1;
  return prefix + '-' + year + '-' + ('0000' + next).slice(-4);
}
