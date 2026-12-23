/**
 * Ventanas de hit de osu!droid (ms, a cada lado). Fórmulas de `DroidHitWindow`
 * de osu-droid-module (Rian8337) y contrastadas con el replay real: con OD 10 los
 * círculos 300 llegan a ±49, los 100 a ±98 y los 50 a +137 (todo dentro de ±50/±100/±200).
 * Los mods de velocidad NO cambian la ventana (siempre en tiempo de beatmap).
 */
export interface HitWindows {
  h300: number;
  h100: number;
  h50: number;
}

export function droidHitWindows(od: number, precise = false): HitWindows {
  return precise
    ? { h300: 55 + 6 * (5 - od), h100: 120 + 8 * (5 - od), h50: 180 + 10 * (5 - od) }
    : { h300: 75 + 5 * (5 - od), h100: 150 + 10 * (5 - od), h50: 250 + 10 * (5 - od) };
}

/** `accuracyMs` guardado cuando un círculo se toca demasiado tarde (miss). */
export const CIRCLE_LATE_MISS_MS = 10000;

/** `accuracyMs` guardado en un slider cuya cabeza no se golpeó: floor(ventana 50) + 13. */
export function sliderHeadMissMs(w: HitWindows): number {
  return Math.floor(w.h50) + 13;
}
