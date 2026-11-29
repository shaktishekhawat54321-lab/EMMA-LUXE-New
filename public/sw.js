/* ══════════════════════════════════════════════════════════════════════════
   Bhumi Track — Service Worker
   Offline shell + Web Push delivery
   ══════════════════════════════════════════════════════════════════════════ */

const VERSION = 'bt-49a252ec65';
const SHELL_CACHE = `${VERSION}-shell`;
const ASSET_CACHE = `${VERSION}-assets`;

const SHELL = [
  '/',
  '/index.html',
  '/offline.html',
  '/manifest.webmanifest',
  '/assets/css/app.css',
  '/assets/js/app.js',
  '/assets/js/core/ui.js',
  '/assets/js/core/api.js',
  '/assets/js/core/store.js',
  '/assets/js/core/theme.js',
  '/assets/js/core/router.js',
  '/assets/js/core/push.js',
  '/assets/js/retry.js',
  '/assets/icons/icon-192.png',
  '/assets/icons/badge.png'
];

/* ───────────────────────── Lifecycle ───────────────────────── */

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    // addAll fails the whole install if any one file 404s — add individually.
    await Promise.all(SHELL.map(url =>
      cache.add(new Request(url, { cache: 'reload' })).catch(() => {})
    ));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter(k => !k.startsWith(VERSION)).map(k => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

/* ───────────────────────── Fetch strategy ───────────────────────── */

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;             // /api is POST — never cached

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/.netlify/')) return;
  if (url.pathname === '/api') return;

  // Navigations: network first, fall back to the cached shell.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(request);
        const cache = await caches.open(SHELL_CACHE);
        cache.put('/index.html', fresh.clone());
        return fresh;
      } catch {
        return (await caches.match('/index.html'))
            || (await caches.match('/offline.html'))
            || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
      }
    })());
    return;
  }

  // Versioned static assets: cache first, refresh in the background.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith((async () => {
      const cached = await caches.match(request);
      const network = fetch(request).then(res => {
        if (res && res.ok) caches.open(ASSET_CACHE).then(c => c.put(request, res.clone()));
        return res;
      }).catch(() => null);
      return cached || (await network) || new Response('', { status: 504 });
    })());
    return;
  }

  // Everything else: network, falling back to cache.
  event.respondWith(
    fetch(request).catch(() => caches.match(request).then(r => r || new Response('', { status: 504 })))
  );
});

/* ───────────────────────── Push ───────────────────────── */

const SEVERITY_ICON = {
  critical: '/assets/icons/icon-192.png',
  high: '/assets/icons/icon-192.png',
  warn: '/assets/icons/icon-192.png',
  info: '/assets/icons/icon-192.png',
  success: '/assets/icons/icon-192.png'
};

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; }
  catch { data = { title: 'Bhumi Track', body: event.data ? event.data.text() : '' }; }

  const severity = data.severity || 'warn';
  const urgent = severity === 'critical' || severity === 'high';

  const title = data.title || 'Bhumi Track';
  const options = {
    body: data.body || '',
    icon: SEVERITY_ICON[severity] || '/assets/icons/icon-192.png',
    badge: '/assets/icons/badge.png',
    tag: data.tag || data.alertId || 'bhumi-alert',
    renotify: true,
    requireInteraction: Boolean(data.requireInteraction) || severity === 'critical',
    silent: false,
    timestamp: data.ts || Date.now(),
    data: {
      url: data.url || '#/alerts',
      alertId: data.alertId || '',
      kind: data.kind || '',
      ref: data.ref || ''
    },
    actions: urgent
      ? [{ action: 'open', title: 'Open file' }, { action: 'dismiss', title: 'Dismiss' }]
      : [{ action: 'open', title: 'Open' }]
  };

  if (urgent) options.vibrate = [220, 110, 220];

  event.waitUntil((async () => {
    await self.registration.showNotification(title, options);
    // Let an open tab refresh its badge straight away.
    const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    clientList.forEach(c => c.postMessage({ type: 'push-received', data }));
    if (self.registration.setAppBadge) {
      try { await self.registration.setAppBadge(); } catch {}
    }
  })());
});

self.addEventListener('notificationclick', (event) => {
  const { notification, action } = event;
  notification.close();
  if (action === 'dismiss') return;

  const target = (notification.data && notification.data.url) || '#/alerts';

  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of all) {
      if (client.url.includes(self.location.origin)) {
        await client.focus();
        client.postMessage({ type: 'notification-click', url: target, data: notification.data });
        return;
      }
    }
    await self.clients.openWindow('/' + (target.startsWith('#') ? target : '#' + target));
  })());
});

self.addEventListener('pushsubscriptionchange', (event) => {
  // The browser rotated the subscription — tell any open tab to re-register.
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    all.forEach(c => c.postMessage({ type: 'resubscribe' }));
  })());
});
