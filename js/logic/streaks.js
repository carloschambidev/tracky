/**
 * js/logic/streaks.js
 * Lógica pura para calcular la racha actual (Streak) de días consecutivos
 * con el 100% de los hábitos completados.
 */

import { getTodayString } from './dateUtils.js';
import { shouldTaskAppearOnDate } from './recurrence.js';
import { calculateDayStatus } from './dayStatus.js';

/**
 * Formatea un objeto Date en hora local exacta con formato 'YYYY-MM-DD'
 * usando getFullYear(), getMonth() + 1 y getDate() con padStart(2, '0')
 * para evitar cualquier desfase de zona horaria (UTC).
 *
 * @param {Date} date
 * @returns {string}
 */
function formatLocalDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Crea un objeto Date local a partir de 'YYYY-MM-DD' usando componentes numéricos
 * locales (año, mes - 1, día) para evitar cualquier interpretación UTC.
 *
 * @param {string} dateStr - Fecha en formato 'YYYY-MM-DD'.
 * @returns {Date}
 */
function createLocalDateFromString(dateStr) {
  const [year, month, day] = String(dateStr).slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day);
}

/**
 * Extrae el registro `{ [taskId]: boolean }` para `dateStr` ('YYYY-MM-DD')
 * desde un `Map`, un objeto plano o un Array de logs de IndexedDB.
 *
 * @param {Map<string, Object>|Object<string, Object>|Array<Object>} allDailyLogsMap
 * @param {string} dateStr
 * @returns {{ hasLog: boolean, tasksStatus: Object<string, boolean> }}
 */
function lookupDailyLog(allDailyLogsMap, dateStr) {
  if (!allDailyLogsMap) {
    return { hasLog: false, tasksStatus: {} };
  }

  let entry = null;

  if (allDailyLogsMap instanceof Map) {
    entry = allDailyLogsMap.get(dateStr);
  } else if (Array.isArray(allDailyLogsMap)) {
    entry = allDailyLogsMap.find((log) => log && log.date === dateStr) || null;
  } else if (typeof allDailyLogsMap === 'object') {
    entry = allDailyLogsMap[dateStr] || null;
  }

  if (!entry || typeof entry !== 'object') {
    return { hasLog: false, tasksStatus: {} };
  }

  if (entry.tasksStatus && typeof entry.tasksStatus === 'object') {
    return { hasLog: true, tasksStatus: entry.tasksStatus };
  }

  return { hasLog: true, tasksStatus: entry };
}

/**
 * Evalúa el estado de cumplimiento de una fecha específica ('YYYY-MM-DD').
 *
 * @param {string} dateStr
 * @param {Array<Object>} allTasks
 * @param {Map<string, Object>|Object<string, Object>|Array<Object>} allDailyLogsMap
 * @returns {{ status: 'empty' | 'completed' | 'partial' | 'uncompleted', activeCount: number, hasLog: boolean }}
 */
function evaluateDate(dateStr, allTasks, allDailyLogsMap) {
  const activeTasks = allTasks.filter((task) =>
    shouldTaskAppearOnDate(task, dateStr)
  );
  console.log(
    'Tareas evaluadas para el día',
    dateStr,
    ':',
    activeTasks.length,
    activeTasks.map((t) => t.title)
  );
  const { hasLog, tasksStatus } = lookupDailyLog(allDailyLogsMap, dateStr);
  const status = calculateDayStatus(activeTasks, tasksStatus);

  return {
    status,
    activeCount: activeTasks.length,
    hasLog
  };
}

/**
 * Obtiene la fecha más antigua (`YYYY-MM-DD`) entre los `createdAt` de todas las tareas.
 * Sirve como límite inferior del bucle para evitar bucles infinitos al ignorar días `'empty'`.
 *
 * @param {Array<Object>} allTasks
 * @returns {string|null}
 */
function getEarliestTaskDateString(allTasks) {
  let earliest = null;

  for (const task of allTasks) {
    if (!task || !task.createdAt) continue;
    const createdStr = String(task.createdAt).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(createdStr)) continue;

    if (earliest === null || createdStr < earliest) {
      earliest = createdStr;
    }
  }

  return earliest;
}

/**
 * Calcula la racha actual de días consecutivos (hacia atrás desde hoy)
 * en los que el usuario completó el 100% de sus hábitos programados.
 *
 * Reglas:
 * - Si hoy ya está 'completed', suma 1 a la racha; si hoy aún no se completó, no corta la racha previa.
 * - Al iterar hacia atrás desde ayer hasta la fecha de creación más antigua:
 *   * 'completed' -> suma 1 y continúa al día anterior.
 *   * 'empty' (sin tareas programadas ese día) -> se ignora (`continue`) y pasa al día anterior.
 *   * 'partial' o 'uncompleted' -> corta la racha (`break`).
 *
 * @param {Array<Object>} allTasks - Lista completa de tareas/hábitos.
 * @param {Map<string, Object>|Object<string, Object>|Array<Object>} allDailyLogsMap - Mapa de logs diarios por fecha 'YYYY-MM-DD'.
 * @returns {number} Cantidad de días completados consecutivos.
 */
export function calculateCurrentStreak(allTasks = [], allDailyLogsMap = new Map()) {
  if (!Array.isArray(allTasks) || allTasks.length === 0) {
    console.log('Calculando racha. Ayer completado:', false, 'Hoy completado:', false);
    return 0;
  }

  const earliestDateStr = getEarliestTaskDateString(allTasks);
  if (!earliestDateStr) {
    console.log('Calculando racha. Ayer completado:', false, 'Hoy completado:', false);
    return 0;
  }

  const todayStr = getTodayString();
  const cursorDate = createLocalDateFromString(todayStr);

  // 1. Evaluamos el día de hoy (si no está completo todavía, no corta la racha de días anteriores)
  const todayResult = evaluateDate(todayStr, allTasks, allDailyLogsMap);
  const resultadoHoy = todayResult.status === 'completed';

  // 2. Retrocedemos exactamente 1 día local para comenzar desde ayer
  cursorDate.setDate(cursorDate.getDate() - 1);
  const yesterdayStr = formatLocalDate(cursorDate);
  const yesterdayResult = evaluateDate(yesterdayStr, allTasks, allDailyLogsMap);
  const resultadoAyer = yesterdayResult.status === 'completed';

  console.log(
    `Calculando racha. Ayer (${yesterdayStr}) completado:`,
    resultadoAyer,
    `(estado: ${yesterdayResult.status}, tareas activas: ${yesterdayResult.activeCount}, log en DB: ${yesterdayResult.hasLog})`,
    `| Hoy (${todayStr}) completado:`,
    resultadoHoy
  );

  let streak = resultadoHoy ? 1 : 0;
  let isFirstIteration = true;

  // 3. Iteramos hacia atrás día por día desde ayer hasta la fecha más antigua con tareas
  while (true) {
    const dateStr = formatLocalDate(cursorDate);

    // Límite inferior: antes del primer hábito creado no hay historial posible
    if (dateStr < earliestDateStr) {
      break;
    }

    const { status } = isFirstIteration
      ? yesterdayResult
      : evaluateDate(dateStr, allTasks, allDailyLogsMap);
    isFirstIteration = false;

    if (status === 'completed') {
      streak += 1;
      cursorDate.setDate(cursorDate.getDate() - 1);
      continue;
    }

    if (status === 'empty') {
      // Sin tareas programadas ese día: ignorar y seguir revisando hacia atrás
      cursorDate.setDate(cursorDate.getDate() - 1);
      continue;
    }

    // Solo 'partial' o 'uncompleted' cortan la racha
    break;
  }

  return streak;
}
