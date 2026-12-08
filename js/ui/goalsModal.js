/**
 * js/ui/goalsModal.js
 * Modal dinámico para crear, editar y eliminar Metas Globales
 * (Numérica, Checklist o Simple) dentro de `#modal-container`.
 */

import { addGoal, updateGoal, deleteGoal } from '../db/db.js';
import { getTodayString } from '../logic/dateUtils.js';
import { renderGoalsView, calculateGoalProgress } from './goalsView.js';
import { triggerCelebration } from './confetti.js';

const PENCIL_ICON_SVG = `
  <svg class="modal-title-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 20h9"></path>
    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
  </svg>
`;

const TRASH_ICON_SVG = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <polyline points="3 6 5 6 21 6"></polyline>
    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
    <line x1="10" y1="11" x2="10" y2="17"></line>
    <line x1="14" y1="11" x2="14" y2="17"></line>
  </svg>
`;

function generateUUID() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function escapeHTML(text) {
  const div = document.createElement('div');
  div.textContent = String(text ?? '');
  return div.innerHTML.replace(/"/g, '&quot;');
}

function closeConfirmGoalModal() {
  const confirmOverlay = document.getElementById('confirm-goal-overlay');
  if (confirmOverlay) {
    confirmOverlay.remove();
  }
}

export function closeGoalModal() {
  const modalContainer = document.getElementById('modal-container');
  if (modalContainer) {
    modalContainer.innerHTML = '';
  }
  document.removeEventListener('keydown', handleGoalModalEscape);
}

function handleGoalModalEscape(event) {
  if (event.key === 'Escape') {
    const confirmOverlay = document.getElementById('confirm-goal-overlay');
    if (confirmOverlay) {
      closeConfirmGoalModal();
    } else {
      closeGoalModal();
    }
  }
}

function openDeleteGoalConfirmModal(goalId) {
  const modalContainer = document.getElementById('modal-container');
  if (!modalContainer) return;

  closeConfirmGoalModal();

  const confirmOverlay = document.createElement('div');
  confirmOverlay.className = 'confirm-overlay';
  confirmOverlay.id = 'confirm-goal-overlay';
  confirmOverlay.setAttribute('role', 'alertdialog');
  confirmOverlay.setAttribute('aria-modal', 'true');
  confirmOverlay.setAttribute('aria-labelledby', 'confirm-goal-title');

  confirmOverlay.innerHTML = `
    <div class="confirm-card">
      <h4 class="confirm-title" id="confirm-goal-title">¿Eliminar meta?</h4>
      <p class="confirm-text">Se perderá todo el progreso registrado en esta meta.</p>
      <div class="confirm-actions">
        <button type="button" class="btn btn-secondary" id="confirm-goal-cancel-btn">Cancelar</button>
        <button type="button" class="btn btn-danger" id="confirm-goal-delete-btn">Eliminar</button>
      </div>
    </div>
  `;

  modalContainer.appendChild(confirmOverlay);

  const cancelBtn = document.getElementById('confirm-goal-cancel-btn');
  const deleteBtn = document.getElementById('confirm-goal-delete-btn');

  if (cancelBtn) {
    cancelBtn.addEventListener('click', closeConfirmGoalModal);
  }
  confirmOverlay.addEventListener('click', (event) => {
    if (event.target === confirmOverlay) {
      closeConfirmGoalModal();
    }
  });

  if (deleteBtn) {
    deleteBtn.addEventListener('click', async () => {
      try {
        await deleteGoal(goalId);
        closeGoalModal();
        await renderGoalsView();
      } catch (error) {
        console.error('[Tracky GoalsModal] Error al eliminar la meta:', error);
      }
    });
  }
}

/**
 * Abre el modal de Metas Globales en modo Creación (`goalToEdit = null`)
 * o en modo Edición (`goalToEdit = Object`).
 *
 * @param {Object|null} [goalToEdit=null]
 */
export function openGoalModal(goalToEdit = null) {
  const modalContainer = document.getElementById('modal-container');
  if (!modalContainer) return;

  const isEditMode = Boolean(goalToEdit && goalToEdit.id);
  const currentTitle = isEditMode ? escapeHTML(goalToEdit.title) : '';
  const currentType = isEditMode && goalToEdit.type ? goalToEdit.type : 'numeric';

  let draftTargetValue = isEditMode && Number(goalToEdit.targetValue) > 0
    ? Number(goalToEdit.targetValue)
    : '';
  let draftCurrentValue = isEditMode && Number.isFinite(Number(goalToEdit.currentValue))
    ? Number(goalToEdit.currentValue)
    : 0;
  let draftSubTasks = isEditMode && Array.isArray(goalToEdit.subTasks)
    ? goalToEdit.subTasks.map((st) => ({
        id: st.id || generateUUID(),
        title: String(st.title || ''),
        completed: Boolean(st.completed)
      }))
    : [];

  const modalTitleHTML = isEditMode
    ? `<span>Editando meta</span>${PENCIL_ICON_SVG}`
    : `<span>Nueva Meta</span>`;

  const deleteButtonHTML = isEditMode
    ? `
      <button
        type="button"
        class="btn-delete-task"
        id="goal-modal-delete-btn"
        aria-label="Eliminar meta"
        title="Eliminar meta"
      >
        ${TRASH_ICON_SVG}
      </button>
    `
    : '';

  modalContainer.innerHTML = `
    <div class="modal-overlay" id="goal-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="goal-modal-title">
      <div class="modal-card goal-modal-card">
        <div class="modal-header">
          <h3 class="modal-title" id="goal-modal-title">${modalTitleHTML}</h3>
          <button type="button" class="modal-close-btn" id="goal-modal-close-btn" aria-label="Cerrar modal">&times;</button>
        </div>

        <form class="modal-form" id="goal-modal-form">
          <div class="form-group">
            <label class="form-label" for="goal-title-input">Título de la meta</label>
            <input
              type="text"
              id="goal-title-input"
              name="title"
              class="form-input"
              placeholder="Ej. Ahorrar para un auto, Leer 12 libros..."
              value="${currentTitle}"
              required
              maxlength="100"
              autocomplete="off"
            />
          </div>

          <div class="form-group">
            <label class="form-label" for="goal-type-select">Tipo de meta</label>
            <select id="goal-type-select" name="type" class="form-select">
              <option value="numeric" ${currentType === 'numeric' ? 'selected' : ''}>Numérica (objetivo medible)</option>
              <option value="checklist" ${currentType === 'checklist' ? 'selected' : ''}>Checklist (pasos / sub-tareas)</option>
              <option value="simple" ${currentType === 'simple' ? 'selected' : ''}>Simple (sí / no)</option>
            </select>
          </div>

          <!-- Contenedor dinámico según el tipo de meta seleccionado -->
          <div id="goal-dynamic-fields" class="goal-dynamic-fields"></div>

          <div class="modal-actions">
            ${deleteButtonHTML}
            <div class="modal-actions-right">
              <button type="button" class="btn btn-secondary" id="goal-modal-cancel-btn">Cancelar</button>
              <button type="submit" class="btn btn-primary">Guardar</button>
            </div>
          </div>
        </form>
      </div>
    </div>
  `;

  const titleInput = document.getElementById('goal-title-input');
  const typeSelect = document.getElementById('goal-type-select');
  const dynamicContainer = document.getElementById('goal-dynamic-fields');
  const overlay = document.getElementById('goal-modal-overlay');
  const closeBtn = document.getElementById('goal-modal-close-btn');
  const cancelBtn = document.getElementById('goal-modal-cancel-btn');
  const form = document.getElementById('goal-modal-form');

  const renderSubTasksList = () => {
    const listEl = document.getElementById('goal-subtasks-draft-list');
    if (!listEl) return;

    if (draftSubTasks.length === 0) {
      listEl.innerHTML = `<li class="goal-subtask-empty">Añade al menos un paso para seguir tu avance.</li>`;
      return;
    }

    listEl.innerHTML = draftSubTasks
      .map(
        (subTask, index) => `
          <li class="goal-subtask-draft-item" data-index="${index}">
            <span class="goal-subtask-draft-text">${escapeHTML(subTask.title)}</span>
            <button
              type="button"
              class="goal-subtask-remove-btn"
              data-remove-index="${index}"
              aria-label="Quitar paso ${escapeHTML(subTask.title)}"
              title="Quitar paso"
            >&times;</button>
          </li>
        `
      )
      .join('');
  };

  const addDraftSubTaskFromInput = () => {
    const subTaskInput = document.getElementById('goal-subtask-input');
    if (!subTaskInput) return;

    const text = subTaskInput.value.trim();
    if (!text) return;

    draftSubTasks.push({
      id: generateUUID(),
      title: text,
      completed: false
    });

    subTaskInput.value = '';
    renderSubTasksList();
    subTaskInput.focus();
  };

  const renderDynamicFields = (selectedType) => {
    if (!dynamicContainer) return;

    if (selectedType === 'numeric') {
      dynamicContainer.innerHTML = `
        <div class="form-group">
          <label class="form-label" for="goal-target-input">Objetivo Total</label>
          <input
            type="number"
            id="goal-target-input"
            name="targetValue"
            class="form-input"
            placeholder="Ej. 10000"
            min="1"
            step="any"
            value="${draftTargetValue !== '' ? draftTargetValue : ''}"
            required
          />
        </div>
        ${
          isEditMode
            ? `
          <div class="form-group">
            <label class="form-label" for="goal-current-input">Progreso actual</label>
            <input
              type="number"
              id="goal-current-input"
              name="currentValue"
              class="form-input"
              min="0"
              step="any"
              value="${draftCurrentValue}"
            />
          </div>
        `
            : ''
        }
      `;

      const targetInput = document.getElementById('goal-target-input');
      const currentInput = document.getElementById('goal-current-input');
      if (targetInput) {
        targetInput.addEventListener('input', () => {
          draftTargetValue = targetInput.value;
        });
      }
      if (currentInput) {
        currentInput.addEventListener('input', () => {
          draftCurrentValue = currentInput.value;
        });
      }
      return;
    }

    if (selectedType === 'checklist') {
      dynamicContainer.innerHTML = `
        <div class="form-group">
          <label class="form-label" for="goal-subtask-input">Sub-tareas / Pasos</label>
          <div class="goal-subtask-input-row">
            <input
              type="text"
              id="goal-subtask-input"
              class="form-input"
              placeholder="Ej. Investigar modelos, Abrir cuenta..."
              maxlength="80"
              autocomplete="off"
            />
            <button type="button" id="goal-add-subtask-btn" class="btn btn-secondary">
              Añadir
            </button>
          </div>
          <ul id="goal-subtasks-draft-list" class="goal-subtasks-draft-list"></ul>
        </div>
      `;

      renderSubTasksList();

      const addSubTaskBtn = document.getElementById('goal-add-subtask-btn');
      const subTaskInput = document.getElementById('goal-subtask-input');
      const listEl = document.getElementById('goal-subtasks-draft-list');

      if (addSubTaskBtn) {
        addSubTaskBtn.addEventListener('click', addDraftSubTaskFromInput);
      }

      if (subTaskInput) {
        subTaskInput.addEventListener('keydown', (event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            addDraftSubTaskFromInput();
          }
        });
      }

      if (listEl) {
        listEl.addEventListener('click', (event) => {
          const removeBtn = event.target.closest('[data-remove-index]');
          if (!removeBtn) return;

          const idx = Number(removeBtn.dataset.removeIndex);
          if (Number.isInteger(idx) && idx >= 0 && idx < draftSubTasks.length) {
            draftSubTasks.splice(idx, 1);
            renderSubTasksList();
          }
        });
      }
      return;
    }

    // Tipo 'simple': sin campos extra
    dynamicContainer.innerHTML = '';
  };

  renderDynamicFields(currentType);

  if (typeSelect) {
    typeSelect.addEventListener('change', () => {
      renderDynamicFields(typeSelect.value);
    });
  }

  if (closeBtn) closeBtn.addEventListener('click', closeGoalModal);
  if (cancelBtn) cancelBtn.addEventListener('click', closeGoalModal);
  if (overlay) {
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) {
        closeGoalModal();
      }
    });
  }
  document.addEventListener('keydown', handleGoalModalEscape);

  if (isEditMode) {
    const deleteBtn = document.getElementById('goal-modal-delete-btn');
    if (deleteBtn) {
      deleteBtn.addEventListener('click', () => {
        openDeleteGoalConfirmModal(goalToEdit.id);
      });
    }
  }

  if (form) {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();

      const title = titleInput ? titleInput.value.trim() : '';
      const type = typeSelect ? typeSelect.value : 'simple';

      if (!title) return;

      let targetValue = 0;
      let currentValue = 0;
      let subTasks = [];
      let isCompleted = isEditMode ? Boolean(goalToEdit.isCompleted) : false;

      if (type === 'numeric') {
        const targetInput = document.getElementById('goal-target-input');
        const currentInput = document.getElementById('goal-current-input');
        targetValue = Number(targetInput ? targetInput.value : 0);
        currentValue = isEditMode
          ? Math.max(0, Number(currentInput ? currentInput.value : 0) || 0)
          : 0;

        if (!Number.isFinite(targetValue) || targetValue <= 0) {
          if (targetInput) targetInput.focus();
          return;
        }
        isCompleted = currentValue >= targetValue;
      } else if (type === 'checklist') {
        // Si el usuario dejó texto escrito sin pulsar "Añadir", lo incluimos automáticamente
        const pendingInput = document.getElementById('goal-subtask-input');
        if (pendingInput && pendingInput.value.trim()) {
          draftSubTasks.push({
            id: generateUUID(),
            title: pendingInput.value.trim(),
            completed: false
          });
        }

        subTasks = draftSubTasks.filter((st) => st.title.trim() !== '');
        if (subTasks.length === 0) {
          alert('Agrega al menos una sub-tarea para crear una meta tipo Checklist.');
          if (pendingInput) pendingInput.focus();
          return;
        }
        isCompleted = subTasks.every((st) => st.completed === true);
      } else {
        // 'simple'
        targetValue = 0;
        currentValue = 0;
        subTasks = [];
        isCompleted = isEditMode ? Boolean(goalToEdit.isCompleted) : false;
      }

      const goalPayload = {
        id: isEditMode ? goalToEdit.id : generateUUID(),
        title,
        type,
        targetValue,
        currentValue,
        subTasks,
        isCompleted,
        createdAt: isEditMode && goalToEdit.createdAt ? goalToEdit.createdAt : getTodayString()
      };

      try {
        const wasComplete = isEditMode && calculateGoalProgress(goalToEdit) === 100;

        if (isEditMode) {
          await updateGoal(goalPayload);
        } else {
          await addGoal(goalPayload);
        }

        closeGoalModal();
        if (!wasComplete && calculateGoalProgress(goalPayload) === 100) {
          triggerCelebration('META COMPLETADA');
        }
        await renderGoalsView();
      } catch (error) {
        console.error('[Tracky GoalsModal] Error al guardar la meta:', error);
      }
    });
  }
}
