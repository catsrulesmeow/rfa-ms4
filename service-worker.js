self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (clients.some((client) => client.visibilityState === 'visible')) return;

    let payload = {};
    try { payload = event.data ? event.data.json() : {}; }
    catch { payload = { body: event.data ? event.data.text() : '' }; }
    await self.registration.showNotification(payload.title || 'Aurora Messenger', {
      body: payload.body || 'Tienes un mensaje nuevo.',
      icon: new URL('icon-512.png', self.registration.scope).href,
      badge: new URL('apple-touch-icon.png', self.registration.scope).href,
      tag: payload.tag || 'aurora-message',
      renotify: true,
      data: { url: payload.url || self.registration.scope }
    });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = new URL(event.notification.data?.url || self.registration.scope, self.registration.scope).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if ('focus' in client) {
        if ('navigate' in client && client.url !== targetUrl) await client.navigate(targetUrl);
        return client.focus();
      }
    }
    return self.clients.openWindow(targetUrl);
  })());
});
