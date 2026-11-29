/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  BHUMI TRACK — Utilities
 * ═══════════════════════════════════════════════════════════════════════════
 */

/* ───────────────────────────── IDs & random ───────────────────────────── */

function uid_(prefix) {
  var s = Utilities.getUuid().replace(/-/g, '');
  return (prefix ? prefix + '_' : '') + s.substring(0, 16);
}

function randomToken_(bytes) {
  var n = bytes || 32, out = '';
  var alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  var rnd = Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid();
  rnd = rnd.replace(/-/g, '');
  for (var i = 0; i < n; i++) {
    var idx = (rnd.charCodeAt(i % rnd.length) + Math.floor(Math.random() * 61)) % alphabet.length;
    out += alphabet.charAt(idx);
  }
  return out;
}

/* ───────────────────────────── Hashing ────────────────────────────────── */

function sha256_(str) {
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, str, Utilities.Charset.UTF_8);
  var hex = '';
  for (var i = 0; i < raw.length; i++) {
    var b = raw[i] < 0 ? raw[i] + 256 : raw[i];
    hex += (b < 16 ? '0' : '') + b.toString(16);
  }
  return hex;
}

/** Stretched PIN hash. Never store a raw PIN. */
function hashPin_(pin, salt) {
  var h = salt + '|' + pin + '|' + APP.NAME;
  for (var i = 0; i < APP.PIN_ITERATIONS; i++) h = sha256_(h + i);
  return h;
}

function constantTimeEquals_(a, b) {
  a = String(a || ''); b = String(b || '');
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= (a.charCodeAt(i) ^ b.charCodeAt(i));
  return diff === 0;
}

/* ───────────────────────────── Dates ──────────────────────────────────── */

function now_() { return new Date(); }

function iso_(d) {
  if (!d) return '';
  if (typeof d === 'string') { var p = new Date(d); return isNaN(p.getTime()) ? '' : p.toISOString(); }
  return (d instanceof Date && !isNaN(d.getTime())) ? d.toISOString() : '';
}

function parseDate_(v) {
  if (!v) return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  var d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
}

function addDays_(d, n) { var x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }

function daysBetween_(a, b) {
  if (!a || !b) return 0;
  return (b.getTime() - a.getTime()) / 86400000;
}

/** Whole-day difference, calendar based. */
function dayDiff_(a, b) {
  if (!a || !b) return 0;
  var A = new Date(a.getFullYear(), a.getMonth(), a.getDate());
  var B = new Date(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((B - A) / 86400000);
}

function ymd_(d) {
  return Utilities.formatDate(d, APP.TZ, 'yyyy-MM-dd');
}

function hourIn_(d, tz) {
  return parseInt(Utilities.formatDate(d, tz || APP.TZ, 'H'), 10);
}

/**
 * Working-day aware elapsed days.
 * Excludes weekly offs and anything in the Holidays tab.
 */
function elapsedDays_(from, to, settings) {
  if (!from) return 0;
  to = to || now_();
  if (to <= from) return 0;

  var workingOnly = truthy_(settings && settings['sla.working_days_only']);
  if (!workingOnly) return daysBetween_(from, to);

  var offDays = String((settings && settings['sla.weekend_days']) || '0')
                  .split(',').map(function (s) { return parseInt(s.trim(), 10); })
                  .filter(function (n) { return !isNaN(n); });
  var holidays = holidaySet_();

  var whole = dayDiff_(from, to);
  if (whole <= 0) return daysBetween_(from, to);

  var skipped = 0;
  var cur = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  for (var i = 0; i < whole; i++) {
    cur.setDate(cur.getDate() + 1);
    if (offDays.indexOf(cur.getDay()) >= 0 || holidays[ymd_(cur)]) skipped++;
  }
  var raw = daysBetween_(from, to);
  return Math.max(0, raw - skipped);
}

/** Add N working days to a date — used to compute a stage due date. */
function addWorkingDays_(from, n, settings) {
  var workingOnly = truthy_(settings && settings['sla.working_days_only']);
  if (!workingOnly) return addDays_(from, n);

  var offDays = String((settings && settings['sla.weekend_days']) || '0')
                  .split(',').map(function (s) { return parseInt(s.trim(), 10); })
                  .filter(function (x) { return !isNaN(x); });
  var holidays = holidaySet_();

  var d = new Date(from.getTime());
  var added = 0, guard = 0;
  while (added < n && guard < 3650) {
    d.setDate(d.getDate() + 1);
    guard++;
    if (offDays.indexOf(d.getDay()) >= 0 || holidays[ymd_(d)]) continue;
    added++;
  }
  return d;
}

var _holidayCache = null;
function holidaySet_() {
  if (_holidayCache) return _holidayCache;
  _holidayCache = {};
  try {
    var rows = readTable_('Holidays');
    for (var i = 0; i < rows.length; i++) {
      var d = parseDate_(rows[i].date);
      if (d) _holidayCache[ymd_(d)] = true;
    }
  } catch (e) { /* tab may not exist yet */ }
  return _holidayCache;
}

/* ───────────────────────────── Coercion ───────────────────────────────── */

function truthy_(v) {
  if (v === true) return true;
  if (v === false || v === null || v === undefined) return false;
  var s = String(v).trim().toLowerCase();
  return s === 'true' || s === '1' || s === 'yes' || s === 'y' || s === 'on';
}

function num_(v, dflt) {
  var n = parseFloat(v);
  return isNaN(n) ? (dflt === undefined ? 0 : dflt) : n;
}

function int_(v, dflt) {
  var n = parseInt(v, 10);
  return isNaN(n) ? (dflt === undefined ? 0 : dflt) : n;
}

function str_(v) { return v === null || v === undefined ? '' : String(v); }

function clamp_(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

/* ───────────────────────────── Text ───────────────────────────────────── */

function slug_(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function titleCase_(s) {
  return String(s || '').replace(/_/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); });
}

function pluralDays_(n) {
  n = Math.round(n);
  return n + (n === 1 ? ' day' : ' days');
}

/* ───────────────────────────── Responses ──────────────────────────────── */

function ok_(data) { return { ok: true, data: data === undefined ? null : data }; }

function fail_(code, message, extra) {
  var o = { ok: false, error: { code: code, message: message } };
  if (extra) o.error.detail = extra;
  return o;
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/* ───────────────────────────── Logging ────────────────────────────────── */

function logErr_(where, e) {
  try {
    console.error('[' + where + '] ' + (e && e.stack ? e.stack : e));
  } catch (_) {}
}
