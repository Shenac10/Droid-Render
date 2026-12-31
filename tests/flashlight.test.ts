import { describe, expect, it } from 'vitest';
import { flashlightPath, flashlightScale } from '../src/engine/flashlight';

describe('flashlight', () => {
  const a = [{ time: 0, type: 'down' as const, x: 100, y: 100 }];
  const b = [{ time: 500, type: 'down' as const, x: 400, y: 300 }];

  it('una sola luz: se queda con el dedo apoyado y pasa al más cercano al golpear', () => {
    const path = flashlightPath([a, b], [{ time: 700, x: 400, y: 300 }, { time: 1000, x: 100, y: 100 }], 0.12);
    expect(path(650).x).toBeCloseTo(100, 0);
    expect(path(980).x).toBeCloseTo(400, -1);
    expect(path(1010).x).toBeLessThan(400);
    expect(path(1010).x).toBeGreaterThan(100);
  });

  it('cambia de tamaño con el combo y los descansos', () => {
    const size = (t: number, combo: number) => flashlightScale(t, combo, [{ start: 1000, end: 5000 }], 9000, 1, true);
    expect(size(0, 0)).toBe(1);
    expect(size(0, 250)).toBeCloseTo(0.8);
    expect(size(3000, 100)).toBeCloseTo(1.5);
  });
});
