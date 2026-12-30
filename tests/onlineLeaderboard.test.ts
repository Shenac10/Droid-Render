import { describe, expect, it } from 'vitest';
import { matchBoard } from '../src/replay/onlineLeaderboard';

const data = { Top50Plays: [{ Username: 'Ken', MapTotalScore: 900, MapPP: 50, MapAccuracy: 0.98, UserId: 7, Mods: [{ acronym: 'HD' }] }, { Username: 'Ana', MapTotalScore: 500 }] };

describe('marcador online', () => {
  it('entiende el formato de osudroid-hub', () => {
    expect(matchBoard([{ username: 'Ken', score: 500 }], 'Ana')).toEqual({ playerName: 'Ana', rivals: [{ name: 'Ken', score: 500 }] });
  });
  it('quita la fila propia aunque la puntuación no coincida y lee pp, mods y avatar', () => {
    expect(matchBoard(data, 'ana')).toEqual({ playerName: 'ana', rivals: [{ name: 'Ken', score: 900, pp: 50, accuracy: 98, mods: ['HD'], avatar: 'https://osudroid.moe/user/avatar/7.png' }] });
  });
  it('funciona aunque el jugador no figure', () => {
    expect(matchBoard(data, 'Eva')?.rivals).toHaveLength(2);
    expect(matchBoard({}, 'Ana')).toBeNull();
  });
});
