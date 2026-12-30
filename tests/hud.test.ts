import { describe, expect, it } from 'vitest';
import { meterState } from '../src/engine/hitErrorMeter';
import { formatMoves, parseMoves } from '../src/engine/hudPositions';
import { cardState } from '../src/engine/videoOverlay';
import { animationFrame } from '../src/engine/skin';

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
    expect(meterState([], 0, w).alpha).toBe(0);
  });
});

describe('posiciones del HUD', () => {
  it('ida y vuelta, sin guardar lo que no se movió', () => {
    const text = formatMoves({ combo: { x: 10.4, y: -5, scale: 1.25 }, score: { x: 0, y: 0, scale: 1 } });
    expect(text).toBe('{"combo":[10,-5,1.25]}');
    expect(parseMoves(text)).toEqual({ combo: { x: 10, y: -5, scale: 1.25 } });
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

describe('tarjeta de intro', () => {
  it('entra, se queda y baja al aparecer el primer objeto', () => {
    expect(cardState(0, 3000, 0, 1).alpha).toBe(0);
    expect(cardState(1000, 3000, 0, 1)).toEqual({ alpha: 1, y: 0 });
    expect(cardState(3600, 3000, 0, 1)).toEqual({ alpha: 0, y: 160 });
  });
});
