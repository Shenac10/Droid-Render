import { describe, expect, it } from 'vitest';
import { neededRotations, spinnerProgress } from '../src/engine/spinnerProgress';

describe('spinnerProgress (GameplaySpinner de osu!droid)', () => {
  it('calcula las vueltas necesarias según OD', () => {
    expect(neededRotations(10, 2000)).toBe(8);
    expect(neededRotations(5, 10)).toBe(0.1);
  });
  it('avanza al girar y se queda en 0 sin tocar', () => {
    const spin = spinnerProgress(0, 1000, 4, (t) => (t / 1000) * Math.PI * 8);
    expect(spin.at(-1)!).toBeGreaterThan(1);
    expect(spinnerProgress(0, 1000, 4, () => null).at(-1)).toBe(0);
  });
});
