import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseBeatmap } from '../src/beatmap/parser';
import { parseEdr, type Mod } from '../src/replay/odr';
import { applyModsToMap, computeModEffects, flashlightRadius, hiddenAlpha } from '../src/replay/mods';
import { buildJudgments } from '../src/replay/judgments';
import { demoBeatmapText } from '../src/demo';

const bm = parseBeatmap(readFileSync(new URL('./fixtures/bang-bang-class-of-09.osu', import.meta.url), 'utf8'));
const { replay } = parseEdr(new Uint8Array(readFileSync(new URL('./fixtures/bang-bang-rita-summers-mg_andy.edr', import.meta.url))));
const m = (...a: string[]): Mod[] => a.map((acronym) => ({ acronym }));
const diff = { hp: 5, cs: 4, od: 8, ar: 9, sliderMultiplier: 1.4, sliderTickRate: 1 };

describe('computeModEffects', () => {
  it('sin mods: radio de droid, AR y OD sin cambios', () => {
    const fx = computeModEffects(diff, []);
    expect(fx.rate).toBe(1);
    expect(fx.preempt).toBe(600); // AR 9, truncado como difficultyRangeInt()
    expect(fx.fadeIn).toBe(400); // HitObject.timeFadeIn
    expect(fx.approachScaleRatio).toBe(1);
    expect(fx.od).toBe(8);
    expect(fx.radius).toBeGreaterThan(50);
    expect(fx.applied).toEqual([]);
  });

  it('EZ reduce AR/OD a la mitad y agranda los círculos; HR sube AR/OD (tope 10) y los encoge', () => {
    const base = computeModEffects(diff, []);
    const ez = computeModEffects(diff, m('EZ'));
    const hr = computeModEffects(diff, m('HR'));
    expect(ez.od).toBe(4);
    expect(ez.ar).toBeCloseTo(4.5, 5);
    expect(ez.radius).toBeGreaterThan(base.radius);
    expect(hr.od).toBe(10);
    expect(hr.preempt).toBe(450); // ModHardRock limita AR a 10
    expect(hr.fadeIn).toBe(400);
    expect(hr.radius).toBeLessThan(base.radius);
    expect(hr.flip).toBe(true);
  });

  it('AR > 10 extiende el preempt como en HitObject.applyDefaults()', () => {
    const beyondTen = computeModEffects({ ...diff, ar: 11 }, []);
    expect(beyondTen.preempt).toBe(300);
    expect(beyondTen.fadeIn).toBeCloseTo(400 * 300 / 450, 8);
  });

  it('con AR fraccionario reproduce el truncado de timePreempt y la escala inicial del approach circle', () => {
    // AR 9,25 -> 562,5 ms sin truncar; el HitObject oficial usa 562 ms.
    const fractional = computeModEffects({ ...diff, ar: 9.25 }, []);
    expect(fractional.preempt).toBe(562);
    expect(fractional.fadeIn).toBe(400);
    expect(fractional.approachScaleRatio).toBeCloseTo(562 / 562.5, 10);
    expect(3 * fractional.approachScaleRatio).toBeCloseTo(3 * (562 / 562.5), 10);
  });

  it('RE y SC cambian el radio; PR cambia las ventanas', () => {
    const base = computeModEffects(diff, []);
    expect(computeModEffects(diff, m('SC')).radius).toBeLessThan(base.radius);
    expect(computeModEffects(diff, m('RE')).radius).toBeGreaterThan(base.radius);
    expect(computeModEffects(diff, m('RE')).od).toBe(4);
    expect(computeModEffects(diff, m('PR')).windows.h300).toBeLessThan(base.windows.h300);
  });

  it('velocidad: DT/NC 1.5, HT 0.75 y no altera la ventana de hit ni el preempt', () => {
    const base = computeModEffects(diff, []);
    for (const [mod, rate] of [['DT', 1.5], ['NC', 1.5], ['HT', 0.75]] as const) {
      const fx = computeModEffects(diff, m(mod));
      expect(fx.rate).toBe(rate);
      expect(fx.windows).toEqual(base.windows);
      expect(fx.preempt).toBe(base.preempt);
    }
  });

  it('mods sin efecto visual se aceptan y se listan; HD/FL activan banderas', () => {
    const fx = computeModEffects(diff, m('NF', 'SD', 'PF', 'V2', 'TD', 'AT', 'RX', 'AP', 'HD', 'FL', 'XYZ'));
    expect(fx.ignored).toEqual(['NF', 'SD', 'PF', 'V2', 'TD', 'AT', 'RX', 'AP', 'XYZ']);
    expect(fx.applied).toEqual(['HD', 'FL']);
    expect(fx.hidden && fx.flashlight).toBe(true);
  });

  it('el replay real (CS 1.05x + HD): rate 1.05 y ~95% de los 300 dentro del radio de droid', () => {
    const fx = computeModEffects(bm.difficulty, replay.mods);
    expect(fx.rate).toBeCloseTo(1.05, 5);
    expect(fx.hidden).toBe(true);
    const downs = replay.pointers.flatMap((p) => p.filter((e) => e.type === 'down'));
    let inside = 0;
    let total = 0;
    bm.hitObjects.forEach((o, i) => {
      const r = replay.objects[i]!;
      if (o.kind === 'spinner' || r.grade !== 'h300') return;
      const d = downs.find((e) => Math.abs(e.time - (o.time + r.accuracyMs)) <= 1);
      if (!d) return;
      total++;
      if (Math.hypot(d.x - o.pos.x, d.y - o.pos.y) <= fx.radius) inside++;
    });
    expect(inside / total).toBeGreaterThan(0.93);
  });

  it('los juicios usan las ventanas con mods y siguen coincidiendo con el replay', () => {
    const fx = computeModEffects(bm.difficulty, replay.mods);
    const ev = buildJudgments(bm, replay, fx.windows);
    expect(ev[ev.length - 1]!.n300).toBe(replay.stats.h300);
  });
});

describe('applyModsToMap / HD / FL', () => {
  it('HR voltea y objetos y trayectoria de sliders; sin HR devuelve el mismo mapa', () => {
    const demo = parseBeatmap(demoBeatmapText());
    expect(applyModsToMap(demo, computeModEffects(demo.difficulty, []))).toBe(demo);
    const flipped = applyModsToMap(demo, computeModEffects(demo.difficulty, m('HR')));
    flipped.hitObjects.forEach((o, i) => {
      const src = demo.hitObjects[i]!;
      expect(o.pos.y).toBe(384 - src.pos.y);
      expect(o.time).toBe(src.time);
      if (o.kind === 'slider' && src.kind === 'slider') {
        expect(o.path.points[0]!.y).toBe(384 - src.path.points[0]!.y);
        expect(o.path.length).toBeCloseTo(src.path.length, 6);
      }
    });
    expect(applyModsToMap(flipped, computeModEffects(demo.difficulty, m('HR'))).hitObjects[0]!.pos.y).toBe(demo.hitObjects[0]!.pos.y);
  });

  it('HD: aparece, llega al máximo y se desvanece antes del hit', () => {
    const pre = 600;
    expect(hiddenAlpha(1000 - pre - 10, 1000, pre)).toBe(0);
    expect(hiddenAlpha(1000 - pre + 0.4 * pre, 1000, pre)).toBeCloseTo(1, 5);
    expect(hiddenAlpha(1000 - 0.2 * pre, 1000, pre)).toBe(0);
  });

  it('FL: la luz se reduce con el combo', () => {
    expect(flashlightRadius(0)).toBeGreaterThan(flashlightRadius(100));
    expect(flashlightRadius(100)).toBeGreaterThan(flashlightRadius(200));
  });
});
