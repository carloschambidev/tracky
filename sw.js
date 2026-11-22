/**
 * sw.js - Service Worker principal de Tracky
 * Estrategia: Stale-While-Revalidate (respuesta instantánea desde caché + actualización en segundo plano)
 * con soporte 100% offline y librerías locales.
 */

const CACHE_NAME = 'tracky-cache-v26';

// Lista de recursos estáticos locales (100% libres de CDNs externos)
const STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './assets/icons/icon.svg',
  './css/variables.css',
  './css/base.css',
  './css/layout.css',
  './css/components.css',
  './css/calendar.css',
  './js/main.js',
  './js/db/db.js',
  './js/logic/recurrence.js',
  './js/logic/dateUtils.js',
  './js/logic/dayStatus.js',
  './js/ui/theme.js',
  './js/ui/header.js',
  './js/ui/taskList.js',
  './js/ui/modal.js',
  './js/ui/calendarView.js',
  './js/ui/confetti.js',
  './js/lib/idb.js',
  './js/lib/vanilla-calendar.js',
  './js/lib/confetti.js',
  './js/lib/vanilla-calendar.min.css'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log(`[Service Worker] Pre-cacheando recursos estáticos (${CACHE_NAME})...`);
      return cache.addAll(STATIC_ASSETS);
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((name) => {
            console.log('[Service Worker] Eliminando caché antigua:', name);
            return caches.delete(name);
          })
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  // Filtramos únicamente peticiones GET HTTP/HTTPS (ignora chrome-extension:// u otros esquemas)
  if (!event.request.url.startsWith('http') || event.request.method !== 'GET') {
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.match(event.request).then((cachedResponse) => {
        // En segundo plano buscamos en la red y actualizamos el caché si la respuesta es válida
        const networkFetch = fetch(event.request)
          .then((networkResponse) => {
            if (
              networkResponse &&
              (networkResponse.status === 200 || networkResponse.type === 'opaque')
            ) {
              cache.put(event.request, networkResponse.clone());
            }
            return networkResponse;
          })
          .catch(() => {
            // Si estamos sin conexión y el recurso no estaba en caché
            if (event.request.mode === 'navigate') {
              return cache.match('./index.html');
            }
            return cachedResponse;
          });

        // Stale-While-Revalidate: devuelve inmediatamente el caché si existe; si no, espera a la red
        return cachedResponse || networkFetch;
      });
    })
  );
});
