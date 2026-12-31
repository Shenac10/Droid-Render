import { describe, expect, it } from 'vitest';
import { INTRO_MS, OUTRO_SECONDS } from '../src/engine/cpolConstants';
import { introState } from '../src/engine/cpolCards';
import { danserTimeline } from '../src/engine/danserTimeline';
import { gameplayConfig, resultsSecondsOf } from '../src/engine/gameplayConfig';
import { parseTopPlays } from '../src/replay/onlineLeaderboard';

const base = { firstTime: 1000, lastEndTime: 9000, preempt: 600, hit50: 100, rate: 1.5, breaks: [] };

describe('intro y outro cpol', () => {
  it('la intro cabe entera antes de que aparezca el primer objeto', () => {
    const tl = danserTimeline({ ...base, cardsMs: INTRO_MS });
    expect(tl.startMs + INTRO_MS * 1.5).toBeLessThanOrEqual(base.firstTime - base.preempt);
    expect(danserTimeline(base).startMs).toBeGreaterThan(tl.startMs);
  });
  it('el aviso de epilepsia termina cuando empiezan las tarjetas', () => {
    const tl = danserTimeline({ ...base, cardsMs: INTRO_MS, warning: true });
    expect(tl.warning!.end).toBe(tl.cardsAt);
    expect(tl.startMs).toBe(tl.warning!.start);
  });
  it('primero el jugador, luego el mapa y al final nada', () => {
    expect(introState(500)).toMatchObject({ player: 1, map: 0 });
    expect(introState(2500)).toMatchObject({ player: 0, map: 1, exit: 0 });
    expect(introState(INTRO_MS).backdrop).toBe(0);
  });
  it('el outro alarga los resultados aunque la pantalla clásica esté apagada', () => {
    expect(resultsSecondsOf(gameplayConfig({ showResults: false, cpolOutro: true }))).toBe(OUTRO_SECONDS);
    expect(resultsSecondsOf(gameplayConfig({ showResults: false }))).toBe(0);
  });
  it('lee las mejores jugadas del perfil', () => {
    expect(parseTopPlays([{ Filename: 'A - Song (b) [Hard].osu', MapPP: 100, MapRank: 'S' }, null])).toEqual([{ title: 'Song', mods: '', pp: 100, grade: 'S' }]);
  });
});
