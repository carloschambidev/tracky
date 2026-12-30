/**
 * js/ui/goalsView.js
 * Renderizado e interacción de la sección "Metas Globales" en `#app-main`.
 */

import { getAllGoals, updateGoal } from '../db/db.js';
import { openGoalModal } from './goalsModal.js';
import { triggerCelebration } from './confetti.js';

const GOAL_TYPE_LABELS = {
  numeric: 'Numérica',
  checklist: 'Checklist',
  simple: 'Simple'
};

const EDIT_ICON_SVG = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 20h9"></path>
    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
  </svg>
`;

const CHECK_ICON_SVG = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <polyline points="20 6 9 17 4 12"></polyline>
  </svg>
`;

const EMPTY_GOALS_ICON_SVG = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9"></circle>
    <circle cx="12" cy="12" r="5"></circle>
    <circle cx="12" cy="12" r="1.5"></circle>
  </svg>
`;

function escapeHTML(text) {
  const div = document.createElement('div');
  div.textContent = String(text ?? '');
  return div.innerHTML;
}

function formatNumber(value) {
  const num = Number(value) || 0;
  return new Intl.NumberFormat('es-ES', {
    maximumFractionDigits: 2
  }).format(num);
}

/**
 * Calcula el porcentaje de avance (0 a 100) de una meta según su tipo.
 *
 * - `numeric`: `(currentValue / targetValue) * 100`
 * - `checklist`: `(subTareasCompletadas / totalSubTareas) * 100`
 * - `simple`: `0` o `100` según `isCompleted`
 *
 * @param {Object} goal
 * @returns {number} Porcentaje entero entre 0 y 100.
 */
export function calculateGoalProgress(goal) {
  if (!goal || typeof goal !== 'object') return 0;

  if (goal.type === 'numeric') {
    const target = Number(goal.targetValue);
    const current = Number(goal.currentValue) || 0;
    if (!Number.isFinite(target) || target <= 0) return 0;
    const rawPercent = (current / target) * 100;
    return Math.min(100, Math.max(0, Math.round(rawPercent)));
  }

  if (goal.type === 'checklist') {
    const subTasks = Array.isArray(goal.subTasks) ? goal.subTasks : [];
    if (subTasks.length === 0) return 0;
    const completedCount = subTasks.filter((st) => st && st.completed === true).length;
    return Math.round((completedCount / subTasks.length) * 100);
  }

  // Tipo 'simple'
  return goal.isCompleted ? 100 : 0;
}

function getGoalProgressDetailText(goal) {
  if (goal.type === 'numeric') {
    const current = formatNumber(goal.currentValue || 0);
    const target = formatNumber(goal.targetValue || 0);
    return `${current} / ${target}`;
  }

  if (goal.type === 'checklist') {
    const subTasks = Array.isArray(goal.subTasks) ? goal.subTasks : [];
    const completedCount = subTasks.filter((st) => st && st.completed === true).length;
    return `${completedCount} de ${subTasks.length} pasos`;
  }

  return goal.isCompleted ? 'Completada' : 'Pendiente';
}

function renderGoalControlsHTML(goal) {
  if (goal.type === 'numeric') {
    return `
      <form class="goal-numeric-form" data-goal-id="${escapeHTML(goal.id)}">
        <input
          type="number"
          class="form-input goal-numeric-input"
          name="delta"
          placeholder="Sumar avance..."
          step="any"
          min="0"
          aria-label="Sumar avance a ${escapeHTML(goal.title)}"
        />
        <button type="submit" class="btn btn-secondary goal-numeric-add-btn">
          + Sumar
        </button>
      </form>
    `;
  }

  if (goal.type === 'checklist') {
    const subTasks = Array.isArray(goal.subTasks) ? goal.subTasks : [];
    if (subTasks.length === 0) return '';

    const itemsHTML = subTasks
      .map((st) => {
        const isDone = Boolean(st.completed);
        return `
          <li class="goal-subtask-row ${isDone ? 'completed' : ''}">
            <button
              type="button"
              class="goal-subtask-toggle"
              data-action="toggle-subtask"
              data-goal-id="${escapeHTML(goal.id)}"
              data-subtask-id="${escapeHTML(st.id)}"
              aria-pressed="${isDone}"
            >
              <span class="goal-subtask-check ${isDone ? 'completed' : ''}">
                ${CHECK_ICON_SVG}
              </span>
              <span class="goal-subtask-label">${escapeHTML(st.title)}</span>
            </button>
          </li>
        `;
      })
      .join('');

    return `<ul class="goal-subtask-list">${itemsHTML}</ul>`;
  }

  // Tipo 'simple'
  const isCompleted = Boolean(goal.isCompleted);
  return `
    <div class="goal-simple-actions">
      <button
        type="button"
        class="goal-simple-toggle-btn ${isCompleted ? 'completed' : ''}"
        data-action="toggle-simple"
        data-goal-id="${escapeHTML(goal.id)}"
        aria-pressed="${isCompleted}"
      >
        <span class="goal-simple-check">${CHECK_ICON_SVG}</span>
        <span>${isCompleted ? 'Meta completada' : 'Marcar como completada'}</span>
      </button>
    </div>
  `;
}

function renderGoalCardHTML(goal) {
  const typeKey = GOAL_TYPE_LABELS[goal.type] ? goal.type : 'simple';
  const typeLabel = GOAL_TYPE_LABELS[typeKey];
  const progress = calculateGoalProgress(goal);
  const isDone = progress >= 100 || Boolean(goal.isCompleted);
  const detailText = getGoalProgressDetailText(goal);

  return `
    <article class="goal-card ${isDone ? 'goal-completed' : ''}" data-goal-id="${escapeHTML(goal.id)}">
      <div class="goal-card-header">
        <div class="goal-card-heading">
          <span class="goal-type-badge type-${typeKey}">${typeLabel}</span>
          <h3
            class="goal-card-title"
            data-action="edit-goal"
            data-goal-id="${escapeHTML(goal.id)}"
            title="Editar meta"
          >${escapeHTML(goal.title)}</h3>
        </div>
        <button
          type="button"
          class="goal-edit-btn"
          data-action="edit-goal"
          data-goal-id="${escapeHTML(goal.id)}"
          aria-label="Editar meta ${escapeHTML(goal.title)}"
          title="Editar meta"
        >
          ${EDIT_ICON_SVG}
        </button>
      </div>

      <div class="goal-progress-block">
        <div class="goal-progress-meta">
          <span class="goal-progress-detail">${detailText}</span>
          <span class="goal-progress-percent ${isDone ? 'is-complete' : ''}">${progress}%</span>
        </div>
        <div
          class="goal-progress-track"
          role="progressbar"
          aria-valuenow="${progress}"
          aria-valuemin="0"
          aria-valuemax="100"
          aria-label="Progreso de ${escapeHTML(goal.title)}"
        >
          <div
            class="goal-progress-fill ${isDone ? 'is-complete' : ''}"
            style="width: ${progress}%;"
          ></div>
        </div>
      </div>

      ${renderGoalControlsHTML(goal)}
    </article>
  `;
}

/**
 * Renderiza la vista de "Metas Globales" en `#app-main`.
 *
 * @param {HTMLElement|null} [targetContainer=null]
 */
export async function renderGoalsView(targetContainer = null) {
  const mainContainer = targetContainer || document.getElementById('app-main');
  if (!mainContainer) return;

  try {
    const goals = await getAllGoals();

    // Ordenamos: primero metas en progreso, luego completadas (y más recientes arriba)
    const sortedGoals = [...goals].sort((a, b) => {
      const aDone = calculateGoalProgress(a) >= 100 || Boolean(a.isCompleted);
      const bDone = calculateGoalProgress(b) >= 100 || Boolean(b.isCompleted);
      if (aDone !== bDone) return aDone ? 1 : -1;
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    });

    const completedGoalsCount = sortedGoals.filter(
      (g) => calculateGoalProgress(g) >= 100 || Boolean(g.isCompleted)
    ).length;

    if (sortedGoals.length === 0) {
      mainContainer.innerHTML = `
        <section class="daily-view-header">
          <h2 class="daily-view-title">Metas Globales</h2>
          <span class="daily-view-counter">0 metas</span>
        </section>

        <div class="empty-state">
          <div class="empty-state-icon" aria-hidden="true">${EMPTY_GOALS_ICON_SVG}</div>
          <p class="empty-state-title">Sin metas globales todavía</p>
          <p class="empty-state-text">
            Pulsa el botón <strong>+</strong> para crear un objetivo a largo plazo.
          </p>
        </div>
      `;
      return;
    }

    const cardsHTML = sortedGoals.map(renderGoalCardHTML).join('');

    mainContainer.innerHTML = `
      <section class="daily-view-header">
        <h2 class="daily-view-title">Metas Globales</h2>
        <span class="daily-view-counter">${completedGoalsCount} de ${sortedGoals.length} completadas</span>
      </section>

      <section class="goals-grid" id="goals-grid" aria-label="Lista de metas globales">
        ${cardsHTML}
      </section>
    `;

    const goalsGrid = mainContainer.querySelector('#goals-grid');
    if (!goalsGrid) return;

    const goalsById = new Map(sortedGoals.map((g) => [g.id, g]));

    // Delegación de clics: Editar meta, Toggle sub-tarea, Toggle meta simple
    goalsGrid.addEventListener('click', async (event) => {
      const editTrigger = event.target.closest('[data-action="edit-goal"]');
      if (editTrigger) {
        const goal = goalsById.get(editTrigger.dataset.goalId);
        if (goal) {
          openGoalModal(goal);
        }
        return;
      }

      const subTaskBtn = event.target.closest('[data-action="toggle-subtask"]');
      if (subTaskBtn) {
        const goal = goalsById.get(subTaskBtn.dataset.goalId);
        const subTaskId = subTaskBtn.dataset.subtaskId;
        if (!goal || !Array.isArray(goal.subTasks)) return;

        const wasComplete = calculateGoalProgress(goal) >= 100;
        const updatedSubTasks = goal.subTasks.map((st) =>
          st.id === subTaskId ? { ...st, completed: !st.completed } : st
        );
        const isNowComplete =
          updatedSubTasks.length > 0 && updatedSubTasks.every((st) => st.completed === true);

        const updatedGoal = {
          ...goal,
          subTasks: updatedSubTasks,
          isCompleted: isNowComplete
        };

        try {
          await updateGoal(updatedGoal);
          if (!wasComplete && calculateGoalProgress(updatedGoal) === 100) {
            triggerCelebration('META COMPLETADA');
          }
          await renderGoalsView(mainContainer);
        } catch (err) {
          console.error('[Tracky Goals] Error al actualizar sub-tarea:', err);
        }
        return;
      }

      const simpleBtn = event.target.closest('[data-action="toggle-simple"]');
      if (simpleBtn) {
        const goal = goalsById.get(simpleBtn.dataset.goalId);
        if (!goal) return;

        const wasComplete = calculateGoalProgress(goal) === 100;
        const nextCompleted = !goal.isCompleted;
        const updatedGoal = {
          ...goal,
          isCompleted: nextCompleted
        };

        try {
          await updateGoal(updatedGoal);
          if (!wasComplete && calculateGoalProgress(updatedGoal) === 100) {
            triggerCelebration('META COMPLETADA');
          }
          await renderGoalsView(mainContainer);
        } catch (err) {
          console.error('[Tracky Goals] Error al actualizar meta simple:', err);
        }
      }
    });

    // Delegación de submit: Sumar progreso en metas numéricas
    goalsGrid.addEventListener('submit', async (event) => {
      const numericForm = event.target.closest('.goal-numeric-form');
      if (!numericForm) return;
      event.preventDefault();

      const goal = goalsById.get(numericForm.dataset.goalId);
      if (!goal) return;

      const input = numericForm.querySelector('input[name="delta"]');
      const delta = Number(input ? input.value : 0);
      if (!Number.isFinite(delta) || delta <= 0) return;

      const wasComplete = calculateGoalProgress(goal) >= 100;
      const nextCurrentValue = (Number(goal.currentValue) || 0) + delta;
      const isNowComplete = Number(goal.targetValue) > 0 && nextCurrentValue >= Number(goal.targetValue);

      const updatedGoal = {
        ...goal,
        currentValue: nextCurrentValue,
        isCompleted: isNowComplete
      };

      try {
        await updateGoal(updatedGoal);
        if (!wasComplete && calculateGoalProgress(updatedGoal) === 100) {
          triggerCelebration('META COMPLETADA');
        }
        await renderGoalsView(mainContainer);
      } catch (err) {
        console.error('[Tracky Goals] Error al actualizar avance numérico:', err);
      }
    });
  } catch (error) {
    console.error('[Tracky Goals] Error al renderizar las metas globales:', error);
  }
}
