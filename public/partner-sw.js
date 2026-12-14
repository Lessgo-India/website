const CACHE_NAME = 'lessgo-partner-shell-v2';
const PRECACHE = [
  '/partner/offline.html',
  '/partner/offline.css',
  '/partner/manifest.webmanifest',
  '/partner/icon-192.png',
  '/partner/icon-512.png',
  '/partner/icon-maskable-512.png',
  '/partner/apple-touch-icon.png',
  '/partner/notification-badge.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('lessgo-partner-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (
    url.pathname.startsWith('/api/') ||
    request.headers.has('RSC') ||
    request.headers.has('Next-Router-Prefetch') ||
    url.searchParams.has('_rsc')
  ) {
    return;
  }

  if (
    request.mode === 'navigate' &&
    (url.pathname === '/partner' || url.pathname.startsWith('/partner/'))
  ) {
    event.respondWith(
      fetch(request).catch(() => caches.match('/partner/offline.html')),
    );
    return;
  }

  if (isStaticAsset(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      }),
    );
  }
});

// Booking and question alerts (Web Push from the offers service). The payload
// is { title, body, url, tag, kind }; a later alert with the same tag (the
// same booking or question) replaces the earlier one and alerts again.
self.addEventListener('push', (event) => {
  const payload = readPushPayload(event);
  event.waitUntil(
    self.registration
      .showNotification(payload.title, {
        body: payload.body,
        icon: '/partner/icon-192.png',
        badge: '/partner/notification-badge.png',
        ...(payload.tag ? { tag: payload.tag, renotify: true } : {}),
        data: { url: payload.url, kind: payload.kind },
      })
      .then(() => tellPortalWindows(payload.kind)),
  );
});

// Opens the alert's page: in a portal window that's already open (focused and
// navigated there), else in a new one.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = portalUrl(event.notification.data?.url);
  event.waitUntil(openPortal(url));
});

function isStaticAsset(pathname) {
  return (
    pathname.startsWith('/_next/static/') ||
    pathname.startsWith('/partner/icon-') ||
    pathname === '/partner/apple-touch-icon.png' ||
    pathname === '/partner/notification-badge.png' ||
    pathname === '/partner/offline.css'
  );
}

function isPortalPath(pathname) {
  return pathname === '/partner' || pathname.startsWith('/partner/');
}

/** A same-origin portal URL for `value`, else the sign-in page (it forwards signed-in partners home). */
function portalUrl(value) {
  try {
    const url = new URL(typeof value === 'string' ? value : '', self.location.origin);
    if (url.origin === self.location.origin && isPortalPath(url.pathname)) return url.href;
  } catch {
    // Not a URL: fall through.
  }
  return new URL('/partner/login', self.location.origin).href;
}

function readPushPayload(event) {
  let value = null;
  try {
    value = event.data ? event.data.json() : null;
  } catch {
    value = null;
  }
  const text = (field, max) => (value && typeof value[field] === 'string' ? value[field].slice(0, max) : '');
  return {
    title: text('title', 120) || 'Lessgo Partners',
    body: text('body', 300),
    url: portalUrl(value?.url),
    tag: text('tag', 200),
    kind: text('kind', 60),
  };
}

/** Open portal tabs refresh their bell right away instead of on the next poll. */
async function tellPortalWindows(kind) {
  const windows = await self.clients.matchAll({ type: 'window' });
  for (const client of windows) client.postMessage({ type: 'partner:notification', kind });
}

async function openPortal(url) {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const open = windows.find((client) => {
    try {
      return new URL(client.url).origin === self.location.origin && isPortalPath(new URL(client.url).pathname);
    } catch {
      return false;
    }
  });
  if (open) {
    try {
      const focused = await open.focus();
      await (focused || open).navigate(url);
      return;
    } catch {
      // Not controlled by this worker (navigate refuses): open a new window.
    }
  }
  await self.clients.openWindow(url);
}
