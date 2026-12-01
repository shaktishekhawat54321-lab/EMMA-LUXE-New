'use strict';
/**
 * Bundles Bhumi Track into a single self-contained HTML file.
 * Usage:  node tools/bundle-html.js
 * Output: dist/BhumiTrack.html
 */

const fs   = require('fs');
const path = require('path');

const ROOT   = path.join(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const OUT    = path.join(ROOT, 'dist');

if (!fs.existsSync(OUT)) fs.mkdirSync(OUT);

/* ── 1. CSS ─────────────────────────────────────────────────────────── */
const css = fs.readFileSync(path.join(PUBLIC, 'assets/css/app.css'), 'utf8');

/* ── 2. JS files in dependency order ───────────────────────────────── */
const JS_ORDER = [
  'assets/js/core/store.js',
  'assets/js/core/router.js',
  'assets/js/core/ui.js',
  'assets/js/core/theme.js',
  'assets/js/core/api.js',
  'assets/js/core/push.js',
  'assets/js/views/_components.js',
  'assets/js/views/login.js',
  'assets/js/views/dashboard.js',
  'assets/js/views/board.js',
  'assets/js/views/files.js',
  'assets/js/views/file.js',
  'assets/js/views/alerts.js',
  'assets/js/views/team.js',
  'assets/js/views/clients.js',
  'assets/js/views/reports.js',
  'assets/js/views/settings.js',
  'assets/js/views/attention.js',
  'assets/js/app.js',
];

function stripModuleSyntax(src) {
  return src
    // Remove multi-line imports: import { ... } from '...'; (spans multiple lines)
    .replace(/^import\s*\{[^}]*\}\s*from\s*['"][^'"]+['"]\s*;?\s*$/gm, '')
    .replace(/^import\s*\{[\s\S]*?\}\s*from\s*['"][^'"]+['"]\s*;?\s*$/gm, '')
    // Remove single-line imports: import something from '...' or import '...'
    .replace(/^import\s+.*?from\s+['"][^'"]+['"]\s*;?\s*$/gm, '')
    .replace(/^import\s+['"][^'"]+['"]\s*;?\s*$/gm, '')
    // Remove import * as x from '...'
    .replace(/^import\s*\*\s*as\s+\w+\s+from\s*['"][^'"]+['"]\s*;?\s*$/gm, '')
    // Strip export from declarations
    .replace(/^export\s+(default\s+)?(async\s+)?(function|class|const|let|var)\s+/gm,
             (_, _d, async, kw) => (async || '') + kw + ' ')
    // Remove standalone "export { ... }" lines
    .replace(/^export\s*\{[^}]*\}\s*;?\s*$/gm, '')
    // Remove "export default X;" lines
    .replace(/^export\s+default\s+/gm, 'var __default = ')
    .trim();
}

/* Patch api.js: call GAS directly instead of /api */
function patchApi(src) {
  return src
    .replace("fetch('/api',", "fetch(window.__gasUrl || '',")
    // Use text/plain to avoid CORS preflight (GAS reads body regardless of content-type)
    .replace("'Content-Type': 'application/json'", "'Content-Type': 'text/plain'")
    // Remove push APIs not available without Netlify
    .replace(/\s*pushSubscribe:[^\n]+\n/g, '\n')
    .replace(/\s*pushUnsub:[^\n]+\n/g, '\n')
    .replace(/\s*pushTest:[^\n]+\n/g, '\n');
}

/* Stub push.js — must match every export of core/push.js exactly, because
   app.js, views/alerts.js and views/settings.js call all of them. */
const PUSH_STUB = `
/* ── push — unavailable in the standalone build ──────────────────────────
   Phone push needs a server to hold the subscription and send the message.
   The standalone file talks only to Apps Script, so alerts appear on the
   Alerts screen and the Today screen instead. Every export below keeps the
   same shape as the real module so no caller has to know. */

const PUSH_UNAVAILABLE_MSG =
  'Phone notifications need the hosted version. Alerts still appear on the ' +
  'Alerts screen every time you open the app.';

function isStandalone() {
  try {
    return window.matchMedia('(display-mode: standalone)').matches ||
           window.navigator.standalone === true;
  } catch { return false; }
}

function isIOS() {
  try {
    return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
           (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  } catch { return false; }
}

function support() {
  return { ok: false, reason: 'standalone_build', message: PUSH_UNAVAILABLE_MSG };
}

async function registerServiceWorker() { return null; }

async function status() {
  return { state: 'unsupported', ok: false,
           reason: 'standalone_build', message: PUSH_UNAVAILABLE_MSG };
}

async function enable() { throw new Error(PUSH_UNAVAILABLE_MSG); }

async function disable() { return { ok: true }; }

async function sendTest() { throw new Error(PUSH_UNAVAILABLE_MSG); }

async function refreshStatus() {
  const s = await status();
  try { store.set({ pushState: s }); } catch {}
  return s;
}

function listenForMessages() {}

var push = {
  isStandalone, isIOS, support, registerServiceWorker,
  status, enable, disable, sendTest, refreshStatus, listenForMessages
};
`;

/* Rename module-private variables that conflict when files share one scope */
function deconflict(src, rel) {
  const base = path.basename(rel, '.js').replace(/[^a-z0-9]/gi, '_');
  // Only rename 'current' — the one known collision (router, theme, file all use it privately)
  return src.replace(/\bcurrent\b/g, `_cur_${base}`);
}

/* Modules that are imported as `import * as NAME` need a namespace object,
   because the bundle flattens every module into one scope and that name
   would otherwise be undefined. push builds its own inside PUSH_STUB. */
const NAMESPACED = { 'core/router.js': 'router', 'core/theme.js': 'theme' };

/** Collect the names a module exports, so the namespace object can list them. */
function exportedNames(src) {
  const names = new Set();
  const re = /^export\s+(?:default\s+)?(?:async\s+)?(?:function|class|const|let|var)\s+(\w+)/gm;
  let m;
  while ((m = re.exec(src))) names.add(m[1]);
  // export { a, b as c }
  const reList = /^export\s*\{([^}]*)\}/gm;
  while ((m = reList.exec(src))) {
    m[1].split(',').forEach(part => {
      const name = part.trim().split(/\s+as\s+/).pop().trim();
      if (name) names.add(name);
    });
  }
  return [...names];
}

const jsParts = JS_ORDER.map(rel => {
  let src = fs.readFileSync(path.join(PUBLIC, rel), 'utf8');
  if (rel.endsWith('core/push.js')) return PUSH_STUB;

  const nsKey = Object.keys(NAMESPACED).find(k => rel.endsWith(k));
  const names = nsKey ? exportedNames(src) : null;

  if (rel.endsWith('core/api.js')) src = patchApi(src);
  src = stripModuleSyntax(src);
  src = deconflict(src, rel);

  if (nsKey) {
    if (!names.length) throw new Error('No exports found for namespace module ' + rel);
    src += `\n\n/* namespace object for \`import * as ${NAMESPACED[nsKey]}\` */\n` +
           `var ${NAMESPACED[nsKey]} = { ${names.join(', ')} };\n`;
  }
  return src;
});

const bundledJs = jsParts.join('\n\n/* ─────────────────────────────────────────── */\n\n');

/* ── 3. Setup screen (first-run URL entry) ──────────────────────────── */
const setupScreen = `
<!-- Setup screen -->
<div id="setup-screen" hidden style="position:fixed;inset:0;background:#0f172a;z-index:9999;
  flex-direction:column;align-items:center;justify-content:center;padding:24px;
  font-family:system-ui,-apple-system,sans-serif;color:#f1f5f9">
  <div style="max-width:480px;width:100%;text-align:center">
    <svg width="56" height="56" viewBox="0 0 56 56" fill="none" style="margin-bottom:20px">
      <rect width="56" height="56" rx="14" fill="#1e3a5f"/>
      <rect x="10" y="10" width="15" height="15" rx="2.5" fill="#3b82f6"/>
      <rect x="31" y="10" width="15" height="15" rx="2.5" fill="#3b82f6" fill-opacity=".45"/>
      <rect x="10" y="31" width="15" height="15" rx="2.5" fill="#3b82f6" fill-opacity=".45"/>
      <rect x="31" y="31" width="15" height="15" rx="2.5" fill="#3b82f6"/>
      <circle cx="43" cy="43" r="9" fill="#22c55e"/>
      <path d="M39.5 43l2.5 2.5 4.5-4.5" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
    <h1 style="margin:0 0 8px;font-size:26px;font-weight:700">Bhumi Track</h1>
    <p style="margin:0 0 32px;color:#94a3b8;font-size:15px;line-height:1.5">
      File tracking for land &amp; real-estate work in Assam
    </p>
    <div style="background:#1e293b;border-radius:14px;padding:24px;text-align:left">
      <label style="display:block;font-size:13px;font-weight:600;color:#94a3b8;
        text-transform:uppercase;letter-spacing:.5px;margin-bottom:8px">
        Apps Script URL
      </label>
      <input id="setup-url" type="url" placeholder="https://script.google.com/macros/s/…/exec"
        style="width:100%;box-sizing:border-box;background:#0f172a;border:1px solid #334155;
          border-radius:8px;padding:12px 14px;font-size:14px;color:#f1f5f9;
          font-family:ui-monospace,monospace;outline:none;margin-bottom:12px"
        oninput="document.getElementById('setup-url').style.borderColor='#334155'"
      />
      <p style="font-size:13px;color:#64748b;margin:0 0 16px;line-height:1.5">
        Paste the <strong style="color:#94a3b8">/exec</strong> URL from your Apps Script deployment.
        See the <strong style="color:#94a3b8">SETUP-GUIDE.html</strong> for step-by-step instructions.
      </p>
      <button onclick="connectGas()"
        style="width:100%;background:#2563eb;color:#fff;border:none;border-radius:8px;
          padding:13px;font-size:15px;font-weight:600;cursor:pointer">
        Connect
      </button>
      <p id="setup-err" style="display:none;color:#f87171;font-size:13px;margin:10px 0 0;text-align:center"></p>
    </div>
    <p style="margin:20px 0 0;font-size:12px;color:#475569">
      Your data stays in your own Google Sheet — this app never stores it elsewhere.
    </p>
  </div>
</div>
`;

const setupScript = `
<script>
(function () {
  var GAS_KEY = 'bt.gasUrl';
  var stored = '';
  try { stored = localStorage.getItem(GAS_KEY) || ''; } catch {}

  var screen = document.getElementById('setup-screen');
  var app = document.getElementById('app');

  if (stored) {
    // Already connected — leave the setup screen hidden and remove it so it
    // can never sit on top of the app and swallow taps.
    window.__gasUrl = stored;
    screen.remove();
  } else {
    screen.hidden = false;
    screen.style.display = 'flex';
    app.style.display = 'none';
  }

  window.connectGas = function () {
    var url = (document.getElementById('setup-url').value || '').trim();
    if (!url || !url.includes('script.google.com')) {
      var el = document.getElementById('setup-err');
      el.textContent = 'Please paste a valid Apps Script URL (script.google.com/…)';
      el.style.display = 'block';
      return;
    }
    var btn = document.querySelector('#setup-screen button');
    btn.textContent = 'Connecting…';
    btn.disabled = true;
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ action: 'health', payload: {} })
    })
    .then(function (r) { return r.json(); })
    .then(function (d) {
      if (!d || !d.ok) throw new Error(d && d.error && d.error.message || 'Bad response');
      try { localStorage.setItem(GAS_KEY, url); } catch {}
      window.__gasUrl = url;
      document.getElementById('setup-screen').remove();
      document.getElementById('app').style.display = '';
    })
    .catch(function (e) {
      var el = document.getElementById('setup-err');
      el.textContent = 'Could not reach that URL. Check it is deployed as "Anyone" and try again. (' + e.message + ')';
      el.style.display = 'block';
      btn.textContent = 'Connect';
      btn.disabled = false;
    });
  };
})();
</script>
`;

/* ── 4. Read index.html and extract the shell ───────────────────────── */
const indexHtml = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');

/* ── 5. Build the bundle ─────────────────────────────────────────────── */
const bundle = `<!DOCTYPE html>
<html lang="en-IN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#1e3a5f">
<meta name="color-scheme" content="light dark">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="description" content="Bhumi Track — file tracking for land and real-estate work in Assam">
<title>Bhumi Track</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Crect width='24' height='24' rx='5' fill='%231e3a5f'/%3E%3Crect x='4' y='4' width='7' height='7' rx='1' fill='%233b82f6'/%3E%3Crect x='13' y='4' width='7' height='7' rx='1' fill='%233b82f6' fill-opacity='.45'/%3E%3Crect x='4' y='13' width='7' height='7' rx='1' fill='%233b82f6' fill-opacity='.45'/%3E%3Crect x='13' y='13' width='7' height='7' rx='1' fill='%233b82f6'/%3E%3Ccircle cx='19' cy='19' r='5' fill='%2322c55e'/%3E%3Cpath d='M17 19l1.5 1.5 3-3' stroke='%23fff' stroke-width='1.1' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E">
<style>
${css}
/* ── standalone-mode overrides ── */
#setup-screen input:focus { border-color: #3b82f6 !important; outline: none; }
</style>
</head>
<body>

${setupScreen}

<div id="app">
  <div id="app-root"></div>
</div>

<noscript><p style="padding:40px;text-align:center;font-family:sans-serif">
  Bhumi Track requires JavaScript. Please open it in Chrome or Safari.
</p></noscript>

${setupScript}

<script>
/* ══════════════════════════════════════════════════════════════════════
   BHUMI TRACK — bundled standalone build
   Open this file in Chrome or Safari, paste your Apps Script URL once,
   then sign in with your Staff ID and PIN.
   Data lives in your Google Sheet — this file holds no data at all.
   ══════════════════════════════════════════════════════════════════════ */
(function () {
'use strict';

${bundledJs}

})();
</script>

</body>
</html>`;

/* ── 6. Write output ──────────────────────────────────────────────────── */
const outPath = path.join(OUT, 'BhumiTrack.html');
fs.writeFileSync(outPath, bundle, 'utf8');

const kb = Math.round(fs.statSync(outPath).size / 1024);
console.log('✓ ' + outPath + '  (' + kb + ' KB)');
console.log('  Open in Chrome, paste your Apps Script /exec URL, sign in.');
