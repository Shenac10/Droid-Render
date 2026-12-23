import { describe, expect, it } from 'vitest';
import { droidSmear } from '../src/engine/danserCursor';

const moving = (time: number) => ({ x: time, y: 0 });

describe('cursor osu!droid', () => {
  it('difumina solo cuando hay movimiento', () => {
    expect(droidSmear(1000, moving).length).toBeGreaterThan(10);
    expect(droidSmear(1000, () => ({ x: 5, y: 5 }))).toEqual([]);
  });
  it('no une el trazo anterior a un dedo recién apoyado', () => {
    expect(droidSmear(1000, (time) => (time < 1000 ? null : { x: 0, y: 0 }))).toEqual([]);
  });
});
