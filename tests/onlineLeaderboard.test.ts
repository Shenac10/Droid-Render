import { describe, expect, it } from 'vitest';
import { matchBoard } from '../src/replay/onlineLeaderboard';

const data = { Top50Plays: [{ Username: 'Ken', MapTotalScore: 900 }, { Username: 'Ana', MapTotalScore: 500 }] };

describe('marcador online', () => {
  it('entiende el formato de osudroid-hub', () => {
    expect(matchBoard([{ username: 'Ana', score: 500 }], 'Ana', 500)).toEqual({ playerName: 'Ana', rivals: [] });
  });
  it('inserta solo si coinciden nombre y puntuación', () => {
    expect(matchBoard(data, 'ana', 500)).toEqual({ playerName: 'ana', rivals: [{ name: 'Ken', score: 900 }] });
    expect(matchBoard(data, 'Ana', 499)).toBeNull();
    expect(matchBoard(data, 'Eva', 500)).toBeNull();
    expect(matchBoard({}, 'Ana', 500)).toBeNull();
  });
});
