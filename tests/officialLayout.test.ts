import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BeatmapDecoder, BeatmapDifficulty as OfficialBeatmapDifficulty, HitObject as OfficialHitObject, ModUtil } from '@rian8337/osu-base';
import { parseBeatmap } from '../src/beatmap/parser';
import { applyStacking, officialLayout } from '../src/beatmap/official';
import { applyModsToMap, computeModEffects, droidRadius } from '../src/replay/mods';
import type { Mod } from '../src/replay/odr';

const text = readFileSync(new URL('./fixtures/bang-bang-class-of-09.osu', import.meta.url), 'utf8');
const m = (...a: string[]): Mod[] => a.map((acronym) => ({ acronym }));
const SETS: [string, Mod[]][] = [['NM', []], ['HR', m('HR')], ['EZ', m('EZ')], ['DT', m('DT')], ['HD+HR', m('HD', 'HR')], ['SC', m('SC')], ['PR', m('PR')]];

describe('colocación oficial (osu-base, como sengo_bot / osu!droid)', () => {
  for (const [name, mods] of SETS) {
    it(`${name}: el radio de respaldo coincide con la librería y el apilado deja las posiciones iguales a las oficiales`, () => {
      const layout = officialLayout(text, mods)!;
      expect(layout).not.toBeNull();
      expect(Number.isFinite(layout!.radius)).toBe(true);
      expect(layout!.radius).toBeGreaterThan(0);
      const base = parseBeatmap(text);
      const fx = computeModEffects(base.difficulty, mods);
      // fórmula propia (respaldo) == librería oficial
      expect(fx.radius).toBeCloseTo(layout.radius, 3);
      expect(droidRadius(base.difficulty.cs, (a) => mods.some((x) => x.acronym === a))).toBeCloseTo(layout.radius, 3);
      const map = applyStacking(applyModsToMap(base, fx), layout.stackOffsets);
      const official = new BeatmapDecoder().decode(text).result.createDroidPlayableBeatmap(ModUtil.deserializeMods(mods as never));
      const first = official.hitObjects.objects[0]!;
      const originalPreempt = OfficialBeatmapDifficulty.difficultyRange(
        official.difficulty.ar,
        OfficialHitObject.preemptMax,
        OfficialHitObject.preemptMid,
        OfficialHitObject.preemptMin,
      );
      expect(layout!.radius).toBeCloseTo(first.radius, 10);
      expect(first.radius).toBeCloseTo(OfficialHitObject.baseRadius * first.scale, 10);
      expect(layout!.preempt).toBe(first.timePreempt);
      expect(layout!.fadeIn).toBe(first.timeFadeIn);
      expect(layout!.approachScaleRatio).toBeCloseTo(first.timePreempt / originalPreempt, 10);
      expect(layout!.windows).toEqual({
        h300: official.hitWindow.greatWindow,
        h100: official.hitWindow.okWindow,
        h50: official.hitWindow.mehWindow,
      });
      expect(fx.windows).toEqual(layout!.windows);
      official.hitObjects.objects.forEach((o, i) => {
        expect(Math.hypot(o.stackedPosition.x - map.hitObjects[i]!.pos.x, o.stackedPosition.y - map.hitObjects[i]!.pos.y)).toBeLessThan(1e-6);
      });
    });
  }

  it('EZ apila objetos (11 en este mapa) y desplaza también el trazado de los sliders', () => {
    const layout = officialLayout(text, m('EZ'))!;
    const stacked = layout.stackOffsets.filter((d) => Math.abs(d.dx) > 1e-6 || Math.abs(d.dy) > 1e-6);
    expect(stacked.length).toBe(11);
    const base = parseBeatmap(text);
    const out = applyStacking(base, layout.stackOffsets);
    const i = layout.stackOffsets.findIndex((d, k) => (Math.abs(d.dx) > 1e-6 || Math.abs(d.dy) > 1e-6) && base.hitObjects[k]!.kind === 'slider');
    if (i >= 0) {
      const a = base.hitObjects[i] as { path: { points: { x: number; y: number }[] } };
      const b = out.hitObjects[i] as { path: { points: { x: number; y: number }[] } };
      expect(b.path.points[0]!.x - a.path.points[0]!.x).toBeCloseTo(layout.stackOffsets[i]!.dx, 6);
    }
  });

  it('radio y temporización salen de propiedades reales del objeto oficial', () => {
    const layout = officialLayout(text, [])!;
    const official = new BeatmapDecoder().decode(text).result.createDroidPlayableBeatmap(ModUtil.deserializeMods([]));
    const first = official.hitObjects.objects[0]!;
    const originalPreempt = OfficialBeatmapDifficulty.difficultyRange(
      official.difficulty.ar,
      OfficialHitObject.preemptMax,
      OfficialHitObject.preemptMid,
      OfficialHitObject.preemptMin,
    );
    expect(layout.radius).toBeCloseTo(first.radius, 10);
    expect(first.radius).toBeCloseTo(OfficialHitObject.baseRadius * first.scale, 10);
    expect(layout.preempt).toBe(first.timePreempt);
    expect(layout.fadeIn).toBe(first.timeFadeIn);
    expect(layout.approachScaleRatio).toBeCloseTo(first.timePreempt / originalPreempt, 10);
    expect(layout.windows).toEqual({
      h300: official.hitWindow.greatWindow,
      h100: official.hitWindow.okWindow,
      h50: official.hitWindow.mehWindow,
    });
    expect(layout.radius).toBeCloseTo(droidRadius(parseBeatmap(text).difficulty.cs, () => false), 3);
  });

  it('sin stacks devuelve el mismo mapa y un texto inválido da null', () => {
    const base = parseBeatmap(text);
    expect(applyStacking(base, base.hitObjects.map(() => ({ dx: 0, dy: 0 })))).toBe(base);
    expect(officialLayout('no es un beatmap', [])).toBeNull();
  });
});
