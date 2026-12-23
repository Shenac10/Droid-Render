/** Margen (osu!píxeles) para que el cursor entero quede dentro de la pantalla. */
const CURSOR_MARGIN = 12;
const MIN_ZOOM = 0.7;

/**
 * Cuánto hay que alejar el campo (512×384, centrado) para que se vean todos los toques.
 * `reach` es la mayor distancia de un toque al centro; 1 = no hace falta alejar.
 */
export function fieldZoom(reach: { x: number; y: number }, fieldScale: number, viewW: number, viewH: number): number {
  const fit = Math.min(
    viewW / 2 / ((reach.x + CURSOR_MARGIN) * fieldScale),
    viewH / 2 / ((reach.y + CURSOR_MARGIN) * fieldScale),
  );
  return Math.max(MIN_ZOOM, Math.min(1, fit));
}
