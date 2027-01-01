import { describe, expect, it } from 'vitest';
import { fillAvatars, matchBoard, parseProfile, type BoardRow } from '../src/replay/onlineLeaderboard';

const data = { Top50Plays: [{ Username: 'Ken', MapTotalScore: 900, MapPP: 50, MapAccuracy: 0.98, UserId: 7, Mods: [{ acronym: 'HD' }] }, { Username: 'Ana', MapTotalScore: 500 }] };

describe('marcador online', () => {
  it('entiende el formato de osudroid-hub', () => {
    expect(matchBoard([{ username: 'Ken', score: 500 }], 'Ana')).toEqual({ playerName: 'Ana', rivals: [{ name: 'Ken', score: 500 }] });
  });
  it('quita la fila propia aunque la puntuación no coincida y lee pp, mods y avatar', () => {
    expect(matchBoard(data, 'ana')).toEqual({ playerName: 'ana', rivals: [{ name: 'Ken', score: 900, pp: 50, accuracy: 98, mods: ['HD'], avatar: 'https://new.osudroid.moe/api2/frontend/avatar/userid/7?size=128', uid: 7 }] });
  });
  it('funciona aunque el jugador no figure', () => {
    expect(matchBoard(data, 'Eva')?.rivals).toHaveLength(2);
    expect(matchBoard({}, 'Ana')).toBeNull();
  });
});

describe('perfil del jugador', () => {
  it('lee ranking global, nacional y país', () => {
    expect(parseProfile({ UserId: 3, GlobalRank: 3, CountryRank: 1, Region: 'pl' })).toEqual({ uid: 3, globalRank: 3, countryRank: 1, country: 'PL' });
    expect(parseProfile({})).toBeNull();
  });
});

describe('fotos del marcador', () => {
  it('saca el id de la búsqueda de scores y, si falta, del perfil', async () => {
    const rows: BoardRow[] = [{ name: 'Ken', score: 1 }, { name: 'Bo', score: 1 }];
    const fetcher = (async (url: string) => {
      const body = url.includes('score-search') ? (url.endsWith('page=0') ? [{ uid: 7, username: 'ken' }] : []) : { UserId: 9 };
      return new Response(JSON.stringify(body));
    }) as typeof fetch;
    await fillAvatars(rows, 'abc', fetcher);
    expect(rows.map((r) => r.uid)).toEqual([7, 9]);
  });
});

describe('cambio de nombre', () => {
  it('no repite la propia jugada como rival', () => {
    const board = matchBoard([{ username: 'Nuevo', score: 89622720 }, { username: 'Otro', score: 5 }], 'Viejo', 89622720)!;
    expect(board.playerName).toBe('Nuevo');
    expect(board.rivals.map((r) => r.name)).toEqual(['Otro']);
  });
});
