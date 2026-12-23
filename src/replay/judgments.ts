import type { Beatmap, Slider } from '../beatmap/types';
import type { HitGrade, OdrReplay } from './odr';
import { sliderHeadHit } from './legacy';
import { CIRCLE_LATE_MISS_MS, droidHitWindows, type HitWindows } from './hitwindow';

export type JudgmentEventKind = 'object' | 'sliderTick' | 'sliderRepeat' | 'sliderEnd';

export interface JudgmentEvent {
  /** Identificador único del evento (un slider puede generar varios). */
  id: number;
  /** Índice del objeto padre en el beatmap. */
  index: number;
  /** Instante (ms de beatmap) en que ocurre el evento. */
  time: number;
  /** Los eventos internos del slider no cuentan como un juicio de precisión. */
  kind: JudgmentEventKind;
  affectsAccuracy: boolean;
  /** Índice del borde del slider (1..slides), solo en repeat/end. */
  edgeIndex?: number;
  grade: Exclude<HitGrade, 'unknown'>;
  /** Solo en el objeto de un slider: si la cabeza se golpeó. */
  headHit?: boolean;
  /** Instante (ventana de 100) desde el que un objeto sin golpear empieza a desvanecerse. */
  missFadeFrom?: number;
  x: number;
  y: number;
  /** Desfase real de círculo en ms; null cuando no puede inferirse con seguridad. */
  errorMs: number | null;
  /** Estado acumulado DESPUÉS de este evento. */
  combo: number;
  accuracy: number;
  n300: number;
  n100: number;
  n50: number;
  misses: number;
  /**
   * Puntuación acumulada DESPUÉS de este evento. No es el valor nativo de osu!droid (el replay solo guarda el total final):
   * sigue la forma de la puntuación V1 (valor del golpe + bonus por combo; ticks 10, cabeza/repetición/final de slider 30)
   * y se calibra para que el último evento coincida exactamente con `replay.stats.score`.
   */
  score: number;
}

type RawEvent = Omit<JudgmentEvent, 'combo' | 'accuracy' | 'n300' | 'n100' | 'n50' | 'misses' | 'score'>;

/**
 * El .odr de osu!droid guarda un resultado de cabeza por objeto y, para sliders,
 * un BitSet independiente para sus eventos internos. En la versión 9, el tickset
 * sigue el orden cronológico de los hitobjects anidados (ticks, reversas y final);
 * la cabeza no está dentro del tickset.
 */
function sliderNestedEvents(slider: Slider, bits: boolean[]): Omit<RawEvent, 'id' | 'index'>[] {
  // The official osu-droid module builds tick/repeat/tail children and sorts
  // nestedHitObjects by startTime before serializing or scoring them.
  const nested: { time: number; kind: 'sliderTick' | 'sliderRepeat' | 'sliderEnd'; edgeIndex?: number }[] = [
    ...slider.tickTimes.map((time) => ({ time, kind: 'sliderTick' as const })),
    ...slider.repeatTimes.map((time, i) => ({ time, kind: 'sliderRepeat' as const, edgeIndex: i + 1 })),
    { time: slider.endTime, kind: 'sliderEnd' as const, edgeIndex: slider.slides },
  ].sort((a, b) => a.time - b.time);
  return nested.map((event, i) => ({
    ...event,
    // Java BitSet.toByteArray() omits trailing zero bytes; a missing bit is a miss.
    grade: bits[i] === true ? 'h300' : 'miss',
    affectsAccuracy: false,
    x: slider.pos.x,
    y: slider.pos.y,
    errorMs: null,
  }));
}

/**
 * Línea de tiempo de gameplay a partir del replay:
 * - Círculos y cabezas de slider: `time + accuracyMs`; el centinela de miss se
 *   coloca al final de la ventana de 50.
 * - Spinner: el resultado se presenta al finalizar su duración.
 * - Slider: tickset aporta reversas, final y ticks como eventos de combo separados.
 * - Precisión: solo se actualiza en el resultado principal de cada objeto, nunca
 *   con los ticks/repeticiones/finales. Así se conserva la precisión del replay.
 */
export function buildJudgments(map: Beatmap, replay: OdrReplay, precise: boolean | HitWindows = false): JudgmentEvent[] {
  const w = typeof precise === 'boolean' ? droidHitWindows(map.difficulty.od, precise) : precise;
  const raw: RawEvent[] = [];
  let nextId = 0;

  map.hitObjects.forEach((o, i) => {
    const r = replay.objects[i];
    if (!r || r.grade === 'unknown') return;

    const isSpinner = o.kind === 'spinner';
    const isMiss = r.grade === 'miss' || r.accuracyMs === CIRCLE_LATE_MISS_MS;
    const time = isSpinner ? o.endTime : isMiss ? o.time + w.h50 : o.time + r.accuracyMs;
    const errorMs = o.kind === 'circle' && !isMiss ? r.accuracyMs : null;
    raw.push({
      id: nextId++, index: i, time, kind: 'object', affectsAccuracy: true,
      grade: r.grade, x: o.pos.x, y: o.pos.y, errorMs,
      missFadeFrom: o.time + w.h100,
      ...(o.kind === 'slider' ? { headHit: !isMiss && (r.grade === 'h300' || sliderHeadHit(replay.version, r.accuracyMs, w.h50, o.endTime - o.time)) } : {}),
    });

    if (o.kind === 'slider') {
      // Even an empty tickset is meaningful: Java's BitSet omits all-zero bytes.
      for (const nested of sliderNestedEvents(o, r.tickset)) {
        raw.push({ id: nextId++, index: i, ...nested });
      }
    }
  });

  // Stable ordering preserves endpoint/tick order when multiple events share a time.
  raw.sort((a, b) => a.time - b.time || a.id - b.id);

  let combo = 0;
  let n300 = 0;
  let n100 = 0;
  let n50 = 0;
  let misses = 0;
  let accuracy = 1;
  // Puntuación: base plana + bonus de combo, separados para poder calibrar el multiplicador con el total real.
  let flat = 0;
  let bonus = 0;
  const flatAcc: number[] = [];
  const bonusAcc: number[] = [];
  const events = raw.map((e) => {
    if (e.affectsAccuracy) {
      // A missed head/object breaks combo. A missed slider nested event simply
      // contributes no combo; it does not reset the player's current combo.
      const value = e.grade === 'h300' ? 300 : e.grade === 'h100' ? 100 : e.grade === 'h50' ? 50 : 0;
      const isSlider = map.hitObjects[e.index]?.kind === 'slider';
      if (e.grade === 'miss') combo = 0;
      else {
        if (isSlider) flat += 30; // cabeza del slider
        else { flat += value; bonus += (value * combo) / 25; } // combo previo al golpe
        combo++;
      }
      if (isSlider) bonus += (value * Math.max(0, combo - 1)) / 25;
      if (isSlider && e.grade !== 'miss') flat += value;

      if (e.grade === 'h300') n300++;
      else if (e.grade === 'h100') n100++;
      else if (e.grade === 'h50') n50++;
      else misses++;
      const total = n300 + n100 + n50 + misses;
      accuracy = (300 * n300 + 100 * n100 + 50 * n50) / (300 * total);
    } else if (e.grade !== 'miss') {
      flat += e.kind === 'sliderTick' ? 10 : 30;
      combo++;
    }

    flatAcc.push(flat);
    bonusAcc.push(bonus);
    return { ...e, combo, accuracy, n300, n100, n50, misses, score: 0 };
  });

  // Calibración: score = flat + K·bonus, con K tal que el último evento sea el total guardado en el replay.
  const finalScore = replay.stats.score;
  const n = events.length;
  if (n > 0 && finalScore > 0) {
    const k = bonusAcc[n - 1]! > 0 ? Math.max(0, (finalScore - flatAcc[n - 1]!) / bonusAcc[n - 1]!) : 0;
    const modelEnd = flatAcc[n - 1]! + k * bonusAcc[n - 1]!;
    const fit = modelEnd > 0 ? finalScore / modelEnd : 1; // =1 salvo que K haya tenido que recortarse a 0
    for (let i = 0; i < n; i++) events[i]!.score = Math.round((flatAcc[i]! + k * bonusAcc[i]!) * fit);
    events[n - 1]!.score = finalScore;
  }
  return events;
}

export interface JudgmentState {
  combo: number;
  accuracy: number;
  score: number;
  /** Número de eventos ya ocurridos (0 = ninguno). */
  count: number;
}

/** Estado acumulado en el instante t (búsqueda binaria). */
export function stateAt(events: JudgmentEvent[], t: number): JudgmentState {
  let lo = 0;
  let hi = events.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (events[mid]!.time <= t) lo = mid + 1;
    else hi = mid;
  }
  if (lo === 0) return { combo: 0, accuracy: 1, score: 0, count: 0 };
  const e = events[lo - 1]!;
  return { combo: e.combo, accuracy: e.accuracy, score: e.score, count: lo };
}

/** Eventos con `time` en (t - windowMs, t], para dibujar sus popups. */
export function recentEvents(events: JudgmentEvent[], t: number, windowMs: number): JudgmentEvent[] {
  const end = stateAt(events, t).count;
  const out: JudgmentEvent[] = [];
  for (let i = end - 1; i >= 0 && events[i]!.time > t - windowMs; i--) out.push(events[i]!);
  return out;
}

/**
 * Textura de juicio de cada objeto, como `GameScene.registerHit`: al cerrar un combo sin fallos,
 * 300 → hit300g (todo 300) o hit300k, y 100 → hit100k. Un miss vuelve sin reiniciar las marcas.
 */
export function judgementNames(objects: readonly { newCombo: boolean }[], grades: ReadonlyMap<number, JudgmentEvent['grade']>): Map<number, string> {
  const names = new Map<number, string>();
  let had100 = false;
  let missed = false;
  objects.forEach((_, i) => {
    const grade = grades.get(i);
    if (!grade) return;
    if (grade === 'miss') { missed = true; names.set(i, 'hit0'); return; }
    const end = i === objects.length - 1 || objects[i + 1]!.newCombo;
    if (grade === 'h50') { names.set(i, 'hit50'); had100 = true; }
    else if (grade === 'h100') { had100 = true; names.set(i, end && !missed ? 'hit100k' : 'hit100'); }
    else names.set(i, end && !missed ? (had100 ? 'hit300k' : 'hit300g') : 'hit300');
    if (end) { had100 = false; missed = false; }
  });
  return names;
}
