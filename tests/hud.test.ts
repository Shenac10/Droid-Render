import { describe, expect, it } from 'vitest';
import { meterState } from '../src/engine/hitErrorMeter';
import { formatMoves, keepInside, parseMoves } from '../src/engine/hudPositions';
import { animationFrame } from '../src/engine/skin';
import { bpmSeries } from '../src/engine/droidHud';

const w = { h300: 50, h100: 100, h50: 150 };

describe('barra de error', () => {
  it('marca, flecha y UR según los golpes pasados', () => {
    const hits = [{ time: 0, error: -20 }, { time: 1000, error: 20 }, { time: 9000, error: 500 }];
    const s = meterState(hits, 2000, w);
    expect(s.points.map((p) => p.x)).toEqual([-16, 16]);
    expect(s.unstableRate).toBeCloseTo(200);
    expect(s.arrow).toBeCloseTo(0.64);
    expect(s.alpha).toBe(1);
  });
  it('se apaga 5 s después del último golpe', () => {
    expect(meterState([{ time: 0, error: 0 }], 5000, w).alpha).toBe(0);
  });
  it('se ve desde el inicio, antes del primer golpe', () => {
    expect(meterState([], 0, w).alpha).toBe(1);
  });
});

describe('posiciones del HUD', () => {
  it('ida y vuelta, sin guardar lo que no se movió', () => {
    const text = formatMoves({ combo: { x: 10.4, y: -5, scale: 1.25 }, score: { x: 0, y: 0, scale: 1 } });
    expect(text).toBe('{"combo":[10,-5,1.25]}');
    expect(parseMoves(text)).toEqual({ combo: { x: 10, y: -5, scale: 1.25 } });
  });
  it('guarda la opacidad y lo oculto', () => {
    const moves = { ovPp: { x: 0, y: 0, scale: 1, alpha: 0 } };
    expect(formatMoves(moves)).toBe('{"ovPp":[0,0,1,0]}');
    expect(parseMoves(formatMoves(moves))).toEqual(moves);
  });
  it('ignora texto inválido y elementos desconocidos', () => {
    expect(parseMoves('nada')).toEqual({});
    expect(parseMoves('{"x":[1,2,3]}')).toEqual({});
  });
});

describe('animaciones de skin', () => {
  it('AnimationFramerate -1: todos los fotogramas en 1 s', () => {
    expect(animationFrame('sliderfollowcircle', 500, 4, -1)).toBe(2);
    expect(animationFrame('sliderfollowcircle', 1250, 4, -1)).toBe(1);
  });
  it('los golpes se reproducen una vez a 60 fps', () => {
    expect(animationFrame('hit300', 50, 10, -1)).toBe(3);
    expect(animationFrame('hit300', 900, 10, -1)).toBe(9);
  });
});


describe('límite del lienzo', () => {
  it('devuelve dentro lo que se sale y no toca lo demás', () => {
    expect(keepInside({ x: -30, y: 700, width: 100, height: 40 })).toEqual({ x: 30, y: -20 });
    expect(keepInside({ x: 1250, y: 10, width: 100, height: 40 })).toEqual({ x: -70, y: 0 });
  });
});

describe('BPM como osu!droid', () => {
  const red = (time: number, bpm: number) => ({ time, beatLength: 60000 / bpm, uninherited: true });
  it('sigue las líneas rojas con la velocidad y rueda al cambiar', () => {
    const s = bpmSeries([red(0, 180), { time: 500, beatLength: -50, uninherited: false }, red(1000, 240)], 1);
    expect(Math.round(s.at(-100))).toBe(180);
    expect(Math.round(s.at(900))).toBe(180);
    expect(s.at(1100)).toBeGreaterThan(180);
    expect(s.at(1100)).toBeLessThan(240);
    expect(Math.round(s.at(1400))).toBe(240);
    expect(Math.round(bpmSeries([red(0, 180)], 1.5).at(0))).toBe(270);
  });
});
