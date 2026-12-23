import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseBeatmap } from '../src/beatmap/parser';
import { parseEdr } from '../src/replay/odr';
import { FingerTrack } from '../src/replay/types';

describe('FingerTrack', () => {
  const ft = new FingerTrack([
    [
      { time: 100, type: 'down', x: 0, y: 0 },
      { time: 200, type: 'move', x: 100, y: 50 },
      { time: 300, type: 'up', x: 100, y: 50 },
      { time: 500, type: 'down', x: 10, y: 10 },
      { time: 600, type: 'up', x: 10, y: 10 },
    ],
    [{ time: 150, type: 'down', x: 5, y: 5 }, { time: 250, type: 'up', x: 5, y: 5 }],
  ]);

  it('no hay cursor antes del down, tras el up ni entre toques', () => {
    expect(ft.fingerAt(0, 50)).toBeNull();
    expect(ft.fingerAt(0, 300)).toBeNull();
    expect(ft.fingerAt(0, 400)).toBeNull();
    expect(ft.fingerAt(0, 700)).toBeNull();
  });

  it('interpola mientras el dedo se mueve y mantiene posición en un down aislado', () => {
    expect(ft.fingerAt(0, 150)).toEqual({ id: 0, x: 50, y: 25 });
    expect(ft.fingerAt(0, 550)).toEqual({ id: 0, x: 10, y: 10 });
  });

  it('soporta varios dedos a la vez', () => {
    expect(ft.activeAt(200).map((f) => f.id)).toEqual([0, 1]);
    expect(ft.activeAt(400)).toEqual([]);
  });

  it('con el replay real hay un dedo en cada hit y huecos sin cursor', () => {
    const bm = parseBeatmap(readFileSync(new URL('./fixtures/bang-bang-class-of-09.osu', import.meta.url), 'utf8'));
    const { replay } = parseEdr(new Uint8Array(readFileSync(new URL('./fixtures/bang-bang-rita-summers-mg_andy.edr', import.meta.url))));
    const t = new FingerTrack(replay.pointers);
    let withFinger = 0;
    let total = 0;
    bm.hitObjects.forEach((o, i) => {
      const r = replay.objects[i]!;
      if (o.kind === 'spinner' || r.grade !== 'h300') return;
      total++;
      if (t.activeAt(o.time + r.accuracyMs + 1).length > 0) withFinger++;
    });
    expect(withFinger / total).toBeGreaterThan(0.99);
    let empty = 0;
    for (let ms = 19000; ms < 120000; ms += 100) if (t.activeAt(ms).length === 0) empty++;
    expect(empty).toBeGreaterThan(0); // hay momentos sin dedo en pantalla
  });
});
