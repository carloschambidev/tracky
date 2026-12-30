# Tracky

**Tracky** es una aplicación web progresiva (**PWA**) *offline-first* para el seguimiento de hábitos diarios, control mensual en calendario, rachas consecutivas y metas globales a largo plazo.

Está desarrollada con **HTML5, CSS3 modular y JavaScript nativo (ES Modules)** sin *bundlers*, sin *frameworks* y **100% libre de CDNs externos** (todas las librerías se alojan localmente en `js/lib/`). Todos los datos viven en el navegador mediante **IndexedDB** y los recursos estáticos se sirven desde un **Service Worker**, permitiendo instalarla y utilizarla completamente sin conexión tanto en celulares como en escritorio.

---

## Vistas de la Aplicación

### Vista por Día | Vista por Mes

<p>
  <img src="./assets/images/vista-por-dia.png" alt="Vista por día" width="160" />
  &nbsp;&nbsp;&nbsp;
  <img src="./assets/images/vista-por-mes.png" alt="Vista por mes" width="160" />
</p>

---

## Funcionalidades Principales

- **Seguimiento diario de hábitos:** creación, edición, eliminación con confirmación y marcado instantáneo con autoguardado en IndexedDB, contador de progreso (`X de Y completados`) y diferenciación visual por color según frecuencia.
- **Calendario mensual interactivo (`vanilla-calendar-pro`):** vista mensual del año en curso (lunes a domingo, en español) con indicadores por día (`completado`, `parcial`, `pendiente` o vacío) calculados en memoria.
- **Vista Dividida (*Split View*):** permite ver simultáneamente la lista de hábitos y el calendario mensual:
  - **Móvil vertical (`< 1024px`):** división vertical Flexbox (`45%` lista desplazable / `55%` calendario).
  - **Móvil horizontal y Escritorio (`>= 1024px`):** grilla de 2 columnas (`1fr 1fr`).
  - Sincronización en tiempo real entre ambos paneles mediante el evento personalizado `tracky:data-changed`.
- **Rachas (*Streaks*):** badge `🔥 N días` junto al título diario cuando se acumulan 2 o más días consecutivos completados al 100%, con actualización inmediata al marcar/desmarcar hábitos.
- **Metas Globales (objetivos a largo plazo):** sección independiente de fechas con 3 tipos de metas (**Numérica**, **Checklist** con sub-tareas y **Simple** sí/no), barra de progreso porcentual, ordenamiento automático (en progreso primero, completadas después) y edición/eliminación.
- **Gamificación y recompensas:** disparo de confeti dorado lateral (`canvas-confetti`) y banner temporal de 3 segundos al completar el 100% de los hábitos del día (`DÍA COMPLETADO`) o al llegar al 100% de una meta (`META COMPLETADA`).
- **Gestos táctiles globales (*Swipe*):**
  - **Mitad superior de la pantalla:** deslizar izquierda → derecha abre el menú lateral (*Side Drawer*); derecha → izquierda lo cierra.
  - **Mitad inferior de la pantalla:** si el calendario está visible, deslizar izquierda → derecha retrocede un mes y derecha → izquierda avanza un mes.
- **Notificaciones diarias y *Periodic Background Sync*:** recordatorios locales dinámicos gestionados desde el Service Worker (`check-pending-habits`, intervalo mínimo y enfriamiento de 3 horas) cuando quedan hábitos pendientes en el día actual.
- **Copia de seguridad y restauración (JSON):** exportación e importación completa de `tasks`, `dailyLogs` y `goals` desde la vista de **Preferencias**, con validación de estructura, confirmación destructiva y *toast* de feedback.
- **Tema Claro / Oscuro:** persistido en `localStorage` (`tracky-theme`), con detección inicial de `prefers-color-scheme` y sincronización de `<meta name="theme-color">`.

---

## Estructura del Proyecto

```text
tracky/
├── index.html                   # Documento principal HTML5, importmap local, modulepreload y contenedores SPA
├── manifest.json                # Manifiesto PWA (standalone, portrait, ícono SVG maskable y colores)
├── sw.js                        # Service Worker (Stale-While-Revalidate + Periodic Sync + notificaciones)
├── assets/
│   ├── icons/
│   │   ├── icon.svg             # Ícono vectorial principal (any maskable)
│   │   ├── icon-192x192.png     # Ícono PNG 192x192 (usado en notificaciones)
│   │   └── icon-512x512.png     # Ícono PNG 512x512
│   └── images/
│       ├── vista-por-dia.png    # Captura de pantalla de la vista diaria
│       └── vista-por-mes.png    # Captura de pantalla de la vista mensual
├── css/
│   ├── variables.css            # Tokens de diseño (temas claro/oscuro y colorimetría por frecuencia)
│   ├── base.css                 # Reset de estilos, tipografía base y transiciones globales
│   ├── layout.css               # Cabecera fija, contenedor SPA, FAB y layouts de Vista Dividida
│   ├── components.css           # Tarjetas de hábitos/metas, círculos de estado, modales, drawer, preferencias y toast
│   └── calendar.css             # Adaptación visual del calendario mensual e indicadores de estado
└── js/
    ├── main.js                  # Punto de entrada SPA, enrutado de vistas, Split View, swipes, Preferencias y Backup
    ├── db/
    │   └── db.js                # IndexedDB (`tracky-db` v2): CRUD para `tasks`, `dailyLogs`, `goals` y Backup/Restore
    ├── lib/                     # Dependencias locales vendoreadas (100% offline, sin CDNs)
    │   ├── idb.js
    │   ├── vanilla-calendar.js
    │   ├── vanilla-calendar.min.css
    │   └── confetti.js
    ├── logic/
    │   ├── dateUtils.js         # Utilidades puras de fechas en hora local (`YYYY-MM-DD`, formato cabecera)
    │   ├── recurrence.js        # Evaluación de reglas de recurrencia a partir de `createdAt`
    │   ├── dayStatus.js         # Cálculo del estado general de un día (`empty`, `completed`, `partial`, `uncompleted`)
    │   └── streaks.js           # Cálculo de la racha actual de días consecutivos completados al 100%
    └── ui/
        ├── header.js            # Barra superior, botón "Dividir vista", menú lateral (Side Drawer) y botón volver
        ├── theme.js             # Gestión y persistencia del tema claro/oscuro
        ├── taskList.js          # Vista diaria, bloqueo por fecha, autoguardado y badge de racha
        ├── modal.js             # Modal híbrido para crear, editar y eliminar hábitos (con confirmación)
        ├── calendarView.js      # Calendario mensual en memoria, selección de fechas y navegación por meses
        ├── goalsView.js         # Vista de Metas Globales y controles de avance según tipo
        ├── goalsModal.js        # Modal dinámico para crear, editar y eliminar metas globales
        └── confetti.js          # Animación de confeti dorado y banner de celebración
```

---

## Modelo de Datos y Almacenamiento Local

### 1. IndexedDB principal: `tracky-db` (versión `2`)
- **`tasks`** (`keyPath: 'id'`, índice `by_createdAt`):
  - `{ id, title, recurrence, createdAt }` (`recurrence`: `'none' | 'daily' | 'weekly' | 'monthly' | 'yearly'`; `createdAt`: `'YYYY-MM-DD'`).
- **`dailyLogs`** (`keyPath: 'date'` en formato `'YYYY-MM-DD'`):
  - `{ date, tasksStatus: { [taskId]: boolean } }`.
- **`goals`** (`keyPath: 'id'`, índice `by_createdAt`):
  - `{ id, title, type, targetValue, currentValue, subTasks, isCompleted, createdAt }` (`type`: `'numeric' | 'checklist' | 'simple'`; `subTasks`: `[{ id, title, completed }]`).

### 2. IndexedDB auxiliar de notificaciones: `tracky-notifications-meta` (versión `1`)
- Tienda **`settings`** (`keyPath: 'key'`): comparte `notificationsEnabled` y `lastNotificationTime` entre la app y el Service Worker (que no tiene acceso a `localStorage`).

### 3. `localStorage`
- `tracky-theme`: `'light' | 'dark'`.
- `tracky-notifications-enabled`: `'true' | 'false'`.

---

## Reglas de Negocio

### 1. Recurrencia de Hábitos (`js/logic/recurrence.js`)
Ningún hábito aparece en fechas anteriores a su `createdAt`. A partir de esa fecha (inclusive):
- `none` (**Solo este día**): aparece únicamente en la fecha exacta de `createdAt`.
- `daily` (**Diaria**): aparece todos los días.
- `weekly` (**Semanal**): aparece el mismo día de la semana que `createdAt`.
- `monthly` (**Mensual**): aparece el mismo día numérico del mes (1–31).
- `yearly` (**Anual**): aparece el mismo día y mes.

### 2. Interacción según la Fecha (`js/ui/taskList.js` y `js/ui/modal.js`)
- **Día actual:** permite crear hábitos (`+`), editar o eliminar tocando el título, y marcar/desmarcar el círculo de estado con autoguardado inmediato.
- **Días pasados:** solo lectura (se oculta el botón `+`, los títulos no son editables y los círculos quedan deshabilitados para preservar el historial real).
- **Días futuros:** permite programar hábitos con `+` usando esa fecha futura como `createdAt` (con la opción `Diaria` oculta/deshabilitada), pero mantiene deshabilitados los círculos de completitud y la edición hasta que llegue la fecha.

### 3. Estado del Día (`js/logic/dayStatus.js`)
- **`empty`:** sin hábitos programados para esa fecha.
- **`completed`:** 100% de los hábitos activos en `true` (check verde en calendario).
- **`partial`:** al menos uno en `true` y al menos uno pendiente (punto amarillo).
- **`uncompleted`:** hay hábitos programados, pero ninguno completado (cruz roja).

### 4. Cálculo de Rachas (`js/logic/streaks.js`)
- Evalúa hacia atrás desde hoy hasta la fecha `createdAt` más antigua registrada.
- Si hoy ya está `completed`, suma 1; si hoy todavía no se completó, no corta la racha acumulada hasta ayer.
- Los días `empty` (sin hábitos programados) se ignoran sin romper la racha; solo `partial` o `uncompleted` la cortan.
- El badge `🔥 N días` se muestra únicamente en la vista del día actual cuando la racha es `>= 2`.

### 5. Metas Globales (`js/ui/goalsView.js` y `js/ui/goalsModal.js`)
- **Numérica:** porcentaje `clamp(round(currentValue / targetValue * 100), 0, 100)` con formulario inline `+ Sumar`.
- **Checklist:** porcentaje según sub-tareas completadas sobre el total; al completar todas, se marca completada.
- **Simple:** interruptor binario `0%` / `100%`.

---

## Service Worker y Uso Offline (`sw.js`)

- **Estrategia de caché:** *Stale-While-Revalidate* sobre la caché versionada (`tracky-cache-v37`), pre-cacheando todos los archivos HTML, CSS, JS, íconos y librerías locales en `install` y eliminando cachés antiguas en `activate`.
- **Fallback offline:** las navegaciones sin conexión responden con `./index.html` desde caché.
- **Notificaciones en segundo plano:** ante el evento `periodicsync` (`check-pending-habits`), el SW consulta `tracky-db` con IndexedDB nativo y, si existen hábitos pendientes hoy y pasaron al menos 3 horas desde el último aviso, dispara una notificación del sistema.

---

## Librerías Locales (`js/lib/`)

Mapeadas vía `importmap` en `index.html` para operar 100% sin conexión:
- **idb** (`./js/lib/idb.js`): wrapper basado en promesas para IndexedDB.
- **vanilla-calendar-pro** (`./js/lib/vanilla-calendar.js` + `vanilla-calendar.min.css`): calendario mensual sin dependencias.
- **canvas-confetti** (`./js/lib/confetti.js`): animaciones de confeti en canvas.

---

## Ejecución Local

Al utilizar ES Modules y Service Worker, debe servirse sobre HTTP local (no abriendo `index.html` vía `file://`). Por ejemplo:

```bash
npx serve .
# o con Python
python -m http.server 8000
```
