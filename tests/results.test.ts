import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { danserTimeline, resultsAlpha } from '../src/engine/danserTimeline';
import { parseReplayFile } from '../src/replay/odr';
import { formatPlayedAt, markOf, thinGraph } from '../src/replay/results';
import { buildScene } from '../src/session';

const counts = (h300: number, h100: number, h50: number, misses: number) => ({ h300k: 0, h100k: 0, h300, h100, h50, misses });

describe('nota de osu!droid (StatisticV2.getMark)', () => {
  it('SS y S con H si hay HD o FL', () => {
    expect(markOf(counts(100, 0, 0, 0), [])).toBe('X');
    expect(markOf(counts(100, 0, 0, 0), [{ acronym: 'HD' }])).toBe('XH');
    expect(markOf(counts(95, 5, 0, 0), [{ acronym: 'FL' }])).toBe('SH');
  });

  it('umbrales estrictos como en el cliente', () => {
    expect(markOf(counts(90, 10, 0, 0), [])).toBe('A');
    expect(markOf(counts(95, 4, 1, 0), [])).toBe('A');
    expect(markOf(counts(91, 8, 0, 1), [])).toBe('A');
    expect(markOf(counts(80, 20, 0, 0), [])).toBe('B');
    expect(markOf(counts(70, 30, 0, 0), [])).toBe('C');
    expect(markOf(counts(60, 40, 0, 0), [])).toBe('D');
  });
});

describe('datos de resultados del replay de prueba', () => {
  const edr = new Uint8Array(readFileSync('tests/fixtures/bang-bang-rita-summers-mg_andy.edr'));
  const osu = new Uint8Array(readFileSync('tests/fixtures/bang-bang-class-of-09.osu'));
  const { replay } = parseReplayFile(edr);
  const r = buildScene(osu, replay, replay.mods).results!;

  it('usa los contadores guardados por el juego y la puntuación con multiplicador', () => {
    expect([r.h300, r.h100, r.h50, r.misses, r.maxCombo]).toEqual(
      [replay.stats.h300, replay.stats.h100, replay.stats.h50, replay.stats.misses, replay.stats.maxCombo]);
    expect(r.h300k).toBe(replay.stats.h300k);
    expect(r.score).toBe(15453683);
  });

  it('la nota coincide con la que guardó el juego en el .edr', () => {
    const entry = JSON.parse(new TextDecoder().decode(unzipSync(edr)['entry.json']!)) as { replaydata: { mark: string } };
    expect(r.mark).toBe(entry.replaydata.mark);
  });

  it('sliders, error y gráfica de vida', () => {
    expect(r.sliderTicks).toEqual([0, 0]); // este mapa no tiene ticks
    for (const [hit, total] of [r.sliderRepeats, r.sliderEnds]) {
      expect(total).toBeGreaterThan(0);
      expect(hit).toBeGreaterThan(0);
      expect(hit).toBeLessThanOrEqual(total);
    }
    expect(r.earlyError).toBeLessThanOrEqual(0);
    expect(r.lateError).toBeGreaterThanOrEqual(0);
    expect(r.hpGraph.length).toBeGreaterThan(20);
    expect(r.hpGraph.length).toBeLessThanOrEqual(100);
  });
});

describe('utilidades', () => {
  it('adelgaza la gráfica como danser (quita uno de cada dos empezando por el último)', () => {
    const out = thinGraph(Array.from({ length: 401 }, (_, i) => i));
    expect(out.length).toBeLessThanOrEqual(100);
    expect(out[out.length - 1]).toBe(397);
    expect(thinGraph([1, 2, 3])).toEqual([1, 2, 3]);
  });

  it('fecha en UTC', () => {
    expect(formatPlayedAt(0)).toBe('');
    expect(formatPlayedAt(Date.UTC(2025, 0, 2, 3, 4, 5))).toBe('2025-01-02 03:04:05 UTC');
  });
});

describe('línea de tiempo con resultados (scoreoverlay.go / player.go)', () => {
  const base = { firstTime: 1000, lastEndTime: 10000, preempt: 600, hit50: 150, breaks: [] };

  it('sin resultados no cambia', () => {
    const tl = danserTimeline({ ...base, rate: 1 });
    expect(tl.results).toBeNull();
    expect(tl.endMs).toBe(10150 + 5000);
  });

  it('+1 s, fundido de 0,25 s y panel de 5 s en tiempo real', () => {
    const tl = danserTimeline({ ...base, rate: 1.5, resultsSeconds: 5 });
    expect(tl.beatmapEnd).toBe(11150);
    expect(tl.fadeEnd).toBe(11400);
    expect(tl.results).toEqual({ at: 11400, fadeInEnd: 11400 + 750, fadeOutAt: 11400 + 8250, fadeOutEnd: 11400 + 9000 });
    expect(tl.endMs).toBe(11400 + 9150);
    expect(resultsAlpha(tl, 11400)).toBe(0);
    expect(resultsAlpha(tl, 11775)).toBeCloseTo(0.5);
    expect(resultsAlpha(tl, 15000)).toBe(1);
    expect(resultsAlpha(tl, tl.endMs)).toBe(0);
  });
});
