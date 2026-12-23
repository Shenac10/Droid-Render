import { describe, expect, it } from 'vitest';
import { limitPeaks, resampleSpeed, timeStretch } from '../../src/audio/dsp';
import { CHANNELS, SAMPLE_RATE, type Pcm } from '../../src/audio/pcm';

function sine(freq: number, seconds: number, amp = 0.5): Pcm {
  const frames = Math.floor(seconds * SAMPLE_RATE);
  const data = new Float32Array(frames * CHANNELS);
  for (let i = 0; i < frames; i++) {
    const v = amp * Math.sin((2 * Math.PI * freq * i) / SAMPLE_RATE);
    data[i * 2] = v; data[i * 2 + 1] = v;
  }
  return { data, frames };
}

/** Frecuencia estimada por cruces ascendentes por cero (canal izquierdo), ignorando los bordes. */
function estimateFreq(pcm: Pcm): number {
  const from = Math.floor(pcm.frames * 0.1), to = Math.floor(pcm.frames * 0.9);
  let crossings = 0;
  for (let i = from + 1; i < to; i++) if (pcm.data[(i - 1) * 2]! < 0 && pcm.data[i * 2]! >= 0) crossings++;
  return crossings / ((to - from) / SAMPLE_RATE);
}

describe('dsp del exportador', () => {
  it('resampleSpeed acorta la duración y sube el tono (Nightcore)', () => {
    const out = resampleSpeed(sine(440, 2), 1.5);
    expect(out.frames).toBe(Math.floor((2 * SAMPLE_RATE) / 1.5));
    expect(estimateFreq(out)).toBeCloseTo(660, -1);
  });

  it('timeStretch acorta/alarga la duración conservando el tono (DT/HT)', () => {
    for (const speed of [1.5, 0.75]) {
      const out = timeStretch(sine(440, 3), speed);
      expect(out.frames).toBe(Math.floor((3 * SAMPLE_RATE) / speed));
      expect(Math.abs(estimateFreq(out) - 440)).toBeLessThan(8);
      let peak = 0;
      for (let i = 0; i < out.data.length; i++) peak = Math.max(peak, Math.abs(out.data[i]!));
      expect(peak).toBeGreaterThan(0.4);
      expect(peak).toBeLessThan(0.6);
    }
  });

  it('con velocidad 1 devuelve el mismo audio', () => {
    const pcm = sine(440, 1);
    expect(timeStretch(pcm, 1)).toBe(pcm);
    expect(resampleSpeed(pcm, 1)).toBe(pcm);
  });

  it('limitPeaks no deja pasar nada por encima del techo y no toca audio que ya cabe', () => {
    const quiet = sine(220, 0.5, 0.4);
    const copy = new Float32Array(quiet.data);
    expect(limitPeaks(quiet.data).limited).toBe(false);
    expect(quiet.data).toEqual(copy);

    const loud = sine(220, 1, 3.2);
    const res = limitPeaks(loud.data, 0.97);
    expect(res.limited).toBe(true);
    expect(res.peak).toBeCloseTo(3.2, 1);
    let peak = 0;
    for (let i = 0; i < loud.data.length; i++) peak = Math.max(peak, Math.abs(loud.data[i]!));
    expect(peak).toBeLessThanOrEqual(0.9701);
    expect(peak).toBeGreaterThan(0.5);
  });
});
