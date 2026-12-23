import { describe, expect, it } from 'vitest';
import { droidDots, droidSmear, DROID_DOT_LIFE_MS } from '../src/engine/danserCursor';

const moving = (time: number) => ({ x: time, y: 0 });

describe('cursor osu!droid', () => {
  it('deja puntos separados que envejecen', () => {
    const dots = droidDots(1000, moving);
    expect(dots.length).toBeGreaterThan(10);
    expect(dots[1]!.x - dots[0]!.x).toBeCloseTo(1000 / 60);
    expect(dots[0]!.life).toBeLessThan(dots.at(-1)!.life);
    expect(1000 - dots[0]!.x).toBeLessThanOrEqual(DROID_DOT_LIFE_MS);
  });
  it('difumina solo cuando hay movimiento', () => {
    expect(droidSmear(1000, moving).length).toBeGreaterThan(10);
    expect(droidSmear(1000, () => ({ x: 5, y: 5 }))).toEqual([]);
  });
  it('no une el trazo anterior a un dedo recién apoyado', () => {
    expect(droidSmear(1000, (time) => (time < 1000 ? null : { x: 0, y: 0 }))).toEqual([]);
  });
});
