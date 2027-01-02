import { describe, expect, it } from 'vitest';
import { keyLanes, type FingerEvent } from '../src/replay/types';

describe('keyLanes con zonas de stream', () => {
  it('asigna k1 arriba y k2 abajo aunque Android intercambie los ids, y k3 al que apunta', () => {
    const fingers: FingerEvent[][] = [[], [], []];
    const tap = (id: number, time: number, x: number, y: number): void => {
      fingers[id]!.push({ time, type: 'down', x, y }, { time: time + 40, type: 'up', x, y });
    };
    for (let i = 0; i < 100; i++) {
      tap(i % 7 ? 1 : 2, i * 200, -20, 110);
      tap(i % 7 ? 2 : 1, i * 200 + 90, -110, 280);
      if (i % 2) tap(0, i * 200 + 150, 200 + ((i * 97) % 300), (i * 61) % 360);
    }
    const downs = keyLanes(fingers).map((l) => l.filter((e) => e.type === 'down'));
    expect(downs.map((l) => l.length)).toEqual([100, 100, 50]);
    expect(downs[0]!.every((e) => e.y === 110)).toBe(true);
  });
});
