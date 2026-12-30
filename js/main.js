/**
 * js/main.js
 * Punto de entrada principal de Tracky (SPA).
 *
 * Lógica táctil global dividida por mitades de pantalla:
 * - Mitad Superior (startY < window.innerHeight / 2):
 *   * Swipe de izquierda a derecha -> Abre el menú lateral (openSideDrawer).
 *   * Swipe de derecha a izquierda -> Si el menú está abierto, lo cierra (closeSideDrawer).
 * - Mitad Inferior (startY >= window.innerHeight / 2):
 *   * Si el calendario está en pantalla (Vista Dividida o Vista de Calendario sola):
 *     - Swipe de izquierda a derecha -> Retrocede un mes (changeCalendarMonth(-1)).
 *     - Swipe de derecha a izquierda -> Avanza un mes (changeCalendarMonth(1)).
 */

import { initDB, getAllTasks, getAllDailyLogs, getAllGoals, importAllData } from './db/db.js';
import { getTodayString } from './logic/dateUtils.js';
import { initTheme } from './ui/theme.js';
import {
  renderHeader,
  updateHeaderState,
  updateSplitViewButton,
  openSideDrawer,
  closeSideDrawer
} from './ui/header.js';
import { renderTaskList } from './ui/taskList.js';
import { renderCalendarView, changeCalendarMonth, syncCalendarToDate } from './ui/calendarView.js';
import { openModal } from './ui/modal.js';
import { renderGoalsView } from './ui/goalsView.js';
import { openGoalModal } from './ui/goalsModal.js';

let currentView = 'daily';
let currentViewDate = getTodayString();

const MOBILE_SPLIT_STORAGE_KEY = 'tracky-mobile-split-view';

function getInitialMobileSplitView() {
  const stored = localStorage.getItem(MOBILE_SPLIT_STORAGE_KEY);
  if (stored === null) {
    return true;
  }
  return stored === 'true';
}

let isSplitViewActive = false;
let isMobileSplitView = getInitialMobileSplitView();
let globalSwipeInitialized = false;
let activeToastTimer = null;

const NOTIFICATIONS_STORAGE_KEY = 'tracky-notifications-enabled';
const PERIODIC_SYNC_TAG = 'check-pending-habits';
const PERIODIC_SYNC_INTERVAL_MS = 3 * 60 * 60 * 1000; // 3 horas
const NOTIFICATIONS_META_DB = 'tracky-notifications-meta';
const NOTIFICATIONS_META_STORE = 'settings';

// Íconos SVG para Gestión de Datos (Exportar / Importar)
const DOWNLOAD_ICON_SVG = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
    <polyline points="7 10 12 15 17 10"></polyline>
    <line x1="12" y1="15" x2="12" y2="3"></line>
  </svg>
`;

const UPLOAD_ICON_SVG = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
    <polyline points="17 8 12 3 7 8"></polyline>
    <line x1="12" y1="3" x2="12" y2="15"></line>
  </svg>
`;

const desktopMediaQuery = window.matchMedia('(min-width: 1024px)');
const landscapeMediaQuery = window.matchMedia('(max-width: 1023px) and (orientation: landscape)');

/**
 * Sincroniza un valor de preferencia en la mini-base IndexedDB compartida con el Service Worker
 * (ya que `localStorage` no existe dentro del contexto del Service Worker).
 *
 * @param {string} key
 * @param {*} value
 * @returns {Promise<void>}
 */
function syncNotificationMetaToSW(key, value) {
  return new Promise((resolve) => {
    if (!('indexedDB' in window)) {
      resolve();
      return;
    }

    try {
      const request = indexedDB.open(NOTIFICATIONS_META_DB, 1);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(NOTIFICATIONS_META_STORE)) {
          db.createObjectStore(NOTIFICATIONS_META_STORE, { keyPath: 'key' });
        }
      };

      request.onsuccess = (event) => {
        const db = event.target.result;
        try {
          const tx = db.transaction(NOTIFICATIONS_META_STORE, 'readwrite');
          tx.objectStore(NOTIFICATIONS_META_STORE).put({ key, value });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => {
            db.close();
            resolve();
          };
        } catch (err) {
          db.close();
          resolve();
        }
      };

      request.onerror = () => resolve();
    } catch (error) {
      resolve();
    }
  });
}

/**
 * Obtiene si el usuario tiene activadas las notificaciones diarias en `localStorage`.
 * Por defecto retorna `true` (encendido) si aún no se guardó una preferencia.
 *
 * @returns {boolean}
 */
function getStoredNotificationsEnabled() {
  const stored = localStorage.getItem(NOTIFICATIONS_STORAGE_KEY);
  if (stored === null) {
    return true;
  }
  return stored === 'true';
}

/**
 * Persiste la elección del usuario en `localStorage` y la replica a IndexedDB para el SW.
 *
 * @param {boolean} isEnabled
 */
function setStoredNotificationsEnabled(isEnabled) {
  const normalized = Boolean(isEnabled);
  localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, String(normalized));
  syncNotificationMetaToSW('notificationsEnabled', normalized);
}

/**
 * Registra el evento de Periodic Background Sync (`check-pending-habits`)
 * con un intervalo mínimo de 3 horas si el navegador lo soporta y los permisos están concedidos.
 */
export async function registerPeriodicSync() {
  if (!('serviceWorker' in navigator)) return;
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  if (!getStoredNotificationsEnabled()) return;

  try {
    const registration = await navigator.serviceWorker.ready;

    if ('periodicSync' in registration) {
      await registration.periodicSync.register(PERIODIC_SYNC_TAG, {
        minInterval: PERIODIC_SYNC_INTERVAL_MS
      });
      console.log(
        `[Tracky PWA] Periodic Background Sync registrado ('${PERIODIC_SYNC_TAG}', minInterval: 3h).`
      );
    } else {
      console.info('[Tracky PWA] Este navegador no soporta Periodic Background Sync.');
    }
  } catch (error) {
    console.warn('[Tracky PWA] No se pudo registrar Periodic Background Sync:', error);
  }
}

/**
 * Cancela el registro de Periodic Background Sync cuando el usuario apaga las notificaciones.
 */
async function unregisterPeriodicSync() {
  if (!('serviceWorker' in navigator)) return;

  try {
    const registration = await navigator.serviceWorker.ready;
    if ('periodicSync' in registration) {
      await registration.periodicSync.unregister(PERIODIC_SYNC_TAG);
      console.log(`[Tracky PWA] Periodic Background Sync cancelado ('${PERIODIC_SYNC_TAG}').`);
    }
  } catch (error) {
    console.warn('[Tracky PWA] No se pudo cancelar Periodic Background Sync:', error);
  }
}

export function isSplitViewEnabled() {
  if (desktopMediaQuery.matches) {
    return isSplitViewActive;
  }
  return isMobileSplitView;
}

export function getViewDate() {
  return currentViewDate;
}

export function setViewDate(dateString) {
  currentViewDate = dateString || getTodayString();
  updateHeaderState({
    currentView,
    currentViewDate
  });
}

function getOrCreateFabButton() {
  let fabButton = document.getElementById('fab-add-task');

  if (!fabButton) {
    fabButton = document.createElement('button');
    fabButton.id = 'fab-add-task';
    fabButton.type = 'button';
    fabButton.className = 'fab-button';
    fabButton.setAttribute('aria-label', 'Crear nuevo hábito');
    fabButton.setAttribute('title', 'Nuevo hábito');
    fabButton.textContent = '+';
    fabButton.addEventListener('click', () => {
      if (currentView === 'goals') {
        openGoalModal(null);
      } else {
        openModal(null, currentViewDate);
      }
    });
  }

  return fabButton;
}

/**
 * Procesa el gesto de swipe dividiendo la pantalla en Mitad Superior y Mitad Inferior.
 *
 * @param {number} startX
 * @param {number} startY
 * @param {number} endX
 * @param {number} endY
 */
function handleScreenHalfSwipe(startX, startY, endX, endY) {
  const deltaX = endX - startX;
  const deltaY = endY - startY;
  const SWIPE_MIN_DISTANCE = 45;

  // Verificamos que el deslizamiento sea predominantemente horizontal
  if (Math.abs(deltaX) < SWIPE_MIN_DISTANCE || Math.abs(deltaX) <= Math.abs(deltaY)) {
    return;
  }

  const halfScreenY = window.innerHeight / 2;
  const drawer = document.getElementById('side-drawer');
  const isDrawerOpen = Boolean(drawer && drawer.classList.contains('open'));

  // ZONA 1: De la mitad de la pantalla para arriba (startY < mitad) -> Menú Toggle
  if (startY < halfScreenY) {
    if (deltaX > 0 && !isDrawerOpen) {
      // Deslizar de izquierda a derecha -> Abre el menú
      openSideDrawer();
    } else if (deltaX < 0 && isDrawerOpen) {
      // Deslizar de derecha a izquierda con el menú abierto -> Cierra el menú
      closeSideDrawer();
    }
    return;
  }

  // ZONA 2: De la mitad de la pantalla para abajo (startY >= mitad) -> Calendario
  // Si el menú está abierto y desliza a la izquierda en cualquier parte, también permite cerrarlo
  if (isDrawerOpen) {
    if (deltaX < 0) {
      closeSideDrawer();
    }
    return;
  }

  const isCalendarOnScreen =
    currentView !== 'preferences' &&
    currentView !== 'goals' &&
    (isSplitViewEnabled() || currentView === 'calendar');
  if (isCalendarOnScreen) {
    if (deltaX > 0) {
      // Deslizar de izquierda a derecha -> Retrocede un mes
      changeCalendarMonth(-1);
    } else if (deltaX < 0) {
      // Deslizar de derecha a izquierda -> Avanza un mes
      changeCalendarMonth(1);
    }
  }
}

/**
 * Inicializa un único listener global en `window` para capturar gestos táctiles
 * (`touchstart`/`touchmove`/`touchend`) en celulares reales y arrastre con mouse
 * (`pointerdown`/`pointerup`) en simuladores de escritorio.
 */
export function setupSwipeGestures() {
  if (globalSwipeInitialized) return;
  globalSwipeInitialized = true;

  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastY = 0;
  let isTouching = false;
  let isMouseDown = false;

  // 1. Eventos Touch nativos para iOS / Android (nunca se pierden al re-renderizar el DOM)
  window.addEventListener(
    'touchstart',
    (e) => {
      if (!e.touches || e.touches.length !== 1) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      lastX = startX;
      lastY = startY;
      isTouching = true;
    },
    { passive: true }
  );

  window.addEventListener(
    'touchmove',
    (e) => {
      if (!isTouching || !e.touches || e.touches.length !== 1) return;
      lastX = e.touches[0].clientX;
      lastY = e.touches[0].clientY;
    },
    { passive: true }
  );

  window.addEventListener(
    'touchend',
    (e) => {
      if (!isTouching) return;
      isTouching = false;

      const endX =
        e.changedTouches && e.changedTouches.length > 0
          ? e.changedTouches[0].clientX
          : lastX;
      const endY =
        e.changedTouches && e.changedTouches.length > 0
          ? e.changedTouches[0].clientY
          : lastY;

      handleScreenHalfSwipe(startX, startY, endX, endY);
    },
    { passive: true }
  );

  // 2. Respaldo con Mouse para poder probar el swipe arrastrando con el cursor en PC/Simulador
  window.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse') return;
    startX = e.clientX;
    startY = e.clientY;
    isMouseDown = true;
  });

  window.addEventListener('pointerup', (e) => {
    if (e.pointerType !== 'mouse' || !isMouseDown) return;
    isMouseDown = false;
    handleScreenHalfSwipe(startX, startY, e.clientX, e.clientY);
  });
}

function syncSplitLayoutClasses() {
  const mainContainer = document.getElementById('app-main');
  if (!mainContainer) return;

  if (currentView === 'preferences' || currentView === 'goals') {
    mainContainer.classList.remove('split-view-active', 'mobile-split-active');
    updateSplitViewButton(false);
    return;
  }

  const isDesktop = desktopMediaQuery.matches;
  const isMobileLandscape = landscapeMediaQuery.matches;

  const applyDesktopColumns = (isDesktop && isSplitViewActive) || (isMobileLandscape && isMobileSplitView);
  const applyMobileVerticalSplit = !isDesktop && !isMobileLandscape && isMobileSplitView;

  mainContainer.classList.toggle('split-view-active', applyDesktopColumns);
  mainContainer.classList.toggle('mobile-split-active', applyMobileVerticalSplit);

  updateSplitViewButton(isSplitViewEnabled());
}

/**
 * Muestra un mensaje flotante temporal (Toast) en la parte inferior de la pantalla
 * para confirmar acciones sin bloquear descargas ni la interfaz.
 *
 * @param {string} message
 */
function showToast(message) {
  let toast = document.getElementById('tracky-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'tracky-toast';
    toast.className = 'tracky-toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    document.body.appendChild(toast);
  }

  toast.textContent = message;
  toast.classList.remove('visible');
  void toast.offsetWidth;
  toast.classList.add('visible');

  if (activeToastTimer) {
    clearTimeout(activeToastTimer);
  }

  activeToastTimer = setTimeout(() => {
    toast.classList.remove('visible');
  }, 3000);
}

/**
 * Exporta todos los registros de `tasks` y `dailyLogs` de IndexedDB
 * y fuerza la descarga de un archivo JSON `tracky-backup-YYYY-MM-DD.json`.
 */
async function handleExportBackup() {
  try {
    const [tasks, dailyLogs, goals] = await Promise.all([
      getAllTasks(),
      getAllDailyLogs(),
      getAllGoals()
    ]);

    const data = {
      version: 1,
      exportedAt: new Date().toISOString(),
      tasks,
      dailyLogs,
      goals
    };

    const dataStr = JSON.stringify(data, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    console.log('Tamaño del archivo:', blob.size, 'bytes');
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = `tracky-backup-${getTodayString()}.json`;

    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    // Fallback: si el entorno no soporta descarga directa por `a.download` (ej. iOS PWA / WebView), abrir el JSON en una pestaña nueva
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    if (!('download' in a) || isIOS) {
      window.open(url, '_blank');
    }

    // Liberamos la memoria tras dar margen al navegador para leer el Blob
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 5000);

    showToast('Copia de seguridad exportada con éxito.');
  } catch (error) {
    console.error('[Tracky Backup] Error al exportar copia de seguridad:', error);
    alert('Ocurrió un error al exportar la copia de seguridad.');
  }
}

/**
 * Lee y valida un archivo JSON seleccionado por el usuario mediante `FileReader`,
 * solicita confirmación destructiva y restaura `tasks` y `dailyLogs` en IndexedDB.
 *
 * @param {File} file
 * @param {HTMLInputElement} fileInput
 */
function handleImportBackupFile(file, fileInput) {
  if (!file) return;

  const reader = new FileReader();

  reader.onload = async (loadEvent) => {
    try {
      const rawText = loadEvent.target ? loadEvent.target.result : '';
      const parsedData = JSON.parse(String(rawText));

      if (
        !parsedData ||
        typeof parsedData !== 'object' ||
        !Array.isArray(parsedData.tasks) ||
        !Array.isArray(parsedData.dailyLogs)
      ) {
        alert('Archivo inválido: el JSON debe contener las propiedades "tasks" y "dailyLogs".');
        return;
      }

      const confirmed = confirm(
        '¡ATENCIÓN! Esto borrará todos tus datos actuales y los reemplazará por los del archivo. ¿Continuar?'
      );

      if (!confirmed) {
        return;
      }

      await importAllData(parsedData);
      window.location.reload();
    } catch (error) {
      console.error('[Tracky Backup] Error al importar copia de seguridad:', error);
      alert('No se pudo importar el archivo. Verifica que sea una copia de seguridad JSON válida de Tracky.');
    } finally {
      if (fileInput) {
        fileInput.value = '';
      }
    }
  };

  reader.onerror = () => {
    console.error('[Tracky Backup] Error al leer el archivo:', reader.error);
    alert('No se pudo leer el archivo seleccionado.');
    if (fileInput) {
      fileInput.value = '';
    }
  };

  reader.readAsText(file);
}

/**
 * Renderiza la vista de "Preferencias" en `#app-main`, gestionando el Toggle Switch
 * de "Notificaciones diarias" y el bloque de "Gestión de Datos" (Backup y Restauración).
 *
 * @param {HTMLElement} mainContainer
 */
async function renderPreferencesView(mainContainer) {
  if (!mainContainer) return;

  const notificationsSupported = 'Notification' in window;
  const isDenied = notificationsSupported && Notification.permission === 'denied';

  // Estado por defecto: encendido (ON), salvo que el usuario lo haya apagado o denegado el permiso
  let isEnabled = notificationsSupported ? getStoredNotificationsEnabled() : false;
  if (isDenied) {
    isEnabled = false;
    setStoredNotificationsEnabled(false);
  }

  const getStatusDescription = (checked) => {
    if (!notificationsSupported) {
      return 'Tu navegador no soporta notificaciones del sistema.';
    }
    if (Notification.permission === 'denied') {
      return 'Permiso denegado en el navegador. Habilítalo desde la configuración del sitio.';
    }
    if (checked) {
      return 'Recibirás recordatorios cada 3 horas si tienes hábitos pendientes hoy.';
    }
    return 'Las notificaciones diarias están desactivadas.';
  };

  mainContainer.innerHTML = `
    <section class="daily-view-header">
      <h2 class="daily-view-title">Preferencias</h2>
    </section>

    <section class="preferences-section" aria-label="Configuración de notificaciones">
      <div class="preferences-card">
        <div class="preference-item">
          <div class="preference-info">
            <label for="toggle-daily-notifications" class="preference-label">
              Notificaciones diarias
            </label>
            <p class="preference-description" id="notifications-status-text">
              ${getStatusDescription(isEnabled)}
            </p>
          </div>

          <label class="toggle-switch" aria-label="Activar o desactivar notificaciones diarias">
            <input
              type="checkbox"
              id="toggle-daily-notifications"
              ${isEnabled ? 'checked' : ''}
              ${!notificationsSupported ? 'disabled' : ''}
            />
            <span class="toggle-slider"></span>
          </label>
        </div>
      </div>
    </section>

    <section class="preferences-section" aria-label="Gestión de Datos">
      <div class="preferences-card data-management-card">
        <div class="data-management-header">
          <h3 class="preferences-block-title">Gestión de Datos</h3>
          <p class="preference-description">
            Guarda una copia de seguridad local de tus hábitos e historial o restaura tus datos desde un archivo JSON.
          </p>
        </div>

        <div class="data-management-actions">
          <button
            type="button"
            id="export-data-btn"
            class="data-action-btn data-action-export"
          >
            <span class="data-action-icon">${DOWNLOAD_ICON_SVG}</span>
            <span class="data-action-label">Exportar copia de seguridad</span>
          </button>

          <button
            type="button"
            id="import-data-btn"
            class="data-action-btn data-action-import"
          >
            <span class="data-action-icon">${UPLOAD_ICON_SVG}</span>
            <span class="data-action-label">Importar copia de seguridad</span>
          </button>

          <input
            type="file"
            id="import-file-input"
            accept=".json"
            style="display: none;"
          />
        </div>
      </div>
    </section>
  `;

  const toggleInput = document.getElementById('toggle-daily-notifications');
  const statusTextEl = document.getElementById('notifications-status-text');
  const exportBtn = document.getElementById('export-data-btn');
  const importBtn = document.getElementById('import-data-btn');
  const importFileInput = document.getElementById('import-file-input');

  if (exportBtn) {
    exportBtn.addEventListener('click', async () => {
      exportBtn.disabled = true;
      try {
        await handleExportBackup();
      } finally {
        exportBtn.disabled = false;
      }
    });
  }

  if (importBtn) {
    importBtn.addEventListener('click', () => {
      const fileInput = document.getElementById('import-file-input');
      if (fileInput) {
        fileInput.click();
      }
    });
  }

  if (importFileInput) {
    importFileInput.addEventListener('change', (event) => {
      const target = event.target;
      const selectedFile = target && target.files ? target.files[0] : null;
      if (selectedFile) {
        handleImportBackupFile(selectedFile, importFileInput);
      }
    });
  }

  const updateUIState = (checked) => {
    if (toggleInput) {
      toggleInput.checked = checked;
    }
    if (statusTextEl) {
      statusTextEl.textContent = getStatusDescription(checked);
    }
  };

  const requestAndHandlePermission = async ({ turnOffIfNotGranted = false } = {}) => {
    if (!notificationsSupported) {
      setStoredNotificationsEnabled(false);
      updateUIState(false);
      return;
    }

    try {
      const permission = await Notification.requestPermission();

      if (permission === 'granted') {
        setStoredNotificationsEnabled(true);
        updateUIState(true);
        await registerPeriodicSync();
      } else if (permission === 'denied' || turnOffIfNotGranted) {
        setStoredNotificationsEnabled(false);
        updateUIState(false);
        await unregisterPeriodicSync();
      } else {
        updateUIState(toggleInput ? toggleInput.checked : false);
      }
    } catch (error) {
      console.warn('[Tracky PWA] Error al solicitar permiso de notificaciones:', error);
      if (turnOffIfNotGranted) {
        setStoredNotificationsEnabled(false);
        updateUIState(false);
      }
    }
  };

  if (toggleInput) {
    toggleInput.addEventListener('change', async () => {
      if (toggleInput.checked) {
        if (!notificationsSupported) {
          setStoredNotificationsEnabled(false);
          updateUIState(false);
          return;
        }

        if (Notification.permission === 'granted') {
          setStoredNotificationsEnabled(true);
          updateUIState(true);
          await registerPeriodicSync();
        } else {
          await requestAndHandlePermission({ turnOffIfNotGranted: true });
        }
      } else {
        setStoredNotificationsEnabled(false);
        updateUIState(false);
        await unregisterPeriodicSync();
      }
    });
  }

  // Al entrar a Preferencias: si el permiso aún no ha sido otorgado y el interruptor está activo, solicitarlo
  if (notificationsSupported && isEnabled && Notification.permission !== 'granted') {
    await requestAndHandlePermission({ turnOffIfNotGranted: false });
  } else if (notificationsSupported && isEnabled && Notification.permission === 'granted') {
    setStoredNotificationsEnabled(true);
    await registerPeriodicSync();
  }
}

export async function toggleSplitView() {
  if (desktopMediaQuery.matches) {
    isSplitViewActive = !isSplitViewActive;
  } else {
    isMobileSplitView = !isMobileSplitView;
    localStorage.setItem(MOBILE_SPLIT_STORAGE_KEY, String(isMobileSplitView));
  }

  const targetView =
    currentView === 'preferences' || currentView === 'goals' ? 'daily' : currentView;
  await switchView(targetView);
}

export async function switchView(viewName) {
  if (viewName === 'calendar' || viewName === 'goals' || viewName === 'preferences') {
    currentView = viewName;
  } else {
    currentView = 'daily';
  }

  const mainContainer = document.getElementById('app-main');
  if (!mainContainer) return;

  const fabButton = getOrCreateFabButton();
  syncSplitLayoutClasses();

  updateHeaderState({
    currentView,
    currentViewDate
  });

  if (currentView === 'preferences') {
    if (fabButton.parentElement !== document.body) {
      document.body.appendChild(fabButton);
    }
    fabButton.classList.add('hidden');
    await renderPreferencesView(mainContainer);
    return;
  }

  if (currentView === 'goals') {
    if (fabButton.parentElement !== document.body) {
      document.body.appendChild(fabButton);
    }
    fabButton.setAttribute('aria-label', 'Crear nueva meta');
    fabButton.setAttribute('title', 'Nueva meta');
    fabButton.classList.remove('hidden');
    await renderGoalsView(mainContainer);
    return;
  }

  fabButton.setAttribute('aria-label', 'Crear nuevo hábito');
  fabButton.setAttribute('title', 'Nuevo hábito');

  if (isSplitViewEnabled()) {
    mainContainer.innerHTML = `
      <div id="mobile-list-panel" style="flex: 45; overflow-y: auto; position: relative; padding: 1rem;"></div>
      <div id="mobile-calendar-panel" style="flex: 55; overflow: hidden; padding: 0.5rem; border-top: 1px solid var(--border-color);"></div>
    `;

    const listPanel = document.getElementById('mobile-list-panel');
    const calendarPanel = document.getElementById('mobile-calendar-panel');

    await Promise.all([
      renderTaskList(currentViewDate, listPanel),
      renderCalendarView({ preserveHeaderDate: true, targetContainer: calendarPanel })
    ]);

    if (listPanel && fabButton.parentElement !== listPanel) {
      listPanel.appendChild(fabButton);
    }
    return;
  }

  // Modo Dividido INACTIVO (Vista simple)
  if (fabButton.parentElement !== document.body) {
    document.body.appendChild(fabButton);
  }

  if (currentView === 'calendar') {
    fabButton.classList.add('hidden');
    syncCalendarToDate(getTodayString());
    await renderCalendarView({ preserveHeaderDate: false, targetContainer: mainContainer });
  } else {
    await renderTaskList(currentViewDate, mainContainer);
  }
}

async function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    try {
      const registration = await navigator.serviceWorker.register('./sw.js');
      console.log('[Tracky PWA] Service Worker registrado con ámbito:', registration.scope);
    } catch (error) {
      console.warn('[Tracky PWA] No se pudo registrar el Service Worker:', error);
    }
  }
}

async function initApp() {
  try {
    initTheme();
    await initDB();

    getOrCreateFabButton();

    renderHeader({
      currentView,
      currentViewDate,
      isSplitViewActive: isSplitViewEnabled(),
      onSelectToday: () => {
        const todayStr = getTodayString();
        setViewDate(todayStr);
        syncCalendarToDate(todayStr);
        switchView('daily');
      },
      onSelectCalendar: () => {
        switchView('calendar');
      },
      onSelectGoals: () => {
        switchView('goals');
      },
      onSelectPreferences: () => {
        switchView('preferences');
      },
      onBackToCalendar: () => {
        if (isSplitViewEnabled()) {
          const todayStr = getTodayString();
          setViewDate(todayStr);
          syncCalendarToDate(todayStr);
          const listPanel = document.getElementById('mobile-list-panel');
          renderTaskList(todayStr, listPanel);
          const calendarPanel = document.getElementById('mobile-calendar-panel');
          renderCalendarView({ preserveHeaderDate: true, targetContainer: calendarPanel });
        } else {
          switchView('calendar');
        }
      },
      onToggleSplitView: () => {
        toggleSplitView();
      }
    });

    await switchView('daily');

    desktopMediaQuery.addEventListener('change', () => {
      switchView(currentView);
    });
    landscapeMediaQuery.addEventListener('change', () => {
      switchView(currentView);
    });

    window.addEventListener('tracky:data-changed', () => {
      if (currentView !== 'preferences' && currentView !== 'goals' && isSplitViewEnabled()) {
        const calendarPanel = document.getElementById('mobile-calendar-panel');
        renderCalendarView({ preserveHeaderDate: true, targetContainer: calendarPanel });
      }
    });

    setupSwipeGestures();
    await registerServiceWorker();

    // Sincronizar preferencia actual con el Service Worker y registrar Periodic Sync si el permiso está concedido
    const notificationsEnabled = getStoredNotificationsEnabled();
    await syncNotificationMetaToSW('notificationsEnabled', notificationsEnabled);

    if ('Notification' in window && Notification.permission === 'granted' && notificationsEnabled) {
      await registerPeriodicSync();
    }

    console.log('Tracky App Iniciada');
  } catch (error) {
    console.error('[Tracky Error] Fallo crítico al inicializar la aplicación:', error);
  }
}

document.addEventListener('DOMContentLoaded', initApp);
