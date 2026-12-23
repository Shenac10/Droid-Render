import { describe, expect, it } from 'vitest';
import { FingerTrack, smoothPoint } from '../src/replay/types';
import { blurSamples } from '../src/export/motionBlur';

const at = (time: number, x: number, y = 0) => ({ time, x, y });

describe('suavizado del cursor', () => {
  it('pasa por los puntos grabados', () => {
    const [p, a, b, n] = [at(0, 0, 0), at(16, 10, 5), at(32, 30, 40), at(48, 35, 90)];
    expect(smoothPoint(p, a, b, n, 16)).toEqual({ x: 10, y: 5 });
    expect(smoothPoint(p, a, b, n, 32)).toEqual({ x: 30, y: 40 });
  });
  it('no se pasa al cambiar de sentido', () => {
    for (let t = 16; t <= 32; t++) {
      const { x } = smoothPoint(at(0, 0), at(16, 100), at(32, 90), at(48, 0), t);
      expect(x).toBeGreaterThanOrEqual(90);
      expect(x).toBeLessThanOrEqual(100);
    }
  });
  it('respeta down/up y lastPressAt', () => {
    const track = new FingerTrack([[
      { time: 0, type: 'down', x: 0, y: 0 }, { time: 16, type: 'up', x: 0, y: 0 },
      { time: 100, type: 'down', x: 50, y: 50 }, { time: 116, type: 'move', x: 60, y: 50 },
    ]]);
    expect(track.smoothFingerAt(0, 50)).toBeNull();
    expect(track.smoothFingerAt(0, 116)).toMatchObject({ x: 60, y: 50 });
    expect(track.lastPressAt(0, 99)).toBe(0);
    expect(track.lastPressAt(0, 100)).toBe(100);
  });
});

describe('blurSamples', () => {
  it('compone una media ponderada simétrica', () => {
    const samples = blurSamples(4);
    const weights = samples.map((s, i) => samples.slice(i + 1).reduce((w, next) => w * (1 - next.alpha), s.alpha));
    expect(weights.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    expect(weights[0]).toBeCloseTo(weights[3]!);
    expect(weights[1]).toBeGreaterThan(weights[0]!);
    expect(blurSamples(1)).toEqual([{ offset: 0, alpha: 1 }]);
  });
});

import { adaptiveSamples } from '../src/export/motionBlur';

it('solo usa las muestras de desenfoque que el movimiento necesita', () => {
  expect(adaptiveSamples(16, 0)).toBe(1);
  expect(adaptiveSamples(16, 9)).toBe(5);
  expect(adaptiveSamples(16, 200)).toBe(16);
});
