import { describe, expect, it } from 'vitest';
import { danserCircle, danserFollow, danserFollowPoints, danserReverse, danserFollowState, danserTick } from '../src/engine/danserStyle';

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

describe('slider danser', () => {
  const o = { time: 1000, span: 500, slides: 3, preempt: 600, hit: true };
  it('la flecha de reversa se expande al invertir y luego desaparece', () => {
    const at = danserReverse(1620, { ...o, atEnd: true })!;
    expect(at.scale).toBeGreaterThan(1);
    expect(at.alpha).toBeCloseTo(0.5);
    expect(danserReverse(1800, { ...o, atEnd: true })).toBeNull();
  });
  it('el follow circle crece y se va al perder el slider', () => {
    const state = danserFollowState(1300, 1000, 2000, [], (time) => time < 1250);
    expect(state.scale).toBeGreaterThan(1);
    expect(state.alpha).toBeLessThan(1);
    expect(danserFollowState(1500, 1000, 2000, [], (time) => time < 1250).alpha).toBe(0);
  });
  it('el tick rebota y desaparece en su instante', () => {
    const tick = { tick: 1300, time: 1000, span: 500, preempt: 600, hidden: false };
    expect(danserTick(1299, tick)).toEqual({ alpha: 1, scale: 1 });
    expect(danserTick(1300, tick).alpha).toBe(0);
  });
});
