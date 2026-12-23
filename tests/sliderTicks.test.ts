import { describe, expect, it } from 'vitest';
import { sliderTickPosition } from '../src/engine/sliderTicks';

describe('osu!droid slider tick placement', () => {
  const slider = { time: 1000, slideDuration: 800, slides: 3 };

  it('maps ticks forward on the first span', () => {
    expect(sliderTickPosition(slider, 1200)).toMatchObject({ progress: 0.25, spanIndex: 0, spanProgress: 0.25 });
  });

  it('reverses tick positions on odd spans', () => {
    expect(sliderTickPosition(slider, 2400)).toMatchObject({ progress: 0.25, spanIndex: 1, spanProgress: 0.75 });
  });

  it('returns to forward positions on the third span', () => {
    expect(sliderTickPosition(slider, 3000)).toMatchObject({ progress: 0.5, spanIndex: 2, spanProgress: 0.5 });
  });

  it('rejects invalid duration and times outside the slider', () => {
    expect(sliderTickPosition({ ...slider, slideDuration: 0 }, 1100)).toBeNull();
    expect(sliderTickPosition(slider, 999)).toBeNull();
    expect(sliderTickPosition(slider, 3401)).toBeNull();
  });
});
