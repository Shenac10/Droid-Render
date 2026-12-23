import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseBeatmap } from '../src/beatmap/parser';
import { parseEdr } from '../src/replay/odr';
import { applyModsToMap, computeModEffects } from '../src/replay/mods';
import { buildStatTimeline } from '../src/replay/gameplayStats';
import { buildPpTimeline, performanceOptions } from '../src/replay/ppTimeline';

const osuText = readFileSync(new URL('./fixtures/bang-bang-class-of-09.osu', import.meta.url), 'utf8');
const base = parseBeatmap(osuText);
const { replay } = parseEdr(new Uint8Array(readFileSync(new URL('./fixtures/bang-bang-rita-summers-mg_andy.edr', import.meta.url))));
const fx = computeModEffects(base.difficulty, replay.mods);
const map = applyModsToMap(base, fx);
const tl = buildStatTimeline(map, replay, replay.mods, fx);
const pp = buildPpTimeline(osuText, replay.mods, tl)!;

describe('contador de dpp (HUDPPCounter)', () => {
  it('hay una muestra por cada resultado de objeto, en orden cronológico', () => {
    expect(tl.ppSamples.length).toBe(map.hitObjects.length);
    expect(pp.samples.length).toBe(map.hitObjects.length);
    for (let i = 1; i < pp.samples.length; i++) expect(pp.samples[i]!.time).toBeGreaterThanOrEqual(pp.samples[i - 1]!.time);
  });

  it('el dpp es finito, no negativo y crece de forma general a lo largo de la partida', () => {
    for (const s of pp.samples) { expect(Number.isFinite(s.value)).toBe(true); expect(s.value).toBeGreaterThanOrEqual(0); }
    const q = (k: number): number => pp.samples[Math.floor((pp.samples.length - 1) * k)]!.value;
    expect(q(0.9)).toBeGreaterThan(q(0.3));
  });

  it('el dpp final coincide con calcular el PP del replay completo con la librería oficial', () => {
    // Regresión: 4 finales de slider soltados (sliderEndHits 342 de 346), sin ticks fallados, 1 miss.
    expect(pp.final).toBeCloseTo(251.60198275260524, 6);
  });

  it('los fallos de slider salen de las cuentas anidadas, como DroidPerformanceCalculationParameters.populate', () => {
    const o = performanceOptions({ ...tl.final, sliderHeadHits: 10, sliderTickHits: 3, sliderRepeatHits: 2, sliderEndHits: 8 }, 12, 5, 4);
    expect(o.sliderEndsDropped).toBe(12 - 8);
    expect(o.sliderTicksMissed).toBe(12 + 5 + 4 - (10 + 3 + 2));
  });

  it('devuelve null (en vez de lanzar) con un .osu inválido', () => {
    expect(buildPpTimeline('esto no es un beatmap', replay.mods, tl)).toBeNull();
  });
});
