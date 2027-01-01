/**
 * Lógica de escena compartida por el reproductor interactivo (main.ts) y el render offline (offline.ts):
 * elige la dificultad por MD5, aplica mods, reconstruye juicios y calcula qué hitsounds suenan y cuándo.
 * No toca el DOM ni el audio, de modo que es determinista y se puede probar en Node.
 */
import { neededRotations, spinnerAngle, spinnerBonusTimes, spinnerProgress } from './engine/spinnerProgress';
import { parseBeatmap } from './beatmap/parser';
import { findFile, type OszContents } from './beatmap/osz';
import type { Beatmap, HitObject } from './beatmap/types';
import { buildJudgments, type JudgmentEvent } from './replay/judgments';
import { applyModsToMap, computeModEffects, type ModEffects } from './replay/mods';
import { applyStacking, officialLayout } from './beatmap/official';
import { flipPointers, pointersToFrames, type Mod, type OdrReplay } from './replay/odr';
import { sectionResults, type SectionResult } from './engine/sectionResult';
import { buildStatTimeline, hpAt, type StatTimeline } from './replay/gameplayStats';
import { buildPpTimeline, type PpTimeline } from './replay/ppTimeline';
import { generateAutoplay } from './replay/autoplay';
import { buildResults, type ResultsData } from './replay/results';
import { danserTimeline, warningWindow, type Timeline } from './engine/danserTimeline';
import type { GameplayConfig } from './engine/gameplayConfig';
import { CursorTrack, FingerTrack, type ReplayFrame } from './replay/types';
import { md5 } from './util/md5';
import { BeatmapDecoder, ModUtil } from '@rian8337/osu-base';
import { buildStrain, type StrainGraph } from './replay/strain';

export type SoundScheduleKind = 'head' | 'tick' | 'edge' | 'spinnerStart' | 'spinnerBonus' | 'sectionPass' | 'sectionFail' | 'comboBreak' | 'storyboard';

export interface SoundScheduleEvent {
  time: number;
  object: HitObject;
  objectIndex: number;
  kind: SoundScheduleKind;
  edgeIndex?: number;
  /** Solo en muestras del storyboard. */
  file?: string;
  volume?: number;
}

export interface SessionScene {
  map: Beatmap;
  frames: ReplayFrame[];
  fingers: FingerTrack | null;
  fx: ModEffects;
  judgments: JudgmentEvent[] | null;
  /** Estadísticas nativas de osu!droid (combo, score, precisión, HP); null sin replay. */
  stats: StatTimeline | null;
  /** dpp tras cada objeto (`HUDPPCounter`); null sin replay o si la librería de dificultad falla. */
  pp: PpTimeline | null;
  /** Curvas oficiales de strain (speed, aim y reading), normalizadas para la gráfica. */
  strain: StrainGraph | null;
  /** Pantalla de resultados; null sin replay que coincida con el mapa. */
  results: ResultsData | null;
  soundSchedule: SoundScheduleEvent[];
  sections: SectionResult[];
  notes: string[];
}

const decode = (b: Uint8Array): string => new TextDecoder().decode(b);

/** Rango reproducible: 2 s antes del primer objeto hasta 1,5 s tras el último. */
export function playbackBounds(map: Beatmap): { startMs: number; endMs: number } {
  const first = map.hitObjects[0];
  const last = map.hitObjects[map.hitObjects.length - 1];
  return { startMs: (first?.time ?? 0) - 2000, endMs: (last?.endTime ?? 0) + 1500 };
}

/** Opciones que cambian cuándo empieza el vídeo. */
export type IntroOptions = Pick<GameplayConfig, 'skipIntro' | 'epilepsyWarning' | 'leadInTime' | 'leadInHold'>;

/** Línea de tiempo de danser para esta escena. */
export function sceneTimeline(map: Beatmap, fx: ModEffects, resultsSeconds: number, intro: IntroOptions): Timeline {
  return danserTimeline({
    firstTime: map.hitObjects[0]?.time ?? 0,
    lastEndTime: map.hitObjects[map.hitObjects.length - 1]?.endTime ?? 0,
    preempt: fx.preempt,
    hit50: fx.windows.h50,
    rate: fx.rate,
    breaks: map.breaks,
    resultsSeconds,
    skipIntro: intro.skipIntro,
    warning: intro.epilepsyWarning,
    leadInMs: intro.leadInTime * 1000,
    holdMs: intro.leadInHold * 1000,
  });
}

/** Rango del vídeo según el estilo de escena elegido. */
export function sceneBounds(map: Beatmap, fx: ModEffects, style: GameplayConfig['sceneStyle'], resultsSeconds: number, intro: IntroOptions): { startMs: number; endMs: number } {
  if (style === 'danser') return sceneTimeline(map, fx, resultsSeconds, intro);
  const { startMs, endMs } = playbackBounds(map);
  return { startMs: intro.epilepsyWarning ? warningWindow(startMs, fx.rate).start : startMs, endMs };
}

/** Instante de beatmap (ms) del fotograma `i`: el vídeo avanza 1000/fps ms por fotograma y la música va `rate` veces más rápida. */
export function frameTimeMs(i: number, fps: number, startMs: number, rate: number): number {
  return startMs + ((i * 1000) / fps) * rate;
}

/** Número de fotogramas de un vídeo que cubre [startMs, endMs] a la velocidad `rate`. */
export function frameCountFor(startMs: number, endMs: number, fps: number, rate: number): number {
  return Math.floor(((endMs - startMs) / rate / 1000) * fps) + 1;
}

/** Elige el .osu del paquete cuyo MD5 coincide con el replay; si ninguno coincide usa el primero y lo avisa. */
export function pickDifficulty(bundle: OszContents, replay: OdrReplay | null): { bytes: Uint8Array; notes: string[] } | null {
  if (bundle.difficulties.length === 0) return null;
  if (replay) {
    const match = bundle.difficulties.find((n) => md5(findFile(bundle, n)!) === replay.beatmapMD5);
    if (match) return { bytes: findFile(bundle, match)!, notes: [`MD5 coincide con la dificultad «${match}»`] };
    return { bytes: findFile(bundle, bundle.difficulties[0]!)!, notes: ['⚠ ninguna dificultad del .osz coincide con el MD5 del replay: se usa la primera'] };
  }
  return { bytes: findFile(bundle, bundle.difficulties[0]!)!, notes: [] };
}

/** Qué hitsounds suenan y cuándo, según lo que el replay confirma que se acertó (o todo, en autoplay). */
export function buildSoundSchedule(map: Beatmap, judgments: JudgmentEvent[] | null, angleAt: (t: number) => number | null = () => null): SoundScheduleEvent[] {
  const objectJudgments = new Map<number, JudgmentEvent>(judgments?.filter((event) => event.affectsAccuracy).map((event) => [event.index, event]) ?? []);
  const nestedJudgments = new Map<number, JudgmentEvent[]>();
  for (const event of judgments ?? []) {
    if (event.affectsAccuracy) continue;
    const list = nestedJudgments.get(event.index) ?? [];
    list.push(event);
    nestedJudgments.set(event.index, list);
  }
  return map.hitObjects
    .flatMap<SoundScheduleEvent>((object, index): SoundScheduleEvent[] => {
      const event = objectJudgments.get(index);
      if (object.kind === 'spinner') {
        // The spin cue belongs to the spinner itself and plays even when the
        // final result is a miss. A bonus cue needs a successful replay result;
        // autoplay or a replay/map mismatch must not fabricate one.
        const scheduled: SoundScheduleEvent[] = [{ time: object.time, object, objectIndex: index, kind: 'spinnerStart' }];
        const needed = neededRotations(map.difficulty.od, object.endTime - object.time);
        const progress = spinnerProgress(object.time, object.endTime, needed, angleAt, judgments ? event?.grade === 'h300' : undefined);
        for (const time of spinnerBonusTimes(object.time, progress, needed)) scheduled.push({ time, object, objectIndex: index, kind: 'spinnerBonus' });
        return scheduled;
      }

      if (object.kind === 'circle') {
        if (judgments && (!event || event.grade === 'miss')) return [];
        return [{ time: event?.time ?? object.time, object, objectIndex: index, kind: 'head' }];
      }

      const scheduled: SoundScheduleEvent[] = [];
      const headHit = !judgments || (!!event && event.grade !== 'miss');
      if (headHit) scheduled.push({ time: event?.time ?? object.time, object, objectIndex: index, kind: 'head' });

      if (judgments) {
        // EDR/ODR tickset drives the actual hitsounds: missed ticks and edges
        // must not sound as if they were hit. Head and nested slider results are
        // deliberately independent, just as they are in the replay data.
        for (const nested of nestedJudgments.get(index) ?? []) {
          if (nested.grade === 'miss') continue;
          if (nested.kind === 'sliderTick') {
            scheduled.push({ time: nested.time, object, objectIndex: index, kind: 'tick' });
          } else if (nested.kind === 'sliderRepeat' || nested.kind === 'sliderEnd') {
            scheduled.push({ time: nested.time, object, objectIndex: index, kind: 'edge', edgeIndex: nested.edgeIndex });
          }
        }
      } else {
        scheduled.push(
          ...object.tickTimes.map((time) => ({ time, object, objectIndex: index, kind: 'tick' as const })),
          ...object.repeatTimes.map((time, i) => ({ time, object, objectIndex: index, kind: 'edge' as const, edgeIndex: i + 1 })),
          { time: object.endTime, object, objectIndex: index, kind: 'edge' as const, edgeIndex: object.slides },
        );
      }
      return scheduled;
    })
    .sort((a, b) => a.time - b.time);
}

/** Como `GameScene.registerHit` de osu!droid: suena al perder un combo de más de 30. */
export function comboBreakTimes(stats: Pick<StatTimeline, 'times' | 'snaps'>): number[] {
  return stats.times.filter((_, i) => stats.snaps[i]!.combo === 0 && (stats.snaps[i - 1]?.combo ?? 0) > 30);
}

/** Construye la escena completa a partir de un .osu, el replay (opcional) y los mods a aplicar. */
export function buildScene(osuBytes: Uint8Array, replay: OdrReplay | null, mods: Mod[]): SessionScene {
  const osuText = decode(osuBytes);
  const base = parseBeatmap(osuText);
  const computed = computeModEffects(base.difficulty, mods);
  // Gameplay (radio, stacks, tiempos, approach y ventanas) desde la librería oficial; sin ella, se usan los cálculos de respaldo.
  const layout = officialLayout(osuText, mods);
  let strain: StrainGraph | null = null;
  try {
    const officialMap = new BeatmapDecoder().decode(osuText).result;
    strain = buildStrain(officialMap, ModUtil.deserializeMods(mods as Parameters<typeof ModUtil.deserializeMods>[0]));
  } catch { /* la escena puede seguir aunque el cálculo de strain falle */ }
  const fx: ModEffects = layout ? {
    ...computed,
    radius: layout.radius,
    preempt: layout.preempt,
    fadeIn: layout.fadeIn,
    approachScaleRatio: layout.approachScaleRatio,
    windows: layout.windows,
  } : computed;
  const flipped = applyModsToMap(base, fx); // HR voltea el mapa; el resto de mods se aplica al dibujar
  const map = layout ? applyStacking(flipped, layout.stackOffsets) : flipped;
  // El replay guarda las coordenadas sin voltear: con HR se voltean igual que el mapa (`Replay.load`).
  const pointers = replay && fx.flip ? flipPointers(replay.pointers) : replay?.pointers;
  const frames = pointers ? pointersToFrames(pointers) : generateAutoplay(map).frames;
  const notes: string[] = [];
  if (replay) notes.push(`mods aplicados: ${fx.applied.join(',') || 'ninguno'}${fx.ignored.length ? ` · sin efecto visual: ${fx.ignored.join(',')}` : ''}`);
  else notes.push('Cursor de autoplay sintético (sin replay)');
  // HUD y juicios solo si el replay corresponde a este beatmap (mismo número de objetos).
  const judgments = replay && replay.objects.length === map.hitObjects.length ? buildJudgments(map, replay, fx.windows) : null;
  if (replay && !judgments) notes.push('⚠ el replay no coincide con el número de objetos del mapa: sin HUD ni juicios');
  const stats = judgments && replay ? buildStatTimeline(map, replay, mods, fx) : null;
  const pp = stats ? buildPpTimeline(decode(osuBytes), mods, stats) : null;
  if (stats && !pp) notes.push('⚠ no se pudo calcular el dpp: el contador de PP queda en 0');
  const fingers = pointers ? Object.assign(new FingerTrack(pointers), { holdDuring: map.breaks }) : null;
  const track = new CursorTrack(frames);
  const sections = sectionResults(map.breaks, (t) => (stats ? hpAt(stats, t) : 1));
  const sectionSounds = sections.map(({ at, pass }): SoundScheduleEvent => {
    const next = Math.max(0, map.hitObjects.findIndex((o) => o.time >= at));
    return { time: at, object: map.hitObjects[next]!, objectIndex: next, kind: pass ? 'sectionPass' : 'sectionFail' };
  });
  const comboBreakSounds = (stats ? comboBreakTimes(stats) : []).map((time): SoundScheduleEvent => {
    const objectIndex = Math.max(0, map.hitObjects.filter((o) => o.time <= time).length - 1);
    return { time, object: map.hitObjects[objectIndex]!, objectIndex, kind: 'comboBreak' };
  });
  return {
    map,
    frames,
    sections,
    fingers,
    fx,
    judgments,
    stats,
    pp,
    strain,
    results: stats && replay ? buildResults(map, replay, mods, fx.rate, stats, pp) : null,
    soundSchedule: [...buildSoundSchedule(map, judgments, (t) => spinnerAngle(t, fingers, track)), ...sectionSounds, ...comboBreakSounds].sort((a, b) => a.time - b.time),
    notes,
  };
}
