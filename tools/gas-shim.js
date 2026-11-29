'use strict';
/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  Apps Script runtime shim
 * ═══════════════════════════════════════════════════════════════════════════
 *  Lets the real apps-script/*.gs source run inside Node against an
 *  in-memory spreadsheet. Used by tools/selfcheck.js and tools/mockserver.js
 *  so the business logic is tested as written, not as re-implemented.
 *
 *  This is a development aid. It is never deployed.
 * ═══════════════════════════════════════════════════════════════════════════
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

/* ───────────────────────── In-memory spreadsheet ───────────────────────── */

function makeSheet(name) {
  return {
    name,
    rows: [],                 // array of arrays
    _frozen: 0,
    getName() { return this.name; },
    getLastRow() {
      for (let r = this.rows.length - 1; r >= 0; r--) {
        if ((this.rows[r] || []).some(c => c !== '' && c !== null && c !== undefined)) return r + 1;
      }
      return 0;
    },
    getLastColumn() {
      let max = 0;
      this.rows.forEach(r => {
        for (let c = (r || []).length - 1; c >= 0; c--) {
          if (r[c] !== '' && r[c] !== null && r[c] !== undefined) { max = Math.max(max, c + 1); break; }
        }
      });
      return max;
    },
    getMaxColumns() { return Math.max(this.getLastColumn(), 60); },
    getMaxRows() { return Math.max(this.rows.length, 1000); },
    _ensure(row, col) {
      while (this.rows.length < row) this.rows.push([]);
      const r = this.rows[row - 1];
      while (r.length < col) r.push('');
    },
    getRange(row, col, numRows = 1, numCols = 1) {
      const sheet = this;
      return {
        getValues() {
          const out = [];
          for (let r = 0; r < numRows; r++) {
            const line = [];
            const src = sheet.rows[row - 1 + r] || [];
            for (let c = 0; c < numCols; c++) {
              const v = src[col - 1 + c];
              line.push(v === undefined || v === null ? '' : v);
            }
            out.push(line);
          }
          return out;
        },
        getValue() { return this.getValues()[0][0]; },
        setValues(values) {
          values.forEach((line, r) => {
            sheet._ensure(row + r, col + line.length - 1);
            line.forEach((v, c) => { sheet.rows[row - 1 + r][col - 1 + c] = v; });
          });
          return this;
        },
        setValue(v) { return this.setValues([[v]]); },
        clearContent() {
          for (let r = 0; r < numRows; r++) {
            for (let c = 0; c < numCols; c++) {
              if (sheet.rows[row - 1 + r]) sheet.rows[row - 1 + r][col - 1 + c] = '';
            }
          }
          return this;
        },
        // Formatting is a no-op here.
        setFontWeight() { return this; },
        setBackground() { return this; },
        setFontColor() { return this; },
        setVerticalAlignment() { return this; },
        setWrap() { return this; },
        setNumberFormat() { return this; },
        setHorizontalAlignment() { return this; }
      };
    },
    appendRow(values) {
      const last = this.getLastRow();
      this._ensure(last + 1, values.length);
      values.forEach((v, i) => { this.rows[last][i] = v; });
      return this;
    },
    deleteRow(r) { this.rows.splice(r - 1, 1); return this; },
    deleteRows(r, n) { this.rows.splice(r - 1, n); return this; },
    setFrozenRows(n) { this._frozen = n; return this; },
    setColumnWidth() { return this; },
    setRowHeight() { return this; },
    hideColumns() { return this; },
    clear() { this.rows = []; return this; }
  };
}

function makeSpreadsheet(id = 'TEST_SHEET_ID') {
  const sheets = new Map();
  return {
    getId: () => id,
    getName: () => 'Bhumi Track (test)',
    getSheetByName(n) { return sheets.get(n) || null; },
    getSheets() { return [...sheets.values()]; },
    insertSheet(n) { const s = makeSheet(n); sheets.set(n, s); return s; },
    setActiveSheet(s) { this._active = s; return s; },
    moveActiveSheet() { return this; },
    getActiveSheet() { return this._active; },
    deleteSheet(s) { sheets.delete(s.name); },
    _sheets: sheets
  };
}

/* ───────────────────────── Globals ───────────────────────── */

function buildGlobals({ tz = 'Asia/Kolkata', now = null } = {}) {
  const spreadsheet = makeSpreadsheet();
  const scriptProps = new Map();
  let clockOffsetMs = 0;

  const RealDate = Date;
  class ShimDate extends RealDate {
    constructor(...args) {
      if (args.length === 0) super(RealDate.now() + clockOffsetMs);
      else super(...args);
    }
    static now() { return RealDate.now() + clockOffsetMs; }
  }

  const alerts = [];

  const sandbox = {
    console,
    Date: ShimDate,
    Math, JSON, String, Number, Boolean, Array, Object, RegExp, Error,
    parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent,
    setTimeout, clearTimeout,

    SpreadsheetApp: {
      getActiveSpreadsheet: () => spreadsheet,
      openById: () => spreadsheet,
      getUi() {
        return {
          createMenu: () => ({ addItem() { return this; }, addSeparator() { return this; }, addToUi() {} }),
          alert: (...a) => { alerts.push(a.join(' | ')); },
          prompt: () => ({ getSelectedButton: () => 'CANCEL', getResponseText: () => '' }),
          Button: { OK: 'OK', YES: 'YES', NO: 'NO', CANCEL: 'CANCEL' },
          ButtonSet: { OK: 'OK', OK_CANCEL: 'OK_CANCEL', YES_NO: 'YES_NO' }
        };
      }
    },

    Utilities: {
      getUuid: () => crypto.randomUUID(),
      sleep: () => {},
      Charset: { UTF_8: 'utf8' },
      DigestAlgorithm: { SHA_256: 'sha256' },
      computeDigest(alg, value) {
        const buf = crypto.createHash('sha256').update(String(value), 'utf8').digest();
        // Apps Script returns signed bytes.
        return Array.from(buf).map(b => (b > 127 ? b - 256 : b));
      },
      formatDate(date, timeZone, pattern) {
        const d = new RealDate(date);
        const parts = new Intl.DateTimeFormat('en-GB', {
          timeZone: timeZone || tz,
          year: 'numeric', month: '2-digit', day: '2-digit',
          hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
        }).formatToParts(d).reduce((o, p) => (o[p.type] = p.value, o), {});
        const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
        return String(pattern)
          .replace(/yyyy/g, parts.year)
          .replace(/MMM/g, months[Number(parts.month) - 1])
          .replace(/MM/g, parts.month)
          .replace(/dd/g, parts.day)
          .replace(/\bd\b/g, String(Number(parts.day)))
          .replace(/HH/g, parts.hour)
          .replace(/\bH\b/g, String(Number(parts.hour)))
          .replace(/mm/g, parts.minute)
          .replace(/ss/g, parts.second);
      }
    },

    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: k => (scriptProps.has(k) ? scriptProps.get(k) : null),
        setProperty: (k, v) => { scriptProps.set(k, String(v)); },
        deleteProperty: k => { scriptProps.delete(k); },
        getProperties: () => Object.fromEntries(scriptProps)
      })
    },

    LockService: {
      getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} })
    },

    ScriptApp: {
      getProjectTriggers: () => [],
      newTrigger: () => ({
        timeBased: () => ({
          everyHours: () => ({ create() {} }),
          atHour: () => ({ everyDays: () => ({ inTimezone: () => ({ create() {} }), create() {} }) })
        })
      }),
      deleteTrigger: () => {}
    },

    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (t) => ({
        _t: t,
        setMimeType() { return this; },
        getContent() { return this._t; }
      })
    },

    MailApp: { sendEmail: () => {} },
    UrlFetchApp: { fetch: () => ({ getResponseCode: () => 200, getContentText: () => '{}' }) }
  };

  sandbox.globalThis = sandbox;

  return {
    sandbox,
    spreadsheet,
    scriptProps,
    alerts,
    /** Move the shim's clock forward, to test ageing and escalation. */
    advanceDays(n) { clockOffsetMs += n * 86400000; },
    advanceHours(n) { clockOffsetMs += n * 3600000; },
    setOffsetMs(ms) { clockOffsetMs = ms; },
    get offsetMs() { return clockOffsetMs; }
  };
}

/* ───────────────────────── Loader ───────────────────────── */

function loadBackend(opts = {}) {
  const env = buildGlobals(opts);
  const context = vm.createContext(env.sandbox);

  const dir = path.join(__dirname, '..', 'apps-script');
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.gs')).sort();

  for (const f of files) {
    const code = fs.readFileSync(path.join(dir, f), 'utf8');
    try {
      vm.runInContext(code, context, { filename: f });
    } catch (e) {
      throw new Error(`Failed to load ${f}: ${e.message}`);
    }
  }

  /** Call the API router exactly as doPost would. */
  function api(action, payload = {}, token = '') {
    const key = env.scriptProps.get('API_SHARED_SECRET') || '';
    return vm.runInContext('handle_', context)({ action, payload, token, key });
  }

  function run(fnName, ...args) {
    const fn = vm.runInContext(fnName, context);
    if (typeof fn !== 'function') throw new Error('No such function: ' + fnName);
    return fn(...args);
  }

  return { ...env, context, api, run, files };
}

module.exports = { loadBackend, buildGlobals, makeSpreadsheet, makeSheet };
