import { describe, expect, it } from 'vitest';
import { neededRotations, sampleSteps, spinnerProgress, spinnerTurns, SPINNER_STEP_MS } from '../src/engine/spinnerProgress';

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

describe('giro acumulado del spinner', () => {
  it('no se reinicia al levantar el dedo e interpola entre pasos', () => {
    const turns = spinnerTurns(0, 1000, (t) => (t > 400 && t < 600 ? null : (t / 1000) * Math.PI * 4));
    expect(turns[turns.length - 1]!).toBeGreaterThan(Math.PI * 2.5);
    for (let i = 1; i < turns.length; i++) expect(turns[i]!).toBeGreaterThanOrEqual(turns[i - 1]!);
    expect(sampleSteps([0, 10], SPINNER_STEP_MS / 2)).toBeCloseTo(5);
    expect(sampleSteps([0, 10], -5)).toBe(0);
  });
});
