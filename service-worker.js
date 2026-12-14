// Service Worker temporal para desarrollo
self.addEventListener('install', (e) => {
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keyList) => {
      return Promise.all(keyList.map((key) => {
        return caches.delete(key); // Borra toda la caché vieja
      }));
    })
  );
});

self.addEventListener('fetch', (e) => {
  // No hacemos nada, dejamos que el navegador pida todo a la red
});
