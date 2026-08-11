/* eslint-disable */
/**
 * Caropet/RAPID CIRCUITRY service worker.
 * Handles Web Push for approvals (PO > Rs 50k, vendor invoice > Rs 2L, payment > Rs 1L).
 */

const CACHE_NAME = 'rc-accounting-v1';
const APP_SHELL = ['/', '/dashboard', '/manifest.json'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
      ),
  );
  self.clients.claim();
});

self.addEventListener('push', (event) => {
  let payload = { title: 'RAPID CIRCUITRY', body: 'You have a new notification' };
  try {
    if (event.data) payload = { ...payload, ...event.data.json() };
  } catch (_err) {
    payload.body = event.data ? event.data.text() : payload.body;
  }
  const {
    title,
    body,
    url = '/approvals',
    tag = 'rc-default',
    actions = [],
    requireInteraction = false,
  } = payload;

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag,
      icon: '/icons/icon-192x192.png',
      badge: '/icons/icon-72x72.png',
      data: { url },
      actions,
      requireInteraction,
      lang: 'en-IN',
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || '/approvals';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({ type: 'NAVIGATE', url: targetUrl });
          return;
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    }),
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        client.postMessage({ type: 'PUSH_SUBSCRIPTION_CHANGED' });
      }
    }),
  );
});
