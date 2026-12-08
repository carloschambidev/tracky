/**
 * js/ui/confetti.js
 * Efecto de gamificación y recompensa visual al completar todos los hábitos del día
 * o al alcanzar el 100% de una Meta Global.
 * Lanza confeti dorado desde ambos laterales de la pantalla y muestra un banner
 * animado con mensaje dinámico durante 3 segundos.
 */

import confetti from '../lib/confetti.js';

// Paleta de tonos dorados/amarillos para el confeti de celebración
const GOLD_PALETTE = ['#fbbf24', '#f59e0b', '#fde047', '#eab308', '#fef08a'];

/**
 * Lanza confeti dorado desde los bordes izquierdo (x: 0) y derecho (x: 1)
 * y muestra un mensaje flotante en el centro de la pantalla.
 *
 * @param {string} [message='DÍA COMPLETADO'] - Texto a mostrar en el banner de celebración.
 */
export function triggerCelebration(message = 'DÍA COMPLETADO') {
  // 1. Disparo de confeti dorado desde ambos laterales (x: 0 y x: 1)
  if (typeof confetti === 'function') {
    const shootSideConfetti = (particleCount, spread, startVelocity) => {
      // Cañón lateral izquierdo
      confetti({
        particleCount,
        angle: 60,
        spread,
        startVelocity,
        origin: { x: 0, y: 0.65 },
        colors: GOLD_PALETTE,
        zIndex: 250
      });

      // Cañón lateral derecho
      confetti({
        particleCount,
        angle: 120,
        spread,
        startVelocity,
        origin: { x: 1, y: 0.65 },
        colors: GOLD_PALETTE,
        zIndex: 250
      });
    };

    // Ráfaga inicial y segunda ráfaga corta para mayor impacto visual
    shootSideConfetti(45, 60, 55);
    setTimeout(() => shootSideConfetti(35, 75, 45), 220);
  }

  // 2. Creación dinámica del banner de celebración en el DOM
  const existingBanner = document.getElementById('tracky-celebration-banner');
  if (existingBanner) {
    existingBanner.remove();
  }

  const celebrationEl = document.createElement('div');
  celebrationEl.id = 'tracky-celebration-banner';
  celebrationEl.className = 'celebration-banner';
  celebrationEl.setAttribute('role', 'status');
  celebrationEl.setAttribute('aria-live', 'polite');
  celebrationEl.textContent = message;

  document.body.appendChild(celebrationEl);

  // 3. Eliminamos el elemento del DOM automáticamente tras 3 segundos (3000 ms)
  setTimeout(() => {
    celebrationEl.remove();
  }, 3000);
}

export default triggerCelebration;
