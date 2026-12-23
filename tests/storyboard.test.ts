import { describe, expect, it } from 'vitest';
import { parseStoryboard, valueAt } from '../src/engine/storyboard';

describe('storyboard', () => {
  it('lee variables, valores encadenados y bucles', () => {
    const [o] = parseStoryboard('[Variables]\n$a=Centre\n[Events]\nSprite,Background,$a,"sb/x.png",320,240\n F,0,0,100,0,1,0\n L,1000,2\n  MX,0,0,50,0,10');
    expect(o!.file).toBe('sb/x.png');
    expect(valueAt(o!.cmds, 'F', 150, [1])).toEqual([0.5]);
    expect(valueAt(o!.cmds, 'MX', 1075, [0])).toEqual([5]);
  });
});

import { triggerMatches } from '../src/engine/storyboard';
import { FingerTrack } from '../src/replay/types';

describe('triggers y cursor en descansos', () => {
  it('filtra por sonido y estado', () => {
    expect(triggerMatches('HitSoundClap', { time: 0, hitSound: 8 })).toBe(true);
    expect(triggerMatches('HitSoundSoftClap', { time: 0, hitSound: 8, set: 1 })).toBe(false);
    expect(triggerMatches('Failing', { time: 0, state: 'Failing' })).toBe(true);
  });
  it('mantiene el primer cursor solo durante el descanso', () => {
    const track = new FingerTrack([[{ time: 0, type: 'down', x: 5, y: 6 }, { time: 10, type: 'up', x: 5, y: 6 }]] as never);
    expect(track.fingerAt(0, 50)).toBeNull();
    track.holdDuring = [{ start: 20, end: 100 }];
    expect(track.fingerAt(0, 50)).toMatchObject({ x: 5, y: 6 });
  });
});
