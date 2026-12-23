import { describe, expect, it } from 'vitest';
import { danserCursorColors, danserTrail, expandScale, trailParticle } from '../src/engine/danserCursor';

describe('cursor de danser', () => {
  const moving = (t: number) => ({ x: t * 0.5, y: 0 });
  it('pone un punto por osu!px y es determinista', () => {
    const points = danserTrail(3000, moving);
    expect(points.length).toBeGreaterThan(100);
    expect(points[points.length - 1]!.x - points[points.length - 2]!.x).toBeCloseTo(1);
    expect(danserTrail(3000, moving)).toEqual(points);
  });
  it('la estela se consume al levantar el dedo', () => {
    const lifted = (t: number) => (t < 2000 ? moving(t) : null);
    expect(danserTrail(2100, lifted).length).toBeLessThan(danserTrail(2000, moving).length);
    expect(danserTrail(3900, lifted)).toHaveLength(0);
  });
  it('adelgaza y desvanece la cola', () => {
    expect(trailParticle(0, 100, 100, 0.4)).toEqual({ scale: 0.4, alpha: 0 });
    expect(trailParticle(100, 100, 100, 0.4)).toEqual({ scale: 1, alpha: 1 });
  });
  it('rota el color 8° por segundo', () => {
    expect(danserCursorColors(0, 0).main).toBe(0xff0000);
    expect(danserCursorColors(7500, 0).main).toBe(0xffff00);
  });
});

describe('CursorExpand de danser', () => {
  it('crece a 1,3 en 100 ms al pulsar y vuelve al soltar', () => {
    expect([0, 50, 100, 500].map((t) => expandScale(t, 0, null))).toEqual([1, 1.15, 1.3, 1.3]);
    expect(expandScale(250, 0, 200)).toBeCloseTo(1.15);
    expect(expandScale(400, 0, 200)).toBeCloseTo(1);
    expect(expandScale(10, null, null)).toBe(1);
  });
});
