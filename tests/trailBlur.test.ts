import { describe, expect, it } from 'vitest';
import { resultsSecondsOf, gameplayConfig } from '../src/engine/gameplayConfig';
import { trailTaps } from '../src/engine/trailBlur';

describe('estela y resultados', () => {
  it('sin desenfoque queda una sola marca', () => {
    expect(trailTaps(false)).toEqual([[0, 1]]);
    expect(trailTaps(true).length).toBeGreaterThan(1);
  });
  it('los resultados se pueden quitar', () => {
    expect(resultsSecondsOf(gameplayConfig())).toBe(5);
    expect(resultsSecondsOf(gameplayConfig({ showResults: false }))).toBe(0);
  });
});
