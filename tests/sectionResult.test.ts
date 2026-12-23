import { describe, expect, it } from 'vitest';
import { cuesForEvent } from '../src/audioPlan';
import { sectionAlpha, sectionResults } from '../src/engine/sectionResult';

describe('section-pass / section-fail', () => {
  it('solo en descansos de más de 3 s y según la vida al empezar', () => {
    const breaks = [{ start: 0, end: 3000 }, { start: 10000, end: 15000 }, { start: 20000, end: 25000 }];
    expect(sectionResults(breaks, (t) => (t === 10000 ? 0.9 : 0.5))).toEqual([{ at: 12000, pass: true }, { at: 22000, pass: false }]);
  });
  it('parpadea una vez y se desvanece', () => {
    expect([sectionAlpha(-1), sectionAlpha(100), sectionAlpha(290), sectionAlpha(500), sectionAlpha(1300)]).toEqual([0, 1, 0, 1, 0]);
  });
  it('usa los sonidos de la skin', () => {
    const cue = cuesForEvent({ time: 0, kind: 'sectionFail', objectIndex: 0, object: {} as never }, true);
    expect(cue[0]!.sample).toEqual({ type: 'skinSound', name: 'sectionfail' });
  });
});
