import { FingerTrack } from '../src/replay/types';
import { describe, expect, it } from 'vitest';
import { parseBeatmap } from '../src/beatmap/parser';
import { demoBeatmapText } from '../src/demo';
import { generateAutoplay } from '../src/replay/autoplay';
import { CursorTrack } from '../src/replay/types';

describe('CursorTrack', () => {
  const track = new CursorTrack([
    { time: 0, x: 0, y: 0, keys: 0 },
    { time: 100, x: 100, y: 50, keys: 1 },
    { time: 200, x: 200, y: 0, keys: 0 },
  ]);

  it('interpola linealmente', () => {
    const c = track.cursorAt(50);
    expect(c.x).toBeCloseTo(50, 5);
    expect(c.y).toBeCloseTo(25, 5);
  });

  it('satura antes y después del rango', () => {
    expect(track.cursorAt(-10).x).toBe(0);
    expect(track.cursorAt(999).x).toBe(200);
  });

  it('down viene del frame anterior', () => {
    expect(track.cursorAt(150).down).toBe(true);
    expect(track.cursorAt(50).down).toBe(false);
  });
});

describe('autoplay', () => {
  const map = parseBeatmap(demoBeatmapText());
  const replay = generateAutoplay(map);
  const track = new CursorTrack(replay.frames);

  it('genera frames ordenados', () => {
    for (let i = 1; i < replay.frames.length; i++) {
      expect(replay.frames[i]!.time).toBeGreaterThan(replay.frames[i - 1]!.time);
    }
  });

  it('el cursor está sobre cada círculo en su momento de hit', () => {
    for (const o of map.hitObjects) {
      if (o.kind !== 'circle') continue;
      const c = track.cursorAt(o.time);
      expect(Math.hypot(c.x - o.pos.x, c.y - o.pos.y)).toBeLessThan(1);
    }
  });

  it('el cursor sigue la bola del slider', () => {
    for (const o of map.hitObjects) {
      if (o.kind !== 'slider') continue;
      const mid = o.time + o.slideDuration * 0.5;
      const expected = o.path.positionAt(0.5);
      const c = track.cursorAt(mid);
      expect(Math.hypot(c.x - expected.x, c.y - expected.y)).toBeLessThan(3);
    }
  });
});

describe('BPM por dedo', () => {
  const downs = (times: number[]) => new FingerTrack([times.map((time) => ({ time, type: 'down' as const, x: 0, y: 0 }))]);
  it('promedia los últimos 5 valores y aplica la velocidad', () => {
    expect(downs([0, 100, 250, 400, 550, 700, 850]).tapBpm(0, 850, 1)).toBe(200);
    expect(downs([0, 225, 450]).tapBpm(0, 450, 1.5)).toBe(200);
  });
  it('empieza de nuevo tras una pausa', () => {
    expect(downs([0, 150, 3000, 3150]).tapBpm(0, 3150, 1)).toBe(106);
  });
  it('vuelve a 0 tras una pausa', () => {
    expect(downs([0, 150]).tapBpm(0, 3000, 1)).toBe(0);
  });
});

describe('carriles en full drag', () => {
  const press = (time: number, x: number, y: number, dur = 50) =>
    [{ time, type: 'down' as const, x, y }, { time: time + dur, type: 'up' as const, x, y }];
  it('reparte los toques por posición aunque compartan id', () => {
    const drag = [{ time: 0, type: 'down' as const, x: 0, y: 0 }, { time: 900, type: 'move' as const, x: 600, y: 0 }, { time: 1000, type: 'up' as const, x: 600, y: 0 }];
    const track = new FingerTrack([drag, [...press(100, -60, 260), ...press(300, -60, 40), ...press(500, -60, 260)], press(200, -60, 45)]);
    expect([0, 1, 2].map((id) => track.lanes.pressCount(id, 1000))).toEqual([2, 2, 1]);
  });
});
