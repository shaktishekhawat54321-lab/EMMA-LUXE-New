/* ══════════════════════════════════════════════════════════════════════════
   Sign in — Staff ID + PIN
   ══════════════════════════════════════════════════════════════════════════ */

import { html, render, icon, toast, $, $$ } from '../core/ui.js';
import { api } from '../core/api.js';

const LAST_ID = 'bt.lastStaffId';
const MIN_PIN = 4, MAX_PIN = 8;

let keyHandler = null;

function detachKeys() {
  if (keyHandler) {
    document.removeEventListener('keydown', keyHandler);
    keyHandler = null;
  }
}

export function renderLogin({ onSuccess }) {
  const remembered = (() => { try { return localStorage.getItem(LAST_ID) || ''; } catch { return ''; } })();

  let step = remembered ? 'pin' : 'id';
  let staffId = remembered;
  let pin = '';
  let busy = false;
  let error = '';

  const root = document.getElementById('app');

  const dots = () => html`${Array.from({ length: Math.max(MIN_PIN, pin.length) }, (_, i) =>
    html`<i class="pin-dot${i < pin.length ? ' filled' : ''}"></i>`)}`;

  const idStep = () => html`
    <form id="id-form" autocomplete="on">
      <div class="field">
        <label for="staffId">Staff ID</label>
        <input type="text" id="staffId" name="username" autocomplete="username"
               placeholder="e.g. RAJU01" value="${staffId}"
               autocapitalize="characters" spellcheck="false" autofocus
               inputmode="text" maxlength="20">
        <span class="help">The ID your Admin gave you.</span>
      </div>
      <button type="submit" class="btn btn-primary btn-lg btn-block mt-5">
        Continue ${icon('arrowRight', 18)}
      </button>
    </form>`;

  const pinStep = () => html`
    <div class="center-text">
      <button class="chip pointer" data-act="change-id" type="button">
        ${icon('user', 13)} ${staffId} ${icon('edit', 12)}
      </button>
    </div>

    <div class="pin-display${error ? ' shake' : ''}" id="pin-dots" role="status" aria-label="PIN entry">
      ${dots()}
    </div>

    <div class="keypad" role="group" aria-label="Number pad">
      ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => html`<button class="key" data-k="${n}" type="button">${n}</button>`)}
      <button class="key fn" data-k="back" type="button" aria-label="Delete">${icon('chevronLeft', 20)}</button>
      <button class="key" data-k="0" type="button">0</button>
      <button class="key fn" data-k="go" type="button" aria-label="Sign in"
              ${pin.length < MIN_PIN || busy ? 'disabled' : ''}>
        ${busy ? html`<span class="spinner"></span>` : icon('check', 22)}
      </button>
    </div>

    <button class="btn btn-primary btn-lg btn-block mt-5" data-k="go" type="button"
            ${pin.length < MIN_PIN || busy ? 'disabled' : ''}>
      ${busy ? html`<span class="spinner"></span> Signing in…` : 'Sign in'}
    </button>`;

  function paint() {
    render(root, html`
      <div class="auth-wrap">
        <div class="auth-card">
          <div class="auth-brand">
            <div class="brand-mark">${icon('layers', 26)}</div>
            <h1>Bhumi Track</h1>
            <p class="muted small mt-2">Land &amp; Revenue file tracking</p>
          </div>

          ${error ? html`<div class="auth-error mb-4">${icon('alert-circle', 17)}<span>${error}</span></div>` : ''}

          ${step === 'id' ? idStep() : pinStep()}

          <p class="tiny dim center-text mt-5">Forgot your PIN? Ask your Admin to reset it.</p>
        </div>
      </div>`);
    wire();
  }

  function wire() {
    const form = $('#id-form', root);
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const v = $('#staffId', root).value.trim().toUpperCase();
        if (!v) { error = 'Enter your Staff ID.'; return paint(); }
        staffId = v; error = ''; step = 'pin'; pin = '';
        paint();
      });
    }

    $$('[data-k]', root).forEach(btn => {
      btn.addEventListener('click', () => handleKey(btn.dataset.k));
    });

    const changeId = $('[data-act="change-id"]', root);
    if (changeId) {
      changeId.addEventListener('click', () => { step = 'id'; pin = ''; error = ''; paint(); });
    }
  }

  function handleKey(k) {
    if (busy) return;
    if (k === 'back') { pin = pin.slice(0, -1); error = ''; return repaintPin(); }
    if (k === 'go') return submit();
    if (/^[0-9]$/.test(k) && pin.length < MAX_PIN) {
      pin += k;
      error = '';
      repaintPin();
      if (navigator.vibrate) { try { navigator.vibrate(8); } catch { /* ignore */ } }
    }
  }

  /** Repaint only the dots and buttons so the keypad does not flicker. */
  function repaintPin() {
    const el = $('#pin-dots', root);
    if (el) { el.classList.remove('shake'); render(el, dots()); }
    $$('[data-k="go"]', root).forEach(b => { b.disabled = pin.length < MIN_PIN || busy; });
  }

  async function submit() {
    if (pin.length < MIN_PIN || busy) return;
    busy = true; error = ''; paint();

    try {
      const result = await api.login({
        staffId,
        pin,
        device: deviceLabel(),
        userAgent: navigator.userAgent
      });
      try { localStorage.setItem(LAST_ID, staffId); } catch { /* private mode */ }
      busy = false;
      detachKeys();
      onSuccess(result);
    } catch (e) {
      busy = false;
      pin = '';
      error = e.message || 'Could not sign in.';
      paint();
      if (navigator.vibrate) { try { navigator.vibrate([40, 60, 40]); } catch { /* ignore */ } }
    }
  }

  // Physical keyboard support on desktop.
  detachKeys();
  keyHandler = (e) => {
    if (step !== 'pin') return;
    if (/^[0-9]$/.test(e.key)) { e.preventDefault(); handleKey(e.key); }
    else if (e.key === 'Backspace') { e.preventDefault(); handleKey('back'); }
    else if (e.key === 'Enter') { e.preventDefault(); handleKey('go'); }
  };
  document.addEventListener('keydown', keyHandler);

  paint();
}

function deviceLabel() {
  const ua = navigator.userAgent;
  let os = 'Device';
  if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad/i.test(ua)) os = 'iPhone';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac/i.test(ua)) os = 'Mac';
  const installed = window.matchMedia('(display-mode: standalone)').matches ? ' (installed)' : '';
  return os + installed;
}

/* ───────────────────────── Change PIN ───────────────────────── */

export function renderChangePin({ firstTime = false, onDone }) {
  const root = document.getElementById('app');
  let busy = false, error = '';

  function paint() {
    render(root, html`
      <div class="auth-wrap">
        <div class="auth-card">
          <div class="auth-brand">
            <div class="brand-mark">${icon('lock', 24)}</div>
            <h1>${firstTime ? 'Choose your PIN' : 'Change your PIN'}</h1>
            <p class="muted small mt-2">
              ${firstTime
                ? 'Pick a PIN only you know. You will use it every time you sign in.'
                : 'Enter your current PIN, then your new one.'}
            </p>
          </div>

          ${error ? html`<div class="auth-error mb-4">${icon('alert-circle', 17)}<span>${error}</span></div>` : ''}

          <form id="pin-form" class="col gap-4">
            ${firstTime ? '' : html`
              <div class="field">
                <label for="cur">Current PIN</label>
                <input type="password" id="cur" inputmode="numeric" pattern="[0-9]*"
                       maxlength="8" autocomplete="current-password" required>
              </div>`}
            <div class="field">
              <label for="np">New PIN</label>
              <input type="password" id="np" inputmode="numeric" pattern="[0-9]*"
                     maxlength="8" autocomplete="new-password" required autofocus>
              <span class="help">4 to 8 digits. Not all the same digit, not a run like 1234.</span>
            </div>
            <div class="field">
              <label for="np2">Repeat new PIN</label>
              <input type="password" id="np2" inputmode="numeric" pattern="[0-9]*"
                     maxlength="8" autocomplete="new-password" required>
            </div>
            <button type="submit" class="btn btn-primary btn-lg btn-block" ${busy ? 'disabled' : ''}>
              ${busy ? html`<span class="spinner"></span> Saving…` : 'Save PIN'}
            </button>
          </form>
        </div>
      </div>`);

    $('#pin-form', root).addEventListener('submit', async (e) => {
      e.preventDefault();
      if (busy) return;
      const cur = firstTime ? '' : $('#cur', root).value.trim();
      const a = $('#np', root).value.trim();
      const b = $('#np2', root).value.trim();

      if (a !== b) { error = 'The two new PINs do not match.'; return paint(); }
      if (!/^[0-9]{4,8}$/.test(a)) { error = 'PIN must be 4 to 8 digits.'; return paint(); }

      busy = true; error = ''; paint();
      try {
        await api.changePin({ currentPin: cur, newPin: a });
        toast('PIN updated.', 'ok');
        busy = false;
        onDone();
      } catch (err) {
        busy = false;
        error = err.message;
        paint();
      }
    });
  }

  paint();
}
