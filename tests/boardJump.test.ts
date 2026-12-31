import { describe, expect, it } from 'vitest';
import { lastGain, modsPage, reelPlace } from '../src/engine/videoHud';

describe('saltos y mods del marcador', () => {
  const at = (to: number) => (t: number) => (t < 2000 ? 23 : to);
  it('el carrete va del puesto viejo al nuevo y queda quieto', () => {
    expect(reelPlace(at(8), 2000)).toBeCloseTo(23);
    expect(reelPlace(at(8), 2900)).toBeCloseTo(15.5, 0);
    expect(reelPlace(at(8), 3800)).toBeCloseTo(8);
    // Suave: ningún fotograma (60 fps) avanza más de un cuarto de puesto.
    for (let time = 2000; time < 3800; time += 1000 / 60) {
      expect(Math.abs(reelPlace(at(8), time + 1000 / 60) - reelPlace(at(8), time))).toBeLessThan(0.25);
    }
  });
  it('avisa de los puestos ganados, también de uno solo', () => {
    const gain = lastGain(at(22), 2500)!;
    expect(gain.gained).toBe(1);
    expect(gain.age).toBeCloseTo(500, -1);
    expect(lastGain(at(8), 5000)).toBeNull();
  });
  it('alterna los mods solo si hay más de dos', () => {
    expect(modsPage(2, 9000)).toMatchObject({ page: 0, p: 1 });
    expect(modsPage(5, 2500)).toMatchObject({ page: 1, prev: 0, p: 0 });
    expect(modsPage(5, 7600)).toMatchObject({ page: 0, prev: 2 });
  });
});
