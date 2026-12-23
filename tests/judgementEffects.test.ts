import { describe, expect, it } from 'vitest';
import { burstTransform, judgementTransform } from '../src/engine/judgementEffects';

describe('efectos de juicio de osu!droid', () => {
  it('el burst crece a 1,4 y desaparece en 240 ms', () => {
    expect(burstTransform(0)).toEqual({ scale: 1, alpha: 1 });
    expect(burstTransform(240)).toEqual({ scale: 1.4, alpha: 0 });
  });
  it('el juicio entra, rebota y termina a los 1220 ms', () => {
    expect(judgementTransform(0, false, false).scale).toBeCloseTo(0.6);
    expect(judgementTransform(96, false, false).scale).toBeCloseTo(1.1);
    expect(judgementTransform(400, false, false)).toMatchObject({ scale: 1, alpha: 1 });
    expect(judgementTransform(1220, false, false).alpha).toBe(0);
  });
  it('el miss cae de -5 a 80', () => {
    expect(judgementTransform(0, true, false).y).toBe(-5);
    expect(judgementTransform(1100, true, false).y).toBeCloseTo(80);
  });
});

import { judgementNames } from '../src/replay/judgments';

describe('variantes g/k', () => {
  const objects = [true, false, true, false, true, false].map((newCombo) => ({ newCombo }));
  it('cierra el combo con 300g, 300k o 100k y no tras un miss', () => {
    const names = judgementNames(objects, new Map([[0, 'h300'], [1, 'h300'], [2, 'h100'], [3, 'h300'], [4, 'miss'], [5, 'h300']] as const));
    expect([...names.values()]).toEqual(['hit300', 'hit300g', 'hit100', 'hit300k', 'hit0', 'hit300']);
  });
});
