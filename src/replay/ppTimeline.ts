/**
 * Línea de tiempo del contador de dpp (`HUDPPCounter`).
 *
 * osu!droid (`GameScene.updatePPValue/getDroidPPAt`) recalcula el PP tras el resultado de cada objeto: toma los
 * `TimedDifficultyAttributes[objectId]` (dificultad acumulada hasta ese objeto), rellena
 * `DroidPerformanceCalculationParameters.populate(stat, sliderCount, sliderTickCount, sliderRepeatCount)` con el
 * `StatisticV2` de ese instante y calcula `DroidPerformanceCalculator`. Aquí se hace lo mismo con la librería oficial
 * `@rian8337/osu-difficulty-calculator` (la misma que usa sengo_bot): las instantáneas salen de `buildStatTimeline`.
 *
 * Sin penalizaciones de tap ni de slider-cheese: el HUD en vivo usa los valores por defecto (1,0 y vacío).
 */
import { Accuracy, BeatmapDecoder, ModUtil } from '@rian8337/osu-base';
import { DroidDifficultyCalculator, DroidPerformanceCalculator } from '@rian8337/osu-difficulty-calculator';
import type { Mod } from './odr';
import type { StatSnapshot } from './statistic';
import type { StatTimeline } from './gameplayStats';

export interface PpSample {
  time: number;
  /** PP total (dpp) tras el resultado del objeto, sin redondear. */
  value: number;
}

export interface PpTimeline {
  samples: PpSample[];
  /** dpp tras el último objeto. */
  final: number;
}

/** Parámetros de `DroidPerformanceCalculationParameters.populate` para una instantánea de `StatisticV2`. */
export function performanceOptions(
  snap: StatSnapshot,
  sliderCount: number,
  sliderTickCount: number,
  sliderRepeatCount: number,
) {
  const comboBreakingSliderNestedMisses =
    sliderCount + sliderTickCount + sliderRepeatCount - (snap.sliderHeadHits + snap.sliderTickHits + snap.sliderRepeatHits);
  const nonComboBreakingSliderNestedMisses = sliderCount - snap.sliderEndHits;
  return {
    combo: snap.maxCombo,
    accPercent: new Accuracy({ n300: snap.n300, n100: snap.n100, n50: snap.n50, nmiss: snap.misses }),
    sliderEndsDropped: nonComboBreakingSliderNestedMisses,
    sliderTicksMissed: comboBreakingSliderNestedMisses,
    totalScore: snap.score,
  };
}

/** Calcula el dpp tras cada objeto. Devuelve null si la librería no puede procesar el mapa. */
export function buildPpTimeline(osuText: string, mods: Mod[], tl: StatTimeline): PpTimeline | null {
  try {
    const beatmap = new BeatmapDecoder().decode(osuText).result;
    const modMap = ModUtil.deserializeMods(mods as Parameters<typeof ModUtil.deserializeMods>[0]);
    const timed = new DroidDifficultyCalculator().calculateTimed(beatmap, modMap);
    const samples: PpSample[] = [];
    for (const s of tl.ppSamples) {
      const t = timed[s.objectIndex];
      if (!t) continue;
      const perf = new DroidPerformanceCalculator(t.attributes).calculate(
        performanceOptions(s.snap, t.sliderCount, t.sliderTickCount, t.sliderRepeatCount),
      );
      // Igual que HUDPPCounter: un NaN no se muestra (se trata como 0).
      samples.push({ time: s.time, value: Number.isFinite(perf.total) ? perf.total : 0 });
    }
    // Un .osu sin objetos que casen con el replay no produce muestras: se informa como fallo.
    if (samples.length === 0 && tl.ppSamples.length > 0) return null;
    return { samples, final: samples.length ? samples[samples.length - 1]!.value : 0 };
  } catch {
    return null;
  }
}
