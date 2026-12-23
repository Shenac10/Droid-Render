import { describe, expect, it } from 'vitest';
import { parseRivals, strainCurve } from '../src/engine/extras';

describe('extras', () => {
  it('lee rivales y descarta líneas sin puntuación', () => {
    expect(parseRivals('Ana Ruiz 1200\nsin datos')).toEqual([{ name: 'Ana Ruiz', score: 1200 }]);
  });
  it('normaliza la curva a 1', () => {
    const curve = strainCurve([{ time: 0, pos: { x: 0, y: 0 } }, { time: 100, pos: { x: 100, y: 0 } }], 10);
    expect(Math.max(...curve)).toBe(1);
  });
});
