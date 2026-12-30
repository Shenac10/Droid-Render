import { describe, expect, it } from 'vitest';
import { ease, shortScore, transition } from '../src/engine/rollingDigits';

describe('dígitos rodantes', () => {
  it('localiza el último cambio', () => {
    const f = (t: number): number => (t < 1000 ? 1 : 2);
    expect(transition(f, 900).p).toBe(1);
    const tr = transition(f, 1075, 150);
    expect([tr.prev, tr.value]).toEqual([1, 2]);
    expect(tr.p).toBeCloseTo(0.5, 1);
    expect(transition(f, 1200, 150).p).toBe(1);
  });
  it('usa la curva ease', () => {
    expect(ease(0)).toBeCloseTo(0, 3);
    expect(ease(0.5)).toBeCloseTo(0.802, 2);
    expect(ease(1)).toBeCloseTo(1, 3);
  });
  it('abrevia la puntuación', () => {
    expect([417, 2850, 58500, 125000, 10_190_000].map(shortScore)).toEqual(['417', '2.8K', '58.5K', '125K', '10.1M']);
  });
});
