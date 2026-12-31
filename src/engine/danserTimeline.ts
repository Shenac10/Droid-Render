/**
 * Línea de tiempo de danser-go (GPL-3.0): app/states/player.go, bmath/dimglider.go y common/background.go, con los
 * valores por defecto de settings/playfield.go. Funciones puras del tiempo de beatmap (ms).
 * Sin portar: analizador de espectro del logo ni su reacción al volumen de la música.
 */
const LEAD_IN_MS = 0; // danser usa 5 s de LeadInTime; aquí se quita el negro inicial
const LEAD_IN_HOLD_MS = 2000; // LeadInHold
export const WARNING_MS = 5000; // SeizureWarning.Duration
const WARNING_FADE_MS = 500;
export const FADE_OUT_MS = 5000; // FadeOutTime
const BREAK_DIM = 0.5; // Background.Dim.Breaks (Dim.Intro = 0)
// ScoreOverlay: con resultados el juego sigue 1 s más, se funde en 0,25 s y el panel entra y sale en 0,5 s.
const RESULTS_EXTRA_MS = 1000;
const RESULTS_GAME_FADE_MS = 250;
export const RESULTS_FADE_MS = 500;
const RESULTS_TAIL_MS = 100;
export const PARALLAX_AMOUNT = 0.1;
const PARALLAX_SPEED = 0.5;

export interface Window { start: number; end: number }

export interface Timeline {
  startMs: number;
  endMs: number;
  /** Instante en que termina la intro y empieza el atenuado normal. */
  beatmapStart: number;
  /** Último objeto + ventana de 50 (+1 s con resultados): empieza el fundido final del juego. */
  beatmapEnd: number;
  /** Fin del fundido del juego. */
  fadeEnd: number;
  /** Pantalla de resultados (tiempos en ms de beatmap; danser los cuenta en tiempo real) o null. */
  results: { at: number; fadeInEnd: number; fadeOutAt: number; fadeOutEnd: number } | null;
  /** Aparición del HUD y del fondo. */
  introAt: number;
  /** Aviso de epilepsia (antes de la intro) o null. */
  warning: Window | null;
  breaks: readonly { start: number; end: number }[];
  speed: number;
  /** Instante en que empiezan las tarjetas cpol, o null. */
  cardsAt: number | null;
}

export function danserTimeline(input: {
  firstTime: number; lastEndTime: number; preempt: number; hit50: number; rate: number;
  breaks: readonly { start: number; end: number }[];
  /** Duración de la pantalla de resultados en segundos; 0 u omitido = sin ella. */
  resultsSeconds?: number;
  /** Empieza justo antes del primer objeto (`skip` de o!rdr). */
  skipIntro?: boolean;
  /** Aviso de epilepsia antes de la intro (`Playfield.SeizureWarning`). */
  warning?: boolean;
  /** `LeadInTime` y `LeadInHold` de danser, en ms reales. */
  leadInMs?: number;
  holdMs?: number;
  /** Duración en ms reales de las tarjetas previas; el video empieza lo bastante antes para que quepan. */
  cardsMs?: number;
}): Timeline {
  // Antes de que suene la canción danser cuenta en tiempo real: en ms de beatmap se multiplica por la velocidad.
  const normalIntro = -input.preempt - (input.holdMs ?? LEAD_IN_HOLD_MS) * input.rate;
  const introAt = input.skipIntro ? Math.max(normalIntro, input.firstTime - input.preempt - 1000 * input.rate) : normalIntro;
  const hold = Math.max(0, input.resultsSeconds ?? 0) * 1000;
  const beatmapEnd = input.lastEndTime + input.hit50 + (hold > 0 ? RESULTS_EXTRA_MS : 0);
  const fadeEnd = beatmapEnd + (hold > 0 ? RESULTS_GAME_FADE_MS : FADE_OUT_MS);
  // `resultsFade` va con `normalTime` (tiempo real): en ms de beatmap se multiplica por la velocidad.
  const real = (ms: number): number => fadeEnd + ms * input.rate;
  const results = hold > 0 ? {
    at: fadeEnd,
    fadeInEnd: real(RESULTS_FADE_MS),
    fadeOutAt: real(hold + RESULTS_FADE_MS),
    fadeOutEnd: real(hold + 2 * RESULTS_FADE_MS),
  } : null;
  // Las tarjetas caben enteras antes del primer objeto; el aviso de epilepsia va antes que ellas.
  const cardsAt = input.cardsMs ? Math.min(introAt - 500, input.firstTime - input.preempt - input.cardsMs * input.rate) : null;
  const warning = input.warning ? warningWindow(cardsAt ?? introAt, input.rate) : null;
  // Sin negro inicial: el vídeo arranca en el aviso o, sin él, en el fundido de entrada del fondo.
  const lead = input.skipIntro ? 0 : (input.leadInMs ?? LEAD_IN_MS) * input.rate;
  return {
    startMs: (warning?.start ?? cardsAt ?? introAt - 500) - lead,
    cardsAt,
    warning,
    endMs: results ? real(hold + 2 * RESULTS_FADE_MS + RESULTS_TAIL_MS) : fadeEnd,
    fadeEnd,
    results,
    beatmapStart: input.firstTime - input.preempt,
    beatmapEnd,
    introAt,
    breaks: input.breaks.filter((b) => b.end - b.start >= 1000 * input.rate),
    speed: input.rate,
  };
}

interface Step { start: number; end: number; to: number }

const outQuad = (t: number): number => t * (2 - t);

/** Como `Glider`: cada evento parte del valor que hubiera al empezar. */
function glide(t: number, initial: number, steps: Step[]): number {
  const sorted = [...steps].sort((a, b) => a.start - b.start);
  let value = initial;
  for (let i = 0; i < sorted.length; i++) {
    const step = sorted[i]!;
    if (t < step.start) break;
    const until = Math.min(t, sorted[i + 1]?.start ?? t);
    const u = step.end > step.start ? Math.min(1, Math.max(0, (until - step.start) / (step.end - step.start))) : 1;
    value += (step.to - value) * outQuad(u);
  }
  return value;
}

/** Brillo del fondo (1 − dim). `dim` es el atenuado durante el juego (danser: 0,95). */
export function backgroundAlpha(tl: Timeline, t: number, dim: number, introDim = 0, breakDim = BREAK_DIM, fadeOutAtEnd = true): number {
  const normal = 1 - dim;
  return glide(t, 0, [
    { start: tl.introAt - 500, end: tl.introAt, to: 1 - introDim },
    { start: tl.beatmapStart, end: tl.beatmapStart + 1000, to: normal },
    ...tl.breaks.flatMap((b) => [
      { start: b.start, end: b.start + 1000 * tl.speed, to: 1 - breakDim },
      { start: b.end, end: b.end + 1000 * tl.speed, to: normal },
    ]),
    ...(fadeOutAtEnd ? [{ start: tl.beatmapEnd, end: tl.fadeEnd, to: 0 }] : []),
  ]);
}

/** Ventana del aviso de epilepsia que termina en `end` (ms de beatmap). */
export function warningWindow(end: number, rate: number): Window {
  return { start: end - WARNING_MS * rate, end };
}

/** Opacidad del aviso: entra y sale en 0,5 s reales (`epiGlider`). */
export function warningAlpha(w: Window, t: number, rate: number): number {
  const fade = WARNING_FADE_MS * rate;
  return Math.max(0, Math.min(1, (t - w.start) / fade, (w.end - t) / fade));
}

/** Logo (`fxGlider` con Logo.Dim por defecto): visible en la intro y se va en 1 s cuando empieza el juego. */
export function logoAlpha(tl: Timeline, t: number): number {
  return glide(t, 0, [
    { start: tl.introAt - 500, end: tl.introAt, to: 1 },
    { start: tl.beatmapStart, end: tl.beatmapStart + 1000, to: 0 },
  ]);
}

/** Con el logo en la intro, HUD y cursor no salen hasta que empieza el juego (1 s de fundido). */
export function gameAlpha(tl: Timeline, t: number): number {
  return glide(t, 0, [{ start: tl.beatmapStart, end: tl.beatmapStart + 1000, to: 1 }]);
}

export function hudAlpha(tl: Timeline, t: number, fadeOutAtEnd = true): number {
  return glide(t, 0, [{ start: tl.introAt - 500, end: tl.introAt, to: 1 }, ...(fadeOutAtEnd ? [{ start: tl.beatmapEnd, end: tl.fadeEnd, to: 0 }] : [])]);
}

export function cursorAlpha(tl: Timeline, t: number, fadeOutAtEnd = true): number {
  return glide(t, 0, [
    { start: tl.introAt - 750, end: tl.introAt - 250, to: 1 },
    ...(fadeOutAtEnd ? [{ start: tl.beatmapEnd, end: tl.fadeEnd, to: 0 }] : []),
  ]);
}

/** Opacidad de la pantalla de resultados (lineal, como `resultsFade`). */
export function resultsAlpha(tl: Timeline, t: number): number {
  const r = tl.results;
  if (!r || t <= r.at) return 0;
  if (t < r.fadeInEnd) return (t - r.at) / (r.fadeInEnd - r.at);
  if (t <= r.fadeOutAt) return 1;
  return Math.max(0, 1 - (t - r.fadeOutAt) / (r.fadeOutEnd - r.fadeOutAt));
}

/**
 * Desplazamiento del fondo en fracciones de media pantalla. `cursorAt` devuelve la posición media normalizada a [-1, 1].
 * Se integra desde 1,5 s antes para que el resultado no dependa de los fps.
 */
export function parallaxOffset(t: number, cursorAt: (time: number) => { x: number; y: number }): { x: number; y: number } {
  const step = 1000 / 60;
  const keep = (1 - PARALLAX_SPEED) ** (step / 100);
  let x = 0, y = 0;
  for (let time = t - 90 * step; time <= t + 1e-6; time += step) {
    const p = cursorAt(time);
    x = Math.max(-1, Math.min(1, p.x)) * PARALLAX_AMOUNT * (1 - keep) + x * keep;
    y = Math.max(-1, Math.min(1, p.y)) * PARALLAX_AMOUNT * (1 - keep) + y * keep;
  }
  return { x, y };
}
