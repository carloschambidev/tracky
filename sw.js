/**
 * sw.js - Service Worker principal de Tracky
 * Estrategia: Stale-While-Revalidate (respuesta instantánea desde caché + actualización en segundo plano)
 * con soporte 100% offline y librerías locales.
 */

const CACHE_NAME = 'tracky-cache-v37';

// Constantes para Periodic Background Sync y notificaciones dinámicas
const PERIODIC_SYNC_TAG = 'check-pending-habits';
const THREE_HOURS_MS = 3 * 60 * 60 * 1000;
const TRACKY_DB_NAME = 'tracky-db';
const META_DB_NAME = 'tracky-notifications-meta';
const META_STORE_NAME = 'settings';

// Lista de recursos estáticos locales (100% libres de CDNs externos)
const STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './assets/icons/icon.svg',
  './assets/icons/icon-192x192.png',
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
  './js/logic/streaks.js',
  './js/ui/theme.js',
  './js/ui/header.js',
  './js/ui/taskList.js',
  './js/ui/modal.js',
  './js/ui/goalsView.js',
  './js/ui/goalsModal.js',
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

/* ==========================================================================
   Notificaciones Dinámicas y Periodic Background Sync
   ========================================================================== */

/**
 * Retorna la fecha local actual en formato 'YYYY-MM-DD'.
 *
 * @returns {string}
 */
function getTodayStringSW() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Convierte 'YYYY-MM-DD' (o ISO) a un objeto Date en hora local a las 00:00:00.
 *
 * @param {string} dateString
 * @returns {Date}
 */
function parseLocalDateSW(dateString) {
  const cleanDate = String(dateString).slice(0, 10);
  return new Date(`${cleanDate}T00:00:00`);
}

/**
 * Evalúa si un hábito corresponde a una fecha objetivo según su regla de recurrencia.
 *
 * @param {Object} task
 * @param {string} targetDateString
 * @returns {boolean}
 */
function shouldTaskAppearOnDateSW(task, targetDateString) {
  if (!task || !task.createdAt || !targetDateString) {
    return false;
  }

  const createdDateStr = String(task.createdAt).slice(0, 10);
  const targetDateStr = String(targetDateString).slice(0, 10);

  const createdDate = parseLocalDateSW(createdDateStr);
  const targetDate = parseLocalDateSW(targetDateStr);

  if (targetDate < createdDate) {
    return false;
  }

  const recurrence = task.recurrence || 'none';

  if (recurrence === 'none') {
    return targetDateStr === createdDateStr;
  }
  if (recurrence === 'daily') {
    return true;
  }
  if (recurrence === 'weekly') {
    return targetDate.getDay() === createdDate.getDay();
  }
  if (recurrence === 'monthly') {
    return targetDate.getDate() === createdDate.getDate();
  }
  if (recurrence === 'yearly') {
    return (
      targetDate.getDate() === createdDate.getDate() &&
      targetDate.getMonth() === createdDate.getMonth()
    );
  }

  return false;
}

/**
 * Abre la base de datos principal `tracky-db` usando la API nativa de IndexedDB.
 * No especifica versión para no provocar conflictos de esquema con `js/db/db.js`.
 *
 * @returns {Promise<IDBDatabase>}
 */
function openTrackyDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(TRACKY_DB_NAME);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Obtiene todos los registros de un Object Store mediante IndexedDB nativo.
 *
 * @param {IDBDatabase} db
 * @param {string} storeName
 * @returns {Promise<Array<Object>>}
 */
function getAllFromStore(db, storeName) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Obtiene un registro por clave primaria de un Object Store mediante IndexedDB nativo.
 *
 * @param {IDBDatabase} db
 * @param {string} storeName
 * @param {string} key
 * @returns {Promise<Object|undefined>}
 */
function getByKeyFromStore(db, storeName, key) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const request = store.get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Abre la mini-base IndexedDB de metadatos de notificaciones (`tracky-notifications-meta`).
 * Se usa en lugar de `localStorage` porque el Service Worker no tiene acceso a `localStorage`.
 *
 * @returns {Promise<IDBDatabase>}
 */
function openMetaDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(META_DB_NAME, 1);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(META_STORE_NAME)) {
        db.createObjectStore(META_STORE_NAME, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Lee un valor de metadato persistido en `tracky-notifications-meta`.
 *
 * @param {string} key
 * @returns {Promise<*>}
 */
async function getMetaValue(key) {
  const db = await openMetaDB();
  try {
    const record = await getByKeyFromStore(db, META_STORE_NAME, key);
    return record ? record.value : null;
  } finally {
    db.close();
  }
}

/**
 * Guarda un valor de metadato en `tracky-notifications-meta`.
 *
 * @param {string} key
 * @param {*} value
 * @returns {Promise<void>}
 */
async function setMetaValue(key, value) {
  const db = await openMetaDB();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(META_STORE_NAME, 'readwrite');
      tx.objectStore(META_STORE_NAME).put({ key, value });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/**
 * Verifica los hábitos pendientes del día actual en `tracky-db` y, si corresponde,
 * muestra una notificación dinámica respetando el enfriamiento de 3 horas.
 */
async function checkPendingHabitsAndNotify() {
  try {
    // 1. Verificar permiso y preferencia del usuario
    if (typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
      return;
    }

    const notificationsEnabled = await getMetaValue('notificationsEnabled');
    if (notificationsEnabled === false) {
      return;
    }

    // 2. Abrir `tracky-db` con IndexedDB nativo y leer `tasks` y `dailyLogs` de hoy
    const todayStr = getTodayStringSW();
    let allTasks = [];
    let todayLog = null;

    const db = await openTrackyDB();
    try {
      if (
        !db.objectStoreNames.contains('tasks') ||
        !db.objectStoreNames.contains('dailyLogs')
      ) {
        return;
      }

      [allTasks, todayLog] = await Promise.all([
        getAllFromStore(db, 'tasks'),
        getByKeyFromStore(db, 'dailyLogs', todayStr)
      ]);
    } finally {
      db.close();
    }

    // 3. Filtrar las tareas que corresponden a hoy
    const todayTasks = allTasks.filter((task) => shouldTaskAppearOnDateSW(task, todayStr));
    if (todayTasks.length === 0) {
      return;
    }

    // 4. Calcular tareas pendientes (ID no marcado como true en tasksStatus)
    const tasksStatus = (todayLog && todayLog.tasksStatus) || {};
    const pendingTasks = todayTasks.filter((task) => tasksStatus[task.id] !== true);

    if (pendingTasks.length === 0) {
      return;
    }

    // 5. Verificar la marca de tiempo del último aviso (enfriamiento de 3 horas)
    const lastNotificationTime = await getMetaValue('lastNotificationTime');
    const now = Date.now();

    if (typeof lastNotificationTime === 'number' && now - lastNotificationTime < THREE_HOURS_MS) {
      return;
    }

    // 6. Construir el mensaje dinámico
    const firstTaskName = pendingTasks[0].title || 'un hábito';
    let message = '';

    if (pendingTasks.length === 1) {
      message = `¡Ya casi! Te falta completar: ${firstTaskName}`;
    } else {
      const remainingCount = pendingTasks.length - 1;
      message = `¡No aflojes! Te falta completar: ${firstTaskName} y otras ${remainingCount} más.`;
    }

    // 7. Disparar la notificación y guardar la nueva marca de tiempo
    await self.registration.showNotification('Tracky', {
      body: message,
      icon: './assets/icons/icon-192x192.png',
      badge: './assets/icons/icon-192x192.png',
      tag: 'tracky-pending-habits',
      renotify: true
    });

    await setMetaValue('lastNotificationTime', now);
  } catch (error) {
    console.warn('[Service Worker] Error en checkPendingHabitsAndNotify:', error);
  }
}

self.addEventListener('periodicsync', (event) => {
  if (event.tag === PERIODIC_SYNC_TAG) {
    event.waitUntil(checkPendingHabitsAndNotify());
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      return clients.openWindow('/');
    })
  );
});
