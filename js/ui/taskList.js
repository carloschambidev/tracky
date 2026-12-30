/**
 * js/ui/taskList.js
 * Renderizado y gestión de eventos de la Vista Diaria (lista de hábitos por fecha).
 */

import { getAllTasks, getAllDailyLogs, updateTaskStatus } from '../db/db.js';
import { getTodayString, formatHeaderDate } from '../logic/dateUtils.js';
import { shouldTaskAppearOnDate } from '../logic/recurrence.js';
import { calculateCurrentStreak } from '../logic/streaks.js';
import { triggerCelebration } from './confetti.js';
import { openModal } from './modal.js';

const RECURRENCE_LABELS = {
  none: 'Solo este día',
  daily: 'Todos los días',
  weekly: 'Semanal',
  monthly: 'Mensual',
  yearly: 'Anual'
};

const EMPTY_HABITS_ICON_SVG = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="18" height="18" rx="3" ry="3"></rect>
    <line x1="16" y1="2" x2="16" y2="6"></line>
    <line x1="8" y1="2" x2="8" y2="6"></line>
    <line x1="3" y1="10" x2="21" y2="10"></line>
  </svg>
`;

function escapeHTML(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function getStreakBadgeHTML(streak) {
  if (streak < 2) {
    return '';
  }
  return `<span class="streak-badge" id="daily-streak-badge" title="Racha actual de ${streak} días consecutivos">🔥 ${streak} días</span>`;
}

/**
 * Actualiza, crea o elimina el elemento `.streak-badge` en el DOM al lado del
 * título `<h2>Hábitos de hoy</h2>` según el valor de `streakCount`.
 *
 * @param {number} streakCount
 * @param {Document|HTMLElement} [rootContainer=document]
 */
export function updateStreakBadgeUI(streakCount, rootContainer = document) {
  const container = rootContainer || document;
  const existingBadge = container.querySelector('.streak-badge');

  if (streakCount >= 2) {
    if (existingBadge) {
      existingBadge.textContent = `🔥 ${streakCount} días`;
      existingBadge.title = `Racha actual de ${streakCount} días consecutivos`;
      return;
    }

    const badge = document.createElement('span');
    badge.className = 'streak-badge';
    badge.id = 'daily-streak-badge';
    badge.title = `Racha actual de ${streakCount} días consecutivos`;
    badge.textContent = `🔥 ${streakCount} días`;

    const titleGroup = container.querySelector('.daily-view-title-group');
    const titleEl = container.querySelector('.daily-view-title');

    if (titleGroup) {
      titleGroup.appendChild(badge);
    } else if (titleEl) {
      titleEl.insertAdjacentElement('afterend', badge);
    }
  } else if (existingBadge) {
    existingBadge.remove();
  }
}

/**
 * Recalcula la racha actual con `calculateCurrentStreak` y sincroniza el badge en la UI.
 *
 * @param {HTMLElement} mainContainer
 * @param {Array<Object>} allTasks
 * @param {Map<string, Object>|Object<string, Object>} logsMap
 * @returns {number} Racha actual calculada.
 */
export function updateStreakBadge(mainContainer, allTasks, logsMap) {
  const streak = calculateCurrentStreak(allTasks, logsMap);
  updateStreakBadgeUI(streak, mainContainer || document);
  return streak;
}

function updateProgressCounter(mainContainer, totalTasksCount) {
  const completedItemsCount = mainContainer.querySelectorAll('.status-circle.completed').length;

  const counterEl = mainContainer.querySelector('#daily-progress-counter');
  if (counterEl) {
    counterEl.textContent = `${completedItemsCount} de ${totalTasksCount} completados`;
  }

  return completedItemsCount;
}

/**
 * Renderiza la lista de tareas en el contenedor objetivo (`#mobile-list-panel` o `#app-main`).
 *
 * @param {string} [dateString=getTodayString()] - Fecha objetivo en formato 'YYYY-MM-DD'.
 * @param {HTMLElement|null} [targetContainer=null] - Contenedor DOM donde inyectar la lista.
 */
export async function renderTaskList(dateString = getTodayString(), targetContainer = null) {
  const mainContainer =
    targetContainer ||
    document.getElementById('mobile-list-panel') ||
    document.getElementById('app-main');

  if (!mainContainer) return;

  const existingFab = document.getElementById('fab-add-task');

  const todayStr = getTodayString();
  const isToday = dateString === todayStr;
  const isPast = dateString < todayStr;
  const isFuture = dateString > todayStr;

  if (existingFab) {
    existingFab.classList.toggle('hidden', isPast);
  }

  const formattedTargetDate = formatHeaderDate(new Date(`${dateString}T00:00:00`));
  const viewTitleText = isToday
    ? 'Hábitos de hoy'
    : `Hábitos del ${formattedTargetDate}`;

  try {
    const [allTasks, allDailyLogs] = await Promise.all([
      getAllTasks(),
      getAllDailyLogs()
    ]);

    const allDailyLogsMap = new Map();
    for (const log of allDailyLogs) {
      if (log && log.date) {
        allDailyLogsMap.set(log.date, log.tasksStatus || {});
      }
    }

    const activeTasks = allTasks.filter((task) =>
      shouldTaskAppearOnDate(task, dateString)
    );

    const tasksStatus = allDailyLogsMap.get(dateString) || {};
    const currentStreak = isToday
      ? calculateCurrentStreak(allTasks, allDailyLogsMap)
      : 0;
    const streakBadgeHTML = isToday ? getStreakBadgeHTML(currentStreak) : '';
    const inlineAddBtnHTML = !isPast
      ? `
        <button
          type="button"
          class="inline-add-task-btn"
          data-action="inline-add-task"
          aria-label="Crear nuevo hábito"
          title="Nuevo hábito"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
        </button>
      `
      : '';

    const bindInlineAddButton = () => {
      const inlineAddBtn = mainContainer.querySelector('[data-action="inline-add-task"]');
      if (inlineAddBtn) {
        inlineAddBtn.addEventListener('click', () => {
          openModal(null, dateString);
        });
      }
    };

    if (activeTasks.length === 0) {
      const emptyMessage = isPast
        ? 'No hubo hábitos programados para esta fecha.'
        : 'Pulsa el botón <strong>+</strong> para programar un hábito.';

      mainContainer.innerHTML = `
        <section class="daily-view-header">
          <div class="daily-view-title-group">
            <h2 class="daily-view-title">${viewTitleText}</h2>
            ${streakBadgeHTML}
          </div>
          <span class="daily-view-counter" id="daily-progress-counter">0 tareas</span>
          ${inlineAddBtnHTML}
        </section>
        <div class="empty-state">
          <div class="empty-state-icon" aria-hidden="true">${EMPTY_HABITS_ICON_SVG}</div>
          <p class="empty-state-title">Sin hábitos para este día</p>
          <p class="empty-state-text">${emptyMessage}</p>
        </div>
      `;

      bindInlineAddButton();

      if (existingFab && mainContainer.id === 'mobile-list-panel') {
        mainContainer.appendChild(existingFab);
      }
      return;
    }

    const completedCount = activeTasks.filter((t) => tasksStatus[t.id] === true).length;
    const disabledCircleClass = !isToday ? 'disabled' : '';
    const editableTitleClass = isToday ? 'editable' : 'readonly';

    const tasksHTML = activeTasks
      .map((task) => {
        const isCompleted = tasksStatus[task.id] === true;
        const completedClass = isCompleted ? 'completed' : '';
        const recurrenceKey = RECURRENCE_LABELS[task.recurrence] ? task.recurrence : 'none';
        const recurrenceLabel = RECURRENCE_LABELS[recurrenceKey];
        const freqClass = `freq-${recurrenceKey}`;

        const titleAttributes = isToday
          ? `data-task-id="${escapeHTML(task.id)}" title="Haz clic para editar o eliminar este hábito"`
          : '';

        return `
          <li class="task-item ${freqClass} ${completedClass}" data-task-id="${escapeHTML(task.id)}">
            <div class="task-content">
              <span
                class="task-title ${completedClass} ${editableTitleClass}"
                ${titleAttributes}
              >${escapeHTML(task.title)}</span>
              <span class="task-meta">${recurrenceLabel}</span>
            </div>
            <button
              type="button"
              class="status-circle ${completedClass} ${disabledCircleClass}"
              data-action="toggle-status"
              data-task-id="${escapeHTML(task.id)}"
              aria-label="Marcar hábito como ${isCompleted ? 'pendiente' : 'completado'}"
              aria-pressed="${isCompleted}"
              ${!isToday ? 'aria-disabled="true" tabindex="-1"' : ''}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="20 6 9 17 4 12"></polyline>
              </svg>
            </button>
          </li>
        `;
      })
      .join('');

    mainContainer.innerHTML = `
      <section class="daily-view-header">
        <div class="daily-view-title-group">
          <h2 class="daily-view-title">${viewTitleText}</h2>
          ${streakBadgeHTML}
        </div>
        <span class="daily-view-counter" id="daily-progress-counter">${completedCount} de ${activeTasks.length} completados</span>
        ${inlineAddBtnHTML}
      </section>
      <ul class="task-list" id="daily-task-list" data-date="${dateString}">
        ${tasksHTML}
      </ul>
    `;

    bindInlineAddButton();

    if (existingFab && mainContainer.id === 'mobile-list-panel') {
      mainContainer.appendChild(existingFab);
    }

    if (!isToday || isPast || isFuture) {
      return;
    }

    const taskListEl = mainContainer.querySelector('#daily-task-list');
    if (taskListEl) {
      taskListEl.addEventListener('click', async (event) => {
        const titleEl = event.target.closest('.task-title.editable');
        if (titleEl) {
          const taskId = titleEl.dataset.taskId;
          const taskToEdit = activeTasks.find((t) => t.id === taskId);
          if (taskToEdit) {
            openModal(taskToEdit, dateString);
          }
          return;
        }

        const circleBtn = event.target.closest('.status-circle');
        if (!circleBtn || circleBtn.classList.contains('disabled')) return;

        const taskId = circleBtn.dataset.taskId;
        const taskItem = circleBtn.closest('.task-item');
        const taskTitle = taskItem ? taskItem.querySelector('.task-title') : null;

        const isCurrentlyCompleted = circleBtn.classList.contains('completed');
        const newStatus = !isCurrentlyCompleted;

        circleBtn.classList.toggle('completed', newStatus);
        circleBtn.setAttribute('aria-pressed', String(newStatus));
        circleBtn.setAttribute(
          'aria-label',
          `Marcar hábito como ${newStatus ? 'pendiente' : 'completado'}`
        );

        if (taskItem) taskItem.classList.toggle('completed', newStatus);
        if (taskTitle) taskTitle.classList.toggle('completed', newStatus);

        const completedAfterClick = updateProgressCounter(mainContainer, activeTasks.length);

        const previousDateStatuses = allDailyLogsMap.get(dateString) || {};
        const updatedDateStatuses = {
          ...previousDateStatuses,
          [taskId]: newStatus
        };
        allDailyLogsMap.set(dateString, updatedDateStatuses);

        const updatedStreak = calculateCurrentStreak(allTasks, allDailyLogsMap);
        updateStreakBadgeUI(updatedStreak, mainContainer);

        if (newStatus === true && completedAfterClick === activeTasks.length) {
          triggerCelebration('DÍA COMPLETADO');
        }

        try {
          await updateTaskStatus(dateString, taskId, newStatus);
          window.dispatchEvent(new CustomEvent('tracky:data-changed'));
        } catch (err) {
          console.error('[Tracky UI] Error al guardar el estado de la tarea:', err);
          allDailyLogsMap.set(dateString, previousDateStatuses);
          const revertedStreak = calculateCurrentStreak(allTasks, allDailyLogsMap);
          updateStreakBadgeUI(revertedStreak, mainContainer);
        }
      });
    }
  } catch (error) {
    console.error('[Tracky UI] Error al renderizar la lista de tareas:', error);
  }
}
