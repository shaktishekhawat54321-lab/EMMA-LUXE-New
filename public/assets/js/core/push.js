/* ══════════════════════════════════════════════════════════════════════════
   Phone push notifications
   ══════════════════════════════════════════════════════════════════════════
   Web Push works on Android/Chrome, desktop Chrome/Edge/Firefox, and on
   iPhone from iOS 16.4 — but on iPhone ONLY once the app has been added to
   the Home Screen. We detect that case and say so plainly rather than
   failing silently.
   ══════════════════════════════════════════════════════════════════════════ */

import { api } from './api.js';
import { store } from './store.js';

let registration = null;
let vapidKey = '';

/* ─────────────────────── Capability detection ─────────────────────── */

export function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches
      || window.navigator.standalone === true;
}

export function isIOS() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent)
      || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function support() {
  if (!('serviceWorker' in navigator)) {
    return { ok: false, reason: 'no-sw', message: 'This browser cannot run background notifications.' };
  }
  if (!('PushManager' in window) || !('Notification' in window)) {
    if (isIOS() && !isStandalone()) {
      return {
        ok: false, reason: 'ios-not-installed',
        message: 'On iPhone, notifications work only after you add Bhumi Track to your Home Screen. Tap Share, then “Add to Home Screen”, and open it from there.'
      };
    }
    return { ok: false, reason: 'no-push', message: 'This browser does not support push notifications.' };
  }
  if (isIOS() && !isStandalone()) {
    return {
      ok: false, reason: 'ios-not-installed',
      message: 'On iPhone, add Bhumi Track to your Home Screen first (Share → Add to Home Screen), then turn notifications on from inside that app.'
    };
  }
  if (!window.isSecureContext) {
    return { ok: false, reason: 'insecure', message: 'Notifications need a secure (https) connection.' };
  }
  return { ok: true };
}

/* ─────────────────────── Service worker ─────────────────────── */

export async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return null;
  try {
    registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    await navigator.serviceWorker.ready;
    return registration;
  } catch (e) {
    console.warn('Service worker registration failed:', e);
    return null;
  }
}

async function getRegistration() {
  if (registration) return registration;
  if (!('serviceWorker' in navigator)) return null;
  registration = await navigator.serviceWorker.getRegistration('/')
              || await registerServiceWorker();
  return registration;
}

/* ─────────────────────── Keys & subscription ─────────────────────── */

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const out = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) out[i] = rawData.charCodeAt(i);
  return out;
}

function bufToB64url(buf) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function ensureVapidKey() {
  if (vapidKey) return vapidKey;
  const cfg = await api.config();
  vapidKey = cfg.vapidPublicKey || '';
  if (!vapidKey) {
    throw new Error('Push is not configured on this site yet — the VAPID keys are missing in Netlify.');
  }
  return vapidKey;
}

function deviceName() {
  const ua = navigator.userAgent;
  let os = 'Device';
  if (/Android/i.test(ua)) os = 'Android';
  else if (isIOS()) os = 'iPhone';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac/i.test(ua)) os = 'Mac';
  else if (/Linux/i.test(ua)) os = 'Linux';
  let br = 'Browser';
  if (/Edg\//.test(ua)) br = 'Edge';
  else if (/Chrome\//.test(ua) && !/Edg\//.test(ua)) br = 'Chrome';
  else if (/Firefox\//.test(ua)) br = 'Firefox';
  else if (/Safari\//.test(ua)) br = 'Safari';
  return `${os} · ${br}${isStandalone() ? ' (installed)' : ''}`;
}

/* ─────────────────────── Public operations ─────────────────────── */

export async function status() {
  const cap = support();
  if (!cap.ok) return { state: 'unsupported', ...cap };

  const permission = Notification.permission;
  if (permission === 'denied') {
    return {
      state: 'denied',
      message: 'Notifications are blocked for this site. Turn them back on in your browser or phone settings, then try again.'
    };
  }

  const reg = await getRegistration();
  const sub = reg ? await reg.pushManager.getSubscription() : null;

  if (sub && permission === 'granted') return { state: 'subscribed', endpoint: sub.endpoint };
  if (permission === 'granted') return { state: 'granted' };
  return { state: 'default' };
}

/** Ask permission and register this device for alerts. */
export async function enable() {
  const cap = support();
  if (!cap.ok) throw new Error(cap.message);

  const reg = await getRegistration();
  if (!reg) throw new Error('Could not start the background service on this device.');

  let permission = Notification.permission;
  if (permission === 'default') permission = await Notification.requestPermission();

  if (permission !== 'granted') {
    throw new Error(permission === 'denied'
      ? 'Notifications were blocked. Allow them in your browser settings for this site, then try again.'
      : 'Notification permission was not granted.');
  }

  const key = await ensureVapidKey();

  let sub = await reg.pushManager.getSubscription();
  if (sub) {
    // If the site's VAPID key changed, the old subscription is useless.
    const existing = sub.options && sub.options.applicationServerKey
      ? bufToB64url(sub.options.applicationServerKey) : '';
    if (existing && existing !== key) {
      await sub.unsubscribe();
      sub = null;
    }
  }

  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(key)
    });
  }

  const json = sub.toJSON();
  await api.pushSubscribe({
    endpoint: sub.endpoint,
    p256dh: json.keys && json.keys.p256dh,
    auth: json.keys && json.keys.auth,
    device: deviceName(),
    userAgent: navigator.userAgent
  });

  store.set({ pushState: 'subscribed' });
  return { ok: true, endpoint: sub.endpoint, device: deviceName() };
}

export async function disable() {
  const reg = await getRegistration();
  if (!reg) return { ok: true };
  const sub = await reg.pushManager.getSubscription();
  if (sub) {
    try { await api.pushUnsub(sub.endpoint); } catch {}
    await sub.unsubscribe();
  }
  store.set({ pushState: 'granted' });
  return { ok: true };
}

/** Queue a test alert for this user, then let the scheduled job deliver it. */
export async function sendTest() {
  await api.pushTest();
  // Show something immediately so the user knows the button worked, even
  // before the scheduled delivery runs.
  const reg = await getRegistration();
  if (reg && Notification.permission === 'granted') {
    try {
      await reg.showNotification('Bhumi Track — notifications are on', {
        body: 'This device will now receive alerts when a file stalls at an office.',
        icon: '/assets/icons/icon-192.png',
        badge: '/assets/icons/badge.png',
        tag: 'bt-test',
        data: { url: '#/alerts' }
      });
    } catch {}
  }
  return true;
}

export async function refreshStatus() {
  const s = await status();
  store.set({ pushState: s.state });
  return s;
}

/** Handle taps on a notification that arrive while the app is open. */
export function listenForMessages(handler) {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data && e.data.type === 'notification-click') handler(e.data);
    if (e.data && e.data.type === 'push-received') handler(e.data);
  });
}
