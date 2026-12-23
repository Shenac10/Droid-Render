import type { Slider } from '../beatmap/types';

export interface SliderTickPosition {
  /** Progreso espacial del tick sobre el camino, siempre entre 0 y 1. */
  progress: number;
  /** Índice de la pasada a la que pertenece el tick. */
  spanIndex: number;
  /** Tiempo transcurrido dentro de esa pasada. */
  spanProgress: number;
}

/**
 * Convierte el instante absoluto de un tick en su posición sobre el slider.
 * osu!droid invierte el orden espacial de los ticks en cada pasada impar:
 * el tick sigue el movimiento de la bola, no el sentido fijo del camino.
 */
export function sliderTickPosition(slider: Pick<Slider, 'time' | 'slideDuration' | 'slides'>, tickTime: number): SliderTickPosition | null {
  if (!Number.isFinite(tickTime) || !Number.isFinite(slider.time) || !Number.isFinite(slider.slideDuration) || slider.slideDuration <= 0 || slider.slides < 1) return null;
  const elapsed = tickTime - slider.time;
  if (elapsed < 0 || elapsed > slider.slideDuration * slider.slides) return null;
  const spanIndex = Math.min(slider.slides - 1, Math.floor(elapsed / slider.slideDuration));
  const spanProgress = Math.max(0, Math.min(1, (elapsed - spanIndex * slider.slideDuration) / slider.slideDuration));
  return {
    progress: spanIndex % 2 === 0 ? spanProgress : 1 - spanProgress,
    spanIndex,
    spanProgress,
  };
}
