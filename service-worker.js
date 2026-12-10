const CACHE = 'aurora-v1';
const SHELL = ['/', '/index.html', '/manifest.json', '/icon.svg'];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    (async () => {
      // 1. Limpiar cachés antiguas (esto ya lo tenías)
      const keys = await caches.keys();
      await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));

      // 2. Crear un canal de notificaciones de alta prioridad (NUEVO)
      if ('NotificationChannel' in self.registration.notifications) {
        try {
          const channel = new NotificationChannel(
            'aurora-messages',          // ID único del canal
            'Mensajes de Aurora',       // Nombre que se verá en los ajustes de Android
            {
              importance: self.registration.notifications.IMPORTANCE_HIGH, // Prioridad alta
              enableVibration: true,
              vibrationPattern: [200, 100, 200],
              showBadge: true
            }
          );
          await self.registration.notifications.createNotificationChannel(channel);
          console.log('✅ Canal de notificaciones de alta prioridad creado.');
        } catch (err) {
          console.warn('⚠️ No se pudo crear el canal de notificaciones:', err);
        }
      }

      // 3. Tomar el control de los clientes (esto ya lo tenías)
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', e => {
  if(e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if(url.origin !== self.location.origin) return; // deja pasar Firebase API

  // Network-first para HTML (siempre versión fresca)
  if(e.request.mode === 'navigate' || e.request.destination === 'document'){
    e.respondWith(
      fetch(e.request)
        .then(resp => {
          const copy = resp.clone();
          caches.open(CACHE).then(c => c.put(e.request, copy));
          return resp;
        })
        .catch(() => caches.match(e.request))
    );
  } else {
    // Cache-first para iconos / manifest
    e.respondWith(
      caches.match(e.request).then(cached => cached || fetch(e.request))
    );
  }
});