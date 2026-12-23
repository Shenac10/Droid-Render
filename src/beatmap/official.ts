import { BeatmapDecoder, BeatmapDifficulty as OfficialBeatmapDifficulty, HitObject as OfficialHitObject, ModUtil } from '@rian8337/osu-base';
import { SliderPath } from './slider';
import type { Beatmap, HitObject } from './types';
import type { Mod } from '../replay/odr';
import type { HitWindows } from '../replay/hitwindow';

/**
 * Datos de gameplay calculados por la librería oficial `@rian8337/osu-base` (la misma versión que usa sengo_bot y
 * derivada del modelo de `osu-droid-module`): radio, temporización, ventanas de hit y desplazamiento de *stack*.
 * `createDroidPlayableBeatmap(mods)` aplica HR/EZ/etc. y el apilado (`stackHeight · escala · −4` en droid).
 */
export interface OfficialLayout {
  /** `HitObject.baseRadius · HitObject.scale`, en osu!pixels. */
  radius: number;
  /** `HitObject.timePreempt`, ya ajustado y truncado por el código oficial. */
  preempt: number;
  /** `HitObject.timeFadeIn`, calculado por `HitObject.applyDefaults()`. */
  fadeIn: number;
  /** Relación `timePreempt / GameHelper.originalTimePreempt` del cliente. */
  approachScaleRatio: number;
  /** Ventanas de juicio de `DroidHitWindow` / `PreciseDroidHitWindow` oficial, en ms. */
  windows: HitWindows;
  /** Desplazamiento (osu!pixels) que suma el apilado a la posición de cada objeto, en el orden del beatmap. */
  stackOffsets: { dx: number; dy: number }[];
}

export function officialLayout(osuText: string, mods: Mod[]): OfficialLayout | null {
  try {
    const decoded = new BeatmapDecoder().decode(osuText).result;
    const playable = decoded.createDroidPlayableBeatmap(ModUtil.deserializeMods(mods as Parameters<typeof ModUtil.deserializeMods>[0]));
    const objects = playable.hitObjects.objects;
    if (objects.length === 0) return null;

    const first = objects[0]!;

    // `radius` es el getter oficial de osu-base: HitObject.baseRadius * scale.
    // La escala ya lleva CS y mods aplicados por createDroidPlayableBeatmap().
    const radius = first.radius;

    // Replicar GameScene: originalTimePreempt se calcula sin truncar, mientras que cada
    // HitObject.timePreempt ya procede de difficultyRangeInt().
    const originalTimePreempt = OfficialBeatmapDifficulty.difficultyRange(
      playable.difficulty.ar,
      OfficialHitObject.preemptMax,
      OfficialHitObject.preemptMid,
      OfficialHitObject.preemptMin,
    );
    const preempt = first.timePreempt;
    const fadeIn = first.timeFadeIn;
    const approachScaleRatio = preempt / originalTimePreempt;
    const hitWindow = playable.hitWindow;
    const windows: HitWindows = {
      h300: hitWindow.greatWindow,
      h100: hitWindow.okWindow,
      h50: hitWindow.mehWindow,
    };

    const stackOffsets = objects.map((o) => ({
      dx: o.stackedPosition.x - o.position.x,
      dy: o.stackedPosition.y - o.position.y,
    }));

    if (!Number.isFinite(radius) || radius <= 0) return null;
    if (!Number.isFinite(preempt) || preempt <= 0) return null;
    if (!Number.isFinite(fadeIn) || fadeIn < 0) return null;
    if (!Number.isFinite(approachScaleRatio) || approachScaleRatio <= 0) return null;
    if (!Object.values(windows).every((value) => Number.isFinite(value) && value > 0)) return null;
    if (!stackOffsets.every(({ dx, dy }) => Number.isFinite(dx) && Number.isFinite(dy))) return null;

    return { radius, preempt, fadeIn, approachScaleRatio, windows, stackOffsets };
  } catch {
    return null;
  }
}

/** Aplica el apilado a posiciones y trazados de slider (los puntos del trazado son absolutos). */
export function applyStacking(map: Beatmap, offsets: OfficialLayout['stackOffsets']): Beatmap {
  if (offsets.length !== map.hitObjects.length || offsets.every((d) => Math.abs(d.dx) < 1e-9 && Math.abs(d.dy) < 1e-9)) return map;
  const hitObjects: HitObject[] = map.hitObjects.map((o, i) => {
    const { dx, dy } = offsets[i]!;
    if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) return o;
    const pos = { x: o.pos.x + dx, y: o.pos.y + dy };
    if (o.kind !== 'slider') return { ...o, pos };
    return { ...o, pos, path: new SliderPath(o.path.points.map((p) => ({ x: p.x + dx, y: p.y + dy }))) };
  });
  return { ...map, hitObjects };
}
