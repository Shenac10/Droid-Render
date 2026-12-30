/** Strain real (aim, speed) y dificultad de lectura por tramo de tiempo, para la gráfica del overlay. */
import { ModAutopilot, ModFlashlight, ModRelax } from '@rian8337/osu-base';
import { DroidDifficultyCalculator } from '@rian8337/osu-difficulty-calculator';

export interface StrainGraph { aim: number[]; speed: number[]; reading: number[] }

export function buildStrain(beatmap: unknown, mods: unknown, buckets = 200): StrainGraph | null {
  try {
    // Métodos internos de la librería: son los mismos que usa su `calculate`.
    const calc = new DroidDifficultyCalculator() as any;
    const playable = calc.createPlayableBeatmap(beatmap, mods);
    const objects = calc.createDifficultyHitObjects(playable);
    if (!objects.length) return null;
    const peaks = calc.calculateStrainPeaks(playable);
    const skills = calc.createSkills(playable);
    for (const o of objects) for (const s of skills) s.process(o);
    const reading = skills[skills.length - (playable.mods.has(ModFlashlight) ? 2 : 1)];
    const all = playable.hitObjects.objects;
    const first: number = all[0].startTime, last: number = all[all.length - 1].endTime;
    const rate: number = playable.speedMultiplier || 1;
    const sample = (points: { time: number; value: number }[]): number[] => {
      const out = new Array<number>(buckets).fill(0);
      let j = 0;
      for (let i = 0; i < buckets; i++) {
        const t = first + ((i + 1) / buckets) * (last - first);
        let max = -1;
        while (j < points.length && points[j]!.time <= t) max = Math.max(max, points[j++]!.value);
        out[i] = max >= 0 ? max : (points[Math.min(j, points.length - 1)]?.value ?? 0);
      }
      return out;
    };
    const aim = sample((peaks.aimWithSliders as { time: number; value: number }[]).map((p) => ({ time: p.time * rate, value: p.value })));
    // Tap y lectura dan un valor por objeto; Tap no existe con Relax.
    type Point = { time: number; value: number };
    const curve = (points: Point[]): number[] => sample(points.map((p) => ({ time: p.time * rate, value: p.value })));
    const speedRaw = curve(playable.mods.has(ModRelax) ? [] : skills[(playable.mods.has(ModAutopilot) ? 0 : 2) + 1].peaks);
    const read = curve(reading.peaks);
    const top = Math.max(...aim, 1e-9);
    const topTap = Math.max(...speedRaw, 1e-9);
    const topRead = Math.max(...read, 1e-9);
    return { aim: aim.map((v) => v / top), speed: speedRaw.map((v) => v / topTap), reading: read.map((v) => (v / topRead) * 0.55) };
  } catch (e) {
    console.warn('No se pudo calcular el strain', e);
    return null;
  }
}
