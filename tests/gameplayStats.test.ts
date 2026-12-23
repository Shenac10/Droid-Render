import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseBeatmap } from '../src/beatmap/parser';
import { parseEdr } from '../src/replay/odr';
import { applyModsToMap, computeModEffects } from '../src/replay/mods';
import { buildStatTimeline, statsAt } from '../src/replay/gameplayStats';
import { modScoreMultiplier } from '../src/replay/scoreMultiplier';
import { RollingSeries } from '../src/engine/rolling';

const base = parseBeatmap(readFileSync(new URL('./fixtures/bang-bang-class-of-09.osu', import.meta.url), 'utf8'));
const { entry, replay } = parseEdr(new Uint8Array(readFileSync(new URL('./fixtures/bang-bang-rita-summers-mg_andy.edr', import.meta.url))));
const fx = computeModEffects(base.difficulty, replay.mods);
const map = applyModsToMap(base, fx);
const tl = buildStatTimeline(map, replay, replay.mods, fx);

describe('estadísticas nativas (port de StatisticV2)', () => {
  it('la puntuación base final coincide EXACTAMENTE con la guardada en el replay', () => {
    expect(tl.final.rawScore).toBe(replay.stats.score);
    expect(tl.final.rawScore).toBe(entry!.replaydata.score);
  });

  it('combo máximo y contadores coinciden con el replay', () => {
    const f = tl.final;
    expect(f.maxCombo).toBe(replay.stats.maxCombo);
    expect([f.n300, f.n100, f.n50, f.misses]).toEqual([replay.stats.h300, replay.stats.h100, replay.stats.h50, replay.stats.misses]);
    expect(f.n100k).toBe(replay.stats.h100k);
    expect(f.sliderHeadHits).toBe(entry!.replaydata.sliderHeadHits);
    expect(f.sliderRepeatHits).toBe(entry!.replaydata.sliderRepeatHits);
    expect(f.sliderEndHits).toBe(entry!.replaydata.sliderEndHits);
    expect(f.accuracy).toBeCloseTo(entry!.replaydata.accuracy, 6);
  });

  it('la puntuación del HUD aplica el multiplicador de mods (HD 1,06 × velocidad 1,05)', () => {
    const m = modScoreMultiplier(replay.mods, base.difficulty, fx.od, fx.rate);
    expect(m).toBeCloseTo(1.06 * (1 + 0.05 * 0.46), 9);
    expect(tl.final.score).toBe(Math.round(replay.stats.score * m));
  });

  it('la puntuación nunca decrece y empieza en 0', () => {
    expect(statsAt(tl, -Infinity).score).toBe(0);
    for (let i = 1; i < tl.snaps.length; i++) expect(tl.snaps[i]!.rawScore).toBeGreaterThanOrEqual(tl.snaps[i - 1]!.rawScore);
  });
});

describe('contador rodante (RollingCounter, OutQuad 1 s)', () => {
  const r = new RollingSeries([{ time: 1000, value: 100 }, { time: 1500, value: 300 }], 0);
  it('mantiene el valor inicial antes del primer cambio', () => expect(r.at(0)).toBe(0));
  it('llega al objetivo tras 1 s si no hay más cambios', () => {
    expect(r.at(1000)).toBe(0);
    expect(r.at(1250)).toBeCloseTo(100 * (0.25 * 1.75), 9); // OutQuad(0.25)
  });
  it('un cambio a mitad de recorrido parte del valor actual', () => {
    const at1500 = 100 * (0.5 * 1.5);
    expect(r.at(1500)).toBeCloseTo(at1500, 9);
    expect(r.at(2500)).toBeCloseTo(300, 9);
  });
});

describe('UR y offset medio (StatisticV2.addHitOffset)', () => {
  it('el UR incremental coincide con 10 × desviación estándar poblacional de los desfases', async () => {
    const { Statistic } = await import('../src/replay/statistic');
    const s = new Statistic({ diffModifier: 1, modScoreMultiplier: 1, healthDrain: 5, canFail: false });
    const xs = [12, -8, 30, -22, 5, 0, 17, -3];
    for (const x of xs) s.addHitOffset(x);
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length);
    expect(s.unstableRate).toBeCloseTo(10 * sd, 9);
    expect(s.averageHitOffset).toBeCloseTo(mean, 9);
  });

  it('con un solo golpe el UR es 0 y el offset medio es ese golpe', async () => {
    const { Statistic } = await import('../src/replay/statistic');
    const s = new Statistic({ diffModifier: 1, modScoreMultiplier: 1, healthDrain: 5, canFail: false });
    s.addHitOffset(-14);
    expect(s.unstableRate).toBe(0);
    expect(s.averageHitOffset).toBe(-14);
  });

  it('en el replay de prueba el UR final es positivo y coherente con los golpes dentro de la ventana', () => {
    expect(tl.final.unstableRate).toBeGreaterThan(20);
    expect(tl.final.unstableRate).toBeLessThan(600);
    expect(Math.abs(tl.final.averageHitOffset)).toBeLessThan(fx.windows.h50);
    expect(statsAt(tl, -Infinity).unstableRate).toBe(0);
  });
});
