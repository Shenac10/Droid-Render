import { describe, expect, it } from 'vitest';
import { boardMotion, boardSlots, humanize, lastOvertake, playerPlace } from '../src/engine/danserBoard';
import { arrowsOn, warningBlinks } from '../src/engine/warningArrows';

describe('marcador de danser', () => {
  it('muestra 6 filas con el primero siempre arriba', () => {
    expect(boardSlots(10, 9).map((s, i) => (s === null ? null : i)).filter((i) => i !== null)).toEqual([0, 5, 6, 7, 8, 9]);
    expect(boardSlots(10, 0).filter((s) => s !== null)).toHaveLength(6);
  });
  it('el empate deja al jugador debajo', () => {
    expect(playerPlace([300, 200, 100], 200)).toBe(2);
    expect(playerPlace([300, 200, 100], 301)).toBe(0);
  });
  it('se desliza al adelantar y queda quieto a los 600 ms', () => {
    const place = (t: number) => (t < 1000 ? 1 : 0);
    expect(boardMotion(place, 2, 1000)[1]!.row).toBeCloseTo(1);
    const mid = boardMotion(place, 2, 1300)[1]!.row;
    expect(mid).toBeGreaterThan(0.15);
    expect(mid).toBeLessThan(0.35);
    expect(boardMotion(place, 2, 1700)[1]!.row).toBeCloseTo(0);
    expect(lastOvertake(place, 1100)).toMatchObject({ from: 1 });
    expect(lastOvertake(place, 1900)).toBeNull();
  });
  it('separa los miles', () => expect(humanize(1234567)).toBe('1,234,567'));
});

describe('flechas de aviso', () => {
  it('parpadean al final del descanso y en intros largas', () => {
    const blinks = warningBlinks(10_000, 600, [{ start: 20_000, end: 25_000 }]);
    expect(blinks).toEqual([{ start: 8500, times: 7 }, { start: 24_000, times: 7 }]);
    expect(arrowsOn(blinks, 24_050)).toBe(true);
    expect(arrowsOn(blinks, 24_150)).toBe(false);
    expect(arrowsOn(blinks, 23_000)).toBe(false);
  });
});
