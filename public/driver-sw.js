// Service worker of the driver and pump phone app (R4). It keeps the app shell readable offline. It caches only the driver page and the
// framework's own static files: NEVER the day (F02: the day names clients; the app keeps its own copy, tied to the account and limited
// in age, and erases it on sign-out, refusal or account switch). Taps are never cached here: the app queues them itself.
const CACHE = 'bb-field-v3';
const SHELL = /^\/(fr|ar|ary)\/driver\/?$/;
const STATIC = /^\/_next\/static\//;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith('bb-field-') && k !== CACHE).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(request) {
  let response;
  try {
    response = await fetch(request);
  } catch (error) {
    const cached = await caches
      .open(CACHE)
      .then((cache) => cache.match(request))
      .catch(() => undefined);
    if (cached) return cached;
    throw error;
  }
  if (response.ok) {
    await caches
      .open(CACHE)
      .then((cache) => cache.put(request, response.clone()))
      .catch(() => undefined);
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate' && SHELL.test(url.pathname)) {
    event.respondWith(networkFirst(req));
    return;
  }
  if (!STATIC.test(url.pathname)) return;

  // Early loads can start before the document is available through clients.get().
  if (req.referrer && SHELL.test(new URL(req.referrer).pathname)) {
    event.respondWith(networkFirst(req));
    return;
  }
  if (!event.clientId) return;

  // The root registration is also used for driver push subscriptions. Only a driver page may use its offline assets.
  event.respondWith(
    self.clients
      .get(event.clientId)
      .then((client) =>
        client && SHELL.test(new URL(client.url).pathname) ? networkFirst(req) : fetch(req),
      ),
  );
});

// R5: a push is a bare wake-up (no content); tapping it opens the driver app.
self.addEventListener('push', (event) => {
  event.waitUntil(
    self.registration.showNotification('KAYAS', {
      body: 'لديك تنبيه جديد',
      tag: 'bb-driver-alert',
      renotify: true,
    }),
  );
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      if (wins[0]) return wins[0].focus();
      return self.clients.openWindow('/ar/driver');
    }),
  );
});
