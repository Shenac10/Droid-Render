import { describe, expect, it } from 'vitest';
import { danserSlot } from '../src/engine/danserBoard';

const visible = (mine: number, total: number): number[] =>
  [...Array(total).keys()].filter((p) => danserSlot(p, mine, total) !== null);

describe('danserSlot', () => {
  it('muestra los seis primeros cuando el jugador está entre ellos', () => {
    expect(visible(3, 20)).toEqual([0, 1, 2, 3, 4, 5]);
  });
  it('fija al líder y muestra los inmediatos por encima del jugador', () => {
    expect(visible(12, 20)).toEqual([0, 8, 9, 10, 11, 12]);
    expect(danserSlot(12, 12, 20)).toBe(5);
  });
});
