import { describe, expect, it } from 'vitest';
import { danserCircle, danserFollow, danserFollowPoints } from '../src/engine/danserStyle';

const base = { time: 1000, preempt: 600, fadeIn: 400, hidden: false, judge: null };

describe('estilo danser', () => {
  it('approach 4→1 con alfa máximo 0,9', () => {
    expect(danserCircle(400, base).approachScale).toBe(4);
    expect(danserCircle(1000, base)).toMatchObject({ approachScale: 1, approachAlpha: 0.9 });
  });
  it('al golpear crece a 1,4 en 240 ms y el número se va en 60 ms', () => {
    const judge = { time: 1000, hit: true };
    expect(danserCircle(1060, { ...base, judge }).numberAlpha).toBe(0);
    expect(danserCircle(1240, { ...base, judge })).toMatchObject({ alpha: 0, scale: 1.4 });
  });
  it('follow circle sale en 200 ms hasta 0,8', () => {
    expect(danserFollow(2200, 1000, 2000, [])).toEqual({ alpha: 0, scale: 0.8 });
  });
  it('los follow points dejan margen en ambos extremos', () => {
    const points = danserFollowPoints(900, { x: 0, y: 0, time: 1000 }, { x: 200, y: 0, time: 1500 }, 400);
    expect(points.length).toBeGreaterThan(0);
    expect(points.every((p) => p.x > 0 && p.x < 168)).toBe(true);
  });
});
