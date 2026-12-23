import { describe, expect, it } from 'vitest';
import { comboBreakTimes } from '../src/session';
import { cuesForEvent } from '../src/audioPlan';

describe('combobreak', () => {
  it('solo suena al perder un combo de más de 30', () => {
    const combos = [30, 0, 31, 0, 0];
    const snaps = combos.map((combo) => ({ combo })) as never;
    expect(comboBreakTimes({ times: [1, 2, 3, 4, 5], snaps })).toEqual([4]);
  });
  it('usa el sonido de la skin', () => {
    const cue = cuesForEvent({ time: 0, kind: 'comboBreak', objectIndex: 0, object: {} as never }, true);
    expect(cue[0]!.sample).toEqual({ type: 'skinSound', name: 'combobreak' });
  });
});
