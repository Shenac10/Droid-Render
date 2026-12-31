/**
 * Progreso de un spinner como en `GameplaySpinner.update` de osu!droid: cada actualización suma
 * `sin(Δángulo) / 4` vueltas. Se muestrea a 60 actualizaciones por segundo.
 */
export const SPINNER_STEP_MS = 1000 / 60;

/** `GameScene`: vueltas necesarias = (2 + 2·OD/10) por segundo de spinner. */
export function neededRotations(od: number, durationMs: number): number {
  return durationMs < 50 ? 0.1 : (2 + (2 * od) / 10) * (durationMs / 1000);
}

/** Fracción completada (puede pasar de 1) en cada paso desde `start` hasta `end`. */
export function spinnerProgress(start: number, end: number, needed: number, angleAt: (t: number) => number | null): number[] {
  const out: number[] = [];
  let previous: number | null = null;
  let rotations = 0;
  let full = 0;
  for (let i = 0; start + i * SPINNER_STEP_MS <= end; i++) {
    const angle = angleAt(start + i * SPINNER_STEP_MS);
    if (angle !== null && previous !== null) {
      rotations += Math.sin(angle - previous) / 4;
      if (Math.abs(rotations) > 1) {
        rotations -= Math.sign(rotations);
        full++;
      }
    }
    previous = angle;
    out.push((Math.abs(rotations) + full) / needed);
  }
  return out;
}

/** Giro acumulado (radianes) en cada paso; levantar el dedo no lo reinicia. */
export function spinnerTurns(start: number, end: number, angleAt: (t: number) => number | null): number[] {
  const out: number[] = [];
  let previous: number | null = null;
  let total = 0;
  for (let i = 0; start + i * SPINNER_STEP_MS <= end; i++) {
    const angle = angleAt(start + i * SPINNER_STEP_MS);
    if (angle !== null && previous !== null) total += Math.atan2(Math.sin(angle - previous), Math.cos(angle - previous));
    previous = angle;
    out.push(total);
  }
  return out;
}

/** Valor interpolado de una serie por pasos, `elapsed` ms después del inicio; 0 antes. */
export function sampleSteps(steps: readonly number[], elapsed: number): number {
  if (elapsed <= 0 || !steps.length) return 0;
  const at = elapsed / SPINNER_STEP_MS;
  const i = Math.floor(at);
  if (i >= steps.length - 1) return steps[steps.length - 1]!;
  return steps[i]! + (steps[i + 1]! - steps[i]!) * (at - i);
}
