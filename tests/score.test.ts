import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseBeatmap } from '../src/beatmap/parser';
import { parseEdr } from '../src/replay/odr';
import { buildJudgments, stateAt } from '../src/replay/judgments';
import { droidHitWindows } from '../src/replay/hitwindow';

const bm = parseBeatmap(readFileSync(new URL('./fixtures/bang-bang-class-of-09.osu', import.meta.url), 'utf8'));
const { entry, replay } = parseEdr(new Uint8Array(readFileSync(new URL('./fixtures/bang-bang-rita-summers-mg_andy.edr', import.meta.url))));
const ev = buildJudgments(bm, replay, droidHitWindows(bm.difficulty.od));

describe('puntuación reconstruida', () => {
  it('termina exactamente en la puntuación guardada en el replay', () => {
    expect(ev[ev.length - 1]!.score).toBe(entry!.replaydata.score);
    expect(stateAt(ev, Infinity).score).toBe(replay.stats.score);
  });

  it('empieza en 0, nunca decrece y no se dispara al principio', () => {
    expect(stateAt(ev, -Infinity).score).toBe(0);
    for (let i = 1; i < ev.length; i++) expect(ev[i]!.score).toBeGreaterThanOrEqual(ev[i - 1]!.score);
    expect(ev[10]!.score).toBeLessThan(replay.stats.score * 0.01);
  });

  it('crece más rápido con combo alto (bonus por combo)', () => {
    const early = ev[40]!.score - ev[20]!.score;
    const late = ev[ev.length - 60]!.score - ev[ev.length - 80]!.score;
    expect(late).toBeGreaterThan(early);
  });
});
