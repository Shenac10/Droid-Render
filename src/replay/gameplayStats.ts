/**
 * Línea de tiempo de estadísticas de gameplay (combo, puntuación, precisión, HP) reconstruida con el mismo
 * modelo que usa osu!droid al reproducir un replay (`GameScene.applyCircleResult/applySliderResult/applySpinnerResult`
 * y el drenaje de `GameScene.update`), sobre un port de `StatisticV2`.
 */
import type { Beatmap, Slider } from '../beatmap/types';
import type { ModEffects } from './mods';
import type { Mod, OdrReplay } from './odr';
import { CIRCLE_LATE_MISS_MS } from './hitwindow';
import { modScoreMultiplier } from './scoreMultiplier';
import { sliderHeadHit } from './legacy';
import { Statistic, difficultyScoreMultiplier, type StatSnapshot } from './statistic';

type Op = { time: number; order: number; run: (s: Statistic) => void; noteHit: boolean; objectIndex: number };

export interface HpKey {
  time: number;
  hp: number;
  /** Variación de HP por ms hasta la siguiente clave (≤ 0). */
  slope: number;
}

export interface StatTimeline {
  /** Una instantánea tras cada operación, en orden cronológico. */
  times: number[];
  snaps: StatSnapshot[];
  hpKeys: HpKey[];
  /** Instantes (ms de beatmap) en que el combo cambia. */
  comboChangeTimes: number[];
  /** Instantes en que el HP sube por un golpe (para el «bulge» del marcador). */
  hpGainTimes: number[];
  /** Instantes de `hud.onNoteHit` (resultado de círculo, cola/fallo de slider y fin de spinner) con el HP justo después. */
  noteHits: { time: number; hp: number }[];
  /**
   * Momentos en que `GameScene.updatePPValue(objectId)` recalcula el PP: tras el resultado de cada objeto
   * (círculo, cola/fallo de slider, fin de spinner), con las estadísticas justo después.
   */
  ppSamples: { time: number; objectIndex: number; snap: StatSnapshot }[];
  /** Estadísticas finales (para compararlas con las guardadas en el replay). */
  final: StatSnapshot;
}

const INITIAL: StatSnapshot = {
  hp: 1, combo: 0, maxCombo: 0, accuracy: 1, score: 0, rawScore: 0, n300: 0, n100: 0, n50: 0, misses: 0,
  n300k: 0, n100k: 0, sliderHeadHits: 0, sliderTickHits: 0, sliderRepeatHits: 0, sliderEndHits: 0,
  unstableRate: 0, averageHitOffset: 0, earlyError: 0, lateError: 0,
};

function nestedOf(slider: Slider): { time: number; kind: 'tick' | 'repeat' | 'end' }[] {
  return [
    ...slider.tickTimes.map((time) => ({ time, kind: 'tick' as const })),
    ...slider.repeatTimes.map((time) => ({ time, kind: 'repeat' as const })),
    { time: slider.endTime, kind: 'end' as const },
  ].sort((a, b) => a.time - b.time);
}

export function buildStatTimeline(map: Beatmap, replay: OdrReplay, mods: Mod[], fx: ModEffects): StatTimeline {
  const base = map.difficulty;
  const has = (a: string): boolean => mods.some((m) => m.acronym === a);
  const stat = new Statistic({
    diffModifier: difficultyScoreMultiplier(base.od, base.hp, base.cs),
    modScoreMultiplier: modScoreMultiplier(mods, base, fx.od, fx.rate),
    healthDrain: fx.hp,
    canFail: !(has('NF') || has('RX') || has('AP') || has('AT')),
  });

  const objs = map.hitObjects;
  const meh = fx.windows.h50;
  const ops: Op[] = [];
  let order = 0;
  let curObject = -1;
  const add = (time: number, run: (s: Statistic) => void, noteHit = false): void => { ops.push({ time, order: order++, run, noteHit, objectIndex: curObject }); };

  let comboWas100 = false;
  let comboWasMissed = false;

  const resultHit = (grade: string, endCombo: boolean, increment: boolean): ((s: Statistic) => void) => {
    // Misma lógica que `applyCircleResult` (y la cola del slider): k/g dependen del estado del combo en el momento del golpe.
    if (grade === 'miss') {
      comboWasMissed = true;
      return (s) => s.registerHit(0, false, false);
    }
    let run: (s: Statistic) => void;
    if (grade === 'h50') {
      comboWas100 = true;
      run = (s) => s.registerHit(50, false, false, increment);
    } else if (grade === 'h100') {
      comboWas100 = true;
      const k = endCombo && !comboWasMissed;
      run = (s) => s.registerHit(100, k, false, increment);
    } else if (endCombo && !comboWasMissed) {
      const g = !comboWas100;
      run = (s) => s.registerHit(300, true, g, increment);
    } else run = (s) => s.registerHit(300, false, false, increment);
    return run;
  };
  const endOfCombo = (endCombo: boolean): void => {
    if (endCombo) { comboWas100 = false; comboWasMissed = false; }
  };

  objs.forEach((o, i) => {
    const r = replay.objects[i];
    if (!r || r.grade === 'unknown') return;
    const endCombo = i + 1 >= objs.length || objs[i + 1]!.newCombo || o.kind === 'spinner';
    curObject = i;

    if (o.kind === 'circle') {
      const missed = r.grade === 'miss' || r.accuracyMs === CIRCLE_LATE_MISS_MS;
      const t = missed ? o.time + meh : o.time + r.accuracyMs;
      // `reconstructHitOffset`: solo golpes (no fallos) dentro de la ventana del 50.
      const hit = resultHit(missed ? 'miss' : r.grade, endCombo, true);
      const offset = !missed && Math.abs(r.accuracyMs) <= meh ? r.accuracyMs : null;
      add(t, (s) => { if (offset !== null) s.addHitOffset(offset); hit(s); }, true);
      endOfCombo(endCombo);
    } else if (o.kind === 'slider') {
      if (r.grade === 'miss') {
        comboWasMissed = true;
        add(o.endTime, (s) => s.registerHit(0, false, false), true);
        endOfCombo(endCombo);
        return;
      }
      const acc = r.accuracyMs;
      const headHit = r.grade === 'h300' || sliderHeadHit(replay.version, acc, meh, o.endTime - o.time);
      if (headHit) add(o.time + acc, (s) => { if (Math.abs(acc) <= meh) s.addHitOffset(acc); s.registerHit(30, false, false); s.sliderHeadHits++; });
      const nested = nestedOf(o);
      for (let n = 0; n < nested.length - 1; n++) {
        const e = nested[n]!;
        if (r.tickset[n] === true) {
          if (e.kind === 'tick') add(e.time, (s) => { s.registerHit(10, false, false); s.sliderTickHits++; });
          else add(e.time, (s) => { s.registerHit(30, false, false); s.sliderRepeatHits++; });
        } else add(e.time, (s) => s.registerHit(0, true, false));
      }
      const tailTracked = r.tickset[nested.length - 1] === true;
      const tail = resultHit(r.grade, endCombo, tailTracked);
      add(o.endTime, (s) => { tail(s); if (tailTracked) s.sliderEndHits++; }, true);
      endOfCombo(endCombo);
    } else {
      const dur = (o.endTime - o.time) / 1000;
      let need = (2 + (2 * fx.od) / 10) * dur;
      if (dur < 0.05) need = 0.1;
      const totalSpins = (r.accuracyMs & 0xffff) >> 2;
      const pre = Math.min(totalSpins, Math.ceil(need) - 1);
      const bonus = totalSpins - pre;
      for (let k = 0; k < totalSpins; k++) {
        const t = o.time + ((k + 1) / (totalSpins + 1)) * (o.endTime - o.time);
        add(t, k < pre ? (s) => s.registerSpinnerHit() : (s) => s.registerHit(1000, false, false));
      }
      void bonus;
      add(o.endTime, resultHit(r.grade, endCombo, true), true);
      endOfCombo(endCombo);
    }
  });

  // --- Drenaje continuo de HP (GameScene.update / reconstrucción tras seek) ---
  ops.sort((a, b) => a.time - b.time || a.order - b.order);
  const first = objs[0];
  const spawn = (idx: number): number => objs[idx]!.time - fx.preempt;
  const redLines = map.timingPoints.filter((p) => p.uninherited && p.beatLength > 0);
  const beatAt = (t: number): number => {
    let b = redLines[0]?.beatLength ?? 500;
    for (const p of redLines) { if (p.time <= t) b = p.beatLength; else break; }
    return b;
  };
  const drainRateOfSegment = (idx: number): number => {
    // Segmento entre la aparición del objeto idx y la del siguiente.
    const next = objs[idx + 1];
    if (!next) return 0.375;
    const dist = Math.max(next.time - objs[idx]!.time, beatAt(next.time) / 2) / 1000;
    return fx.hp > 0 && dist > 0 ? 1 + fx.hp / (2 * dist) : 0.375;
  };

  const lastTime = ops.length > 0 ? ops[ops.length - 1]!.time : (first?.time ?? 0);
  const boundaries = new Set<number>();
  for (let i = 0; i < objs.length; i++) boundaries.add(spawn(i));
  for (const b of map.breaks) { boundaries.add(b.start); boundaries.add(b.end); }
  const sortedBounds = [...boundaries].filter((t) => t <= lastTime).sort((a, b) => a - b);

  const inBreak = (t: number): boolean => map.breaks.some((b) => t >= b.start && t < b.end);
  const drainPerMs = (t: number): number => {
    if (!first || t < spawn(0) || inBreak(t)) return 0;
    // Último objeto cuya aparición ya ocurrió.
    let lo = 0, hi = objs.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (spawn(mid) <= t) lo = mid; else hi = mid - 1; }
    return (drainRateOfSegment(lo) * 0.01) / 1000;
  };

  const times: number[] = [];
  const snaps: StatSnapshot[] = [];
  const comboChangeTimes: number[] = [];
  const hpGainTimes: number[] = [];
  const noteHits: { time: number; hp: number }[] = [];
  const ppSamples: StatTimeline['ppSamples'] = [];
  const hpKeys: HpKey[] = [{ time: -Infinity, hp: 1, slope: 0 }];
  const easyLives = has('EZ') ? 3 : 0;
  let revives = 0;

  const pushKey = (time: number, hp: number, slope: number): void => { hpKeys.push({ time, hp, slope }); };
  let cursor = first ? spawn(0) : 0;
  let bi = 0;
  const advanceTo = (target: number): void => {
    // Avanza el drenaje de `cursor` a `target`, partiendo en los límites de segmento/descanso.
    while (cursor < target) {
      while (bi < sortedBounds.length && sortedBounds[bi]! <= cursor) bi++;
      const nextB = bi < sortedBounds.length ? Math.min(sortedBounds[bi]!, target) : target;
      const rate = drainPerMs(cursor);
      pushKey(cursor, stat.hp, -rate);
      if (rate > 0) {
        const tZero = cursor + stat.hp / rate;
        if (tZero < nextB) {
          // Llega a 0 antes del siguiente límite: revive (EZ) o se queda en 0.
          cursor = tZero;
          stat.hp = 0;
          pushKey(cursor, 0, 0);
          if (stat.opts.canFail && revives < easyLives) { revives++; stat.hp = 1; pushKey(cursor, 1, -rate); continue; }
          if (!stat.opts.canFail) { stat.hp = 0; }
          // Sin revive: HP se queda en 0 hasta el límite.
          cursor = nextB;
          pushKey(cursor, 0, 0);
          continue;
        }
        stat.hp = Math.fround(Math.max(0, stat.hp - rate * (nextB - cursor)));
      }
      cursor = nextB;
    }
  };

  for (const op of ops) {
    advanceTo(op.time);
    const hpBefore = stat.hp;
    const comboBefore = stat.combo;
    op.run(stat);
    if (stat.hp > hpBefore) hpGainTimes.push(op.time);
    if (stat.combo !== comboBefore) comboChangeTimes.push(op.time);
    if (op.noteHit) noteHits.push({ time: op.time, hp: stat.hp });
    pushKey(op.time, stat.hp, 0);
    times.push(op.time);
    snaps.push(stat.snapshot());
    if (op.noteHit && op.objectIndex >= 0) ppSamples.push({ time: op.time, objectIndex: op.objectIndex, snap: snaps[snaps.length - 1]! });
    cursor = Math.max(cursor, op.time);
  }
  // Tras la última operación no hay más drenaje que mostrar.

  // Claves con el mismo instante: la última manda (saltos por golpe/revive).
  // Antes de la versión 8 la puntuación usaba otra fórmula: se escala para terminar en el total guardado.
  const last = snaps[snaps.length - 1];
  if (replay.version < 8 && replay.stats.score > 0 && last && last.score > 0) {
    const k = replay.stats.score / last.score;
    for (const snap of snaps) snap.score = Math.round(snap.score * k);
  }

  return { times, snaps, hpKeys, comboChangeTimes, hpGainTimes, noteHits, ppSamples, final: snaps[snaps.length - 1] ?? INITIAL };
}

export function statsAt(tl: StatTimeline, t: number): StatSnapshot {
  let lo = 0, hi = tl.times.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (tl.times[mid]! <= t) lo = mid + 1; else hi = mid; }
  return lo === 0 ? INITIAL : tl.snaps[lo - 1]!;
}

/** HP en t: última clave con `time <= t` más su pendiente (se corta en 0 y 1). */
export function hpAt(tl: StatTimeline, t: number): number {
  const k = tl.hpKeys;
  let lo = 0, hi = k.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (k[mid]!.time <= t) lo = mid; else hi = mid - 1; }
  const key = k[lo]!;
  if (!Number.isFinite(key.time)) return 1;
  return Math.min(1, Math.max(0, key.hp + key.slope * (t - key.time)));
}
