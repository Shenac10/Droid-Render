/**
 * Lógica de `HUDHealthBar` (osu!droid) como función pura del instante de beatmap, para que el render offline sea
 * determinista (no depende de los fps ni de haber visto los fotogramas anteriores).
 *
 * Fuente: `com.osudroid.ui.v2.hud.elements.HUDHealthBar`.
 *  - `onGameplayUpdate`: el borrado del relleno (`fillClear.width`) persigue `(1 - hp)·ancho` con
 *    `Interpolation.floatAt(dt.coerceIn(0, 0.2), actual, objetivo, 0, 0.2, OutQuint)` en CADA tick. Aquí se simula esa
 *    recurrencia a 60 Hz sobre la ventana final (converge en <0,5 s), así el resultado solo depende de `t`.
 *  - «bulge» del marcador: escala 1,4 → 1 en 0,2 s (`Easing.Out`, tomado como OutQuad) cuando el HP sube o hay un golpe.
 *  - «explode» (`flash`): en cada `onNoteHit`, escala 1 → 2 (épico, hp ≥ 0,5) o 1,6 en 0,12 s y alfa 1 → 0, lineal.
 *  - Color del relleno/marcador (estilo nuevo): negro→rojo bajo 0,2; blanco→negro entre 0,2 y 0,5; blanco desde 0,5.
 *  - Durante un descanso (`onBreakStateChange`) se ocultan todos los hijos, fondo incluido.
 */
import { hpAt, type StatTimeline } from '../replay/gameplayStats';

export const EPIC_CUTOFF = 0.5;
const FRAME_SECONDS = 1 / 60;
const SMOOTH_SECONDS = 0.2;
const SMOOTH_TICKS = 30;
const BULGE_SECONDS = 0.2;
const EXPLODE_SECONDS = 0.12;

const outQuint = (x: number): number => 1 - (1 - Math.min(1, Math.max(0, x))) ** 5;
const outQuad = (x: number): number => { const c = Math.min(1, Math.max(0, x)); return 1 - (1 - c) * (1 - c); };

export interface HealthBarState {
  /** false durante un descanso: no se dibuja nada. */
  visible: boolean;
  /** HP instantáneo (`stat.hp`). */
  hp: number;
  /** Fracción del relleno visible tras el suavizado (1 = lleno). */
  fill: number;
  /** Escala del marcador (1 → 1,4 al subir el HP). */
  bulge: number;
  /** Destello del marcador al golpear una nota, o null si no hay. */
  explode: { scale: number; alpha: number; epic: boolean } | null;
  /** Tinte del relleno y el marcador (estilo nuevo), canales 0..1. */
  tint: { r: number; gb: number };
  /** El marcador usa mezcla aditiva (`hp >= EPIC_CUTOFF` en el estilo nuevo). */
  markerAdditive: boolean;
}

/** Último índice con `key(arr[i]) <= t`, o -1. `arr` debe estar ordenado. */
function lastAtOrBefore<T>(arr: readonly T[], t: number, key: (v: T) => number): number {
  let lo = 0, hi = arr.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (key(arr[mid]!) <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}

/** Fracción de relleno mostrada en `t` (suavizado OutQuint por tick de 60 Hz, en tiempo real = beatmap / `rate`). */
export function smoothedFill(tl: StatTimeline, t: number, rate: number): number {
  const stepMs = FRAME_SECONDS * 1000 * rate;
  const k = outQuint(Math.min(FRAME_SECONDS, SMOOTH_SECONDS) / SMOOTH_SECONDS);
  let cleared = 1 - hpAt(tl, t - stepMs * SMOOTH_TICKS);
  for (let i = SMOOTH_TICKS - 1; i >= 0; i--) {
    const target = 1 - hpAt(tl, t - stepMs * i);
    cleared += (target - cleared) * k;
  }
  return Math.min(1, Math.max(0, 1 - cleared));
}

export function fillTint(hp: number): { r: number; gb: number } {
  // Negro → rojo bajo 0,2; blanco → negro entre 0,2 y 0,5 (tal cual `applyFillColor`); blanco desde 0,5.
  if (hp < 0.2) return { r: (0.2 - hp) / 0.2, gb: 0 };
  if (hp < EPIC_CUTOFF) { const r = 1 - (EPIC_CUTOFF - hp) / EPIC_CUTOFF; return { r, gb: r }; }
  return { r: 1, gb: 1 };
}

export function healthBarState(
  tl: StatTimeline,
  t: number,
  rate: number,
  breaks: readonly { start: number; end: number }[],
): HealthBarState {
  const visible = !breaks.some((b) => t >= b.start && t < b.end);
  const hp = hpAt(tl, t);
  const realSeconds = (ms: number): number => ms / (1000 * rate);

  // Bulge: último instante en que el HP subió o hubo un golpe.
  let lastPulse = -Infinity;
  const g = lastAtOrBefore(tl.hpGainTimes, t, (v) => v);
  if (g >= 0) lastPulse = Math.max(lastPulse, tl.hpGainTimes[g]!);
  const h = lastAtOrBefore(tl.noteHits, t, (v) => v.time);
  if (h >= 0) lastPulse = Math.max(lastPulse, tl.noteHits[h]!.time);
  const pulseAge = realSeconds(t - lastPulse);
  const bulge = pulseAge >= 0 && pulseAge < BULGE_SECONDS ? 1.4 + (1 - 1.4) * outQuad(pulseAge / BULGE_SECONDS) : 1;

  let explode: HealthBarState['explode'] = null;
  if (h >= 0) {
    const hit = tl.noteHits[h]!;
    const p = realSeconds(t - hit.time) / EXPLODE_SECONDS;
    if (p >= 0 && p < 1) {
      const epic = hit.hp >= EPIC_CUTOFF;
      explode = { scale: 1 + ((epic ? 2 : 1.6) - 1) * p, alpha: 1 - p, epic };
    }
  }

  return { visible, hp, fill: smoothedFill(tl, t, rate), bulge, explode, tint: fillTint(hp), markerAdditive: hp >= EPIC_CUTOFF };
}
