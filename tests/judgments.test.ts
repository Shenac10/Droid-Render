import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseBeatmap } from '../src/beatmap/parser';
import { parseEdr } from '../src/replay/odr';
import { buildJudgments, recentEvents, stateAt } from '../src/replay/judgments';
import { droidHitWindows } from '../src/replay/hitwindow';

const bm = parseBeatmap(readFileSync(new URL('./fixtures/bang-bang-class-of-09.osu', import.meta.url), 'utf8'));
const { entry, replay } = parseEdr(new Uint8Array(readFileSync(new URL('./fixtures/bang-bang-rita-summers-mg_andy.edr', import.meta.url))));
const ev = buildJudgments(bm, replay);
const objectEvents = ev.filter((event) => event.affectsAccuracy);
const missTime = droidHitWindows(bm.difficulty.od).h50;

describe('judgments', () => {
  it('mantiene un juicio de precisión por objeto y los contadores del replay', () => {
    const last = ev[ev.length - 1]!;
    expect(objectEvents.length).toBe(bm.hitObjects.length);
    expect([last.n300, last.n100, last.n50, last.misses]).toEqual([replay.stats.h300, replay.stats.h100, replay.stats.h50, replay.stats.misses]);
  });

  it('la precisión final coincide con la del entry.json', () => {
    expect(ev[ev.length - 1]!.accuracy).toBeCloseTo(entry!.replaydata.accuracy, 5);
  });

  it('reconstruye por separado reversas, finales y ticks desde el tickset', () => {
    const stats = entry!.replaydata;
    expect(ev.filter((e) => e.kind === 'sliderRepeat' && e.grade !== 'miss').length).toBe(stats.sliderRepeatHits);
    expect(ev.filter((e) => e.kind === 'sliderEnd' && e.grade !== 'miss').length).toBe(stats.sliderEndHits);
    expect(ev.filter((e) => e.kind === 'sliderTick' && e.grade !== 'miss').length).toBe(stats.sliderTickHits);
    expect(ev.some((e) => !e.affectsAccuracy)).toBe(true);
  });

  it('reconstruye el combo máximo exacto, sin romperlo por un nested miss', () => {
    expect(Math.max(...ev.map((event) => event.combo))).toBe(replay.stats.maxCombo);
  });

  it('alinea el tickset con ticks, reversas y final en orden cronológico', () => {
    const sliderIndex = bm.hitObjects.findIndex((object) => object.kind === 'slider');
    const sourceSlider = bm.hitObjects[sliderIndex]!;
    if (sourceSlider.kind !== 'slider') throw new Error('no hay slider en el fixture');
    const slider = {
      ...sourceSlider,
      tickTimes: [sourceSlider.time + 100],
      repeatTimes: [sourceSlider.time + 200],
      endTime: sourceSlider.time + 300,
    };
    const syntheticMap = {
      ...bm,
      hitObjects: bm.hitObjects.map((object, index) => index === sliderIndex ? slider : object),
    };
    const syntheticReplay = {
      ...replay,
      objects: replay.objects.map((result, index) => index === sliderIndex
        ? { ...result, accuracyMs: 0, tickset: [true, false, true], grade: 'h300' as const }
        : result),
    };
    const nested = buildJudgments(syntheticMap, syntheticReplay)
      .filter((event) => event.index === sliderIndex && !event.affectsAccuracy);
    expect(nested.map((event) => event.kind)).toEqual(['sliderTick', 'sliderRepeat', 'sliderEnd']);
    expect(nested.map((event) => event.grade)).toEqual(['h300', 'miss', 'h300']);

    // BitSet vacío de Java representa todos los eventos internos fallidos.
    const emptyBitSetReplay = {
      ...syntheticReplay,
      objects: syntheticReplay.objects.map((result, index) => index === sliderIndex
        ? { ...result, tickset: [] }
        : result),
    };
    const allMisses = buildJudgments(syntheticMap, emptyBitSetReplay)
      .filter((event) => event.index === sliderIndex && !event.affectsAccuracy);
    expect(allMisses.every((event) => event.grade === 'miss')).toBe(true);
  });

  it('muestra el juicio de cabeza del slider en su tiempo de toque, no al final', () => {
    for (const [index, object] of bm.hitObjects.entries()) {
      if (object.kind !== 'slider') continue;
      const result = replay.objects[index]!;
      const event = objectEvents.find((candidate) => candidate.index === index)!;
      const expected = result.grade === 'miss' ? object.time + missTime : object.time + result.accuracyMs;
      expect(event.time).toBeCloseTo(expected, 5);
    }
  });

  it('stateAt y recentEvents conservan los eventos temporales', () => {
    expect(stateAt(ev, -1)).toEqual({ combo: 0, accuracy: 1, score: 0, count: 0 });
    const mid = objectEvents[100]!.time;
    expect(stateAt(ev, mid).count).toBeGreaterThanOrEqual(101);
    expect(recentEvents(ev, mid, 500).some((e) => e.index === objectEvents[100]!.index && e.affectsAccuracy)).toBe(true);
    expect(recentEvents(ev, mid, 500).every((e) => e.time <= mid && e.time > mid - 500)).toBe(true);
  });
});
