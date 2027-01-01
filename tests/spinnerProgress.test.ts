import { describe, expect, it } from 'vitest';
import { neededRotations, sampleSteps, spinnerBonusTimes, spinnerProgress, spinnerTurns, SPINNER_STEP_MS } from '../src/engine/spinnerProgress';

describe('spinnerProgress (GameplaySpinner de osu!droid)', () => {
  it('calcula las vueltas necesarias según OD', () => {
    expect(neededRotations(10, 2000)).toBe(8);
    expect(neededRotations(5, 10)).toBe(0.1);
  });
  it('avanza al girar y se queda en 0 sin tocar', () => {
    const spin = spinnerProgress(0, 1000, 3, (t) => (t / 1000) * Math.PI * 8);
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

describe('spinner como en osu! de PC', () => {
  const spin = (t: number): number => (t / 1000) * Math.PI * 8; // 4 vueltas por segundo
  it('respeta el veredicto del replay', () => {
    expect(spinnerProgress(0, 1000, 8, spin, true).at(-1)!).toBeCloseTo(1);
    expect(spinnerProgress(0, 1000, 2, spin, false).at(-1)!).toBeLessThan(1);
  });
  it('da un bonus por cada vuelta extra', () => {
    expect(spinnerBonusTimes(0, spinnerProgress(0, 2000, 4, spin), 4)).toHaveLength(3);
  });
});
