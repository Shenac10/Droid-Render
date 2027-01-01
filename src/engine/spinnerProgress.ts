/**
 * Giro de un spinner como en osu! (PC): cuenta el ángulo realmente recorrido. Las vueltas necesarias
 * son las de osu!droid, que es quien juzgó el replay. Se muestrea a 60 actualizaciones por segundo.
 */
export const SPINNER_STEP_MS = 1000 / 60;
/** osu!stable limita el giro a 477 RPM. */
const MAX_STEP = (477 / 60) * Math.PI * 2 * (SPINNER_STEP_MS / 1000);

/** `GameScene`: vueltas necesarias = (2 + 2·OD/10) por segundo de spinner. */
export function neededRotations(od: number, durationMs: number): number {
  return durationMs < 50 ? 0.1 : (2 + (2 * od) / 10) * (durationMs / 1000);
}

function steps(start: number, end: number, angleAt: (t: number) => number | null, add: (delta: number) => number): number[] {
  const out: number[] = [];
  let previous: number | null = null;
  let total = 0;
  for (let i = 0; start + i * SPINNER_STEP_MS <= end; i++) {
    const angle = angleAt(start + i * SPINNER_STEP_MS);
    if (angle !== null && previous !== null) {
      const delta = Math.atan2(Math.sin(angle - previous), Math.cos(angle - previous));
      total += add(Math.max(-MAX_STEP, Math.min(MAX_STEP, delta)));
    }
    previous = angle;
    out.push(total);
  }
  return out;
}

/** Giro acumulado con signo (radianes); levantar el dedo no lo reinicia. Es el que mueve el disco. */
export function spinnerTurns(start: number, end: number, angleAt: (t: number) => number | null): number[] {
  return steps(start, end, angleAt, (d) => d);
}

/**
 * Fracción completada (puede pasar de 1) en cada paso. `complete` es el veredicto del replay: con un 300
 * la barra siempre llega al 100 %; sin él, nunca. `undefined` = sin replay.
 */
export function spinnerProgress(start: number, end: number, needed: number, angleAt: (t: number) => number | null, complete?: boolean): number[] {
  const out = steps(start, end, angleAt, Math.abs).map((a) => a / (Math.PI * 2) / needed);
  const last = out[out.length - 1] ?? 0;
  if (complete === true && last < 1) {
    return last > 0 ? out.map((p) => p / last) : out.map((_, i) => (i + 1) / out.length);
  }
  if (complete === false) return out.map((p) => Math.min(p, 0.99));
  return out;
}

/** Instantes (ms) de cada vuelta extra tras completar: cada una es un bonus de 1000. */
export function spinnerBonusTimes(start: number, progress: readonly number[], needed: number): number[] {
  const out: number[] = [];
  progress.forEach((p, i) => {
    while ((p - 1) * needed >= out.length + 1) out.push(start + i * SPINNER_STEP_MS);
  });
  return out;
}

/** Ángulo respecto al centro del dedo (o cursor) que está tocando; null si no toca nada. */
export function spinnerAngle(t: number, fingers: { activeAt(t: number): { x: number; y: number }[] } | null, track: { cursorAt(t: number): { x: number; y: number; down: boolean } } | null): number | null {
  const finger = fingers?.activeAt(t)[0];
  if (finger) return Math.atan2(finger.y - 192, finger.x - 256);
  const cursor = track?.cursorAt(t);
  return cursor?.down ? Math.atan2(cursor.y - 192, cursor.x - 256) : null;
}

/** Valor interpolado de una serie por pasos, `elapsed` ms después del inicio; 0 antes. */
export function sampleSteps(steps: readonly number[], elapsed: number): number {
  if (elapsed <= 0 || !steps.length) return 0;
  const at = elapsed / SPINNER_STEP_MS;
  const i = Math.floor(at);
  if (i >= steps.length - 1) return steps[steps.length - 1]!;
  return steps[i]! + (steps[i + 1]! - steps[i]!) * (at - i);
}
