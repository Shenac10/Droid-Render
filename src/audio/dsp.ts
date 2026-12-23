/**
 * DSP puro (sin Web Audio ni Node) para la mezcla en el navegador, donde no hay ffmpeg:
 * - `resampleSpeed`: cambio de velocidad con cambio de tono (equivale a `asetrate` de ffmpeg; Nightcore).
 * - `timeStretch`: cambio de velocidad conservando el tono (WSOLA; equivale a `atempo`; DT/HT).
 * - `limitPeaks`: limitador con anticipación para que la mezcla no sature al codificar.
 */
import { CHANNELS, type Pcm } from './pcm';

/** Reproduce `pcm` `speed` veces más rápido cambiando el tono (interpolación lineal). Longitud de salida = frames / speed. */
export function resampleSpeed(pcm: Pcm, speed: number): Pcm {
  if (!(speed > 0)) throw new RangeError('speed debe ser > 0');
  if (Math.abs(speed - 1) < 1e-9 || pcm.frames === 0) return pcm;
  const outFrames = Math.max(1, Math.floor(pcm.frames / speed));
  const out = new Float32Array(outFrames * CHANNELS);
  for (let i = 0; i < outFrames; i++) {
    const pos = i * speed;
    const i0 = Math.floor(pos);
    const frac = pos - i0;
    const i1 = Math.min(pcm.frames - 1, i0 + 1);
    for (let c = 0; c < CHANNELS; c++) {
      const a = pcm.data[i0 * CHANNELS + c]!;
      const b = pcm.data[i1 * CHANNELS + c]!;
      out[i * CHANNELS + c] = a + (b - a) * frac;
    }
  }
  return { data: out, frames: outFrames };
}

const FRAME = 2048;
const HOP = FRAME / 2;
const TOLERANCE = 512;
const COMPARE = 1024;
const COMPARE_STEP = 4;

/** Acelera/ralentiza `pcm` por `speed` conservando el tono (WSOLA). Longitud de salida ≈ frames / speed. */
export function timeStretch(pcm: Pcm, speed: number): Pcm {
  if (!(speed > 0)) throw new RangeError('speed debe ser > 0');
  if (Math.abs(speed - 1) < 1e-9 || pcm.frames < FRAME * 2) return Math.abs(speed - 1) < 1e-9 ? pcm : resampleSpeed(pcm, speed);
  const frames = pcm.frames;
  const outFrames = Math.floor(frames / speed);
  const out = new Float32Array(outFrames * CHANNELS);
  const mono = new Float32Array(frames);
  for (let i = 0; i < frames; i++) mono[i] = (pcm.data[i * CHANNELS]! + pcm.data[i * CHANNELS + 1]!) * 0.5;
  const window = new Float32Array(FRAME);
  for (let i = 0; i < FRAME; i++) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FRAME); // Hann periódica: suma 1 con solape del 50 %

  let prev = 0;
  for (let k = 0; ; k++) {
    const outPos = k * HOP;
    if (outPos >= outFrames) break;
    let pos: number;
    if (k === 0) pos = 0;
    else {
      const nominal = Math.round(k * HOP * speed);
      const target = prev + HOP; // continuación natural del segmento anterior
      const lo = Math.max(0, nominal - TOLERANCE);
      const hi = Math.min(frames - FRAME, nominal + TOLERANCE);
      if (hi < lo) break;
      let best = lo;
      let bestScore = -Infinity;
      if (target + COMPARE <= frames) {
        for (let cand = lo; cand <= hi; cand += 2) {
          let score = 0;
          for (let i = 0; i < COMPARE; i += COMPARE_STEP) score += mono[target + i]! * mono[cand + i]!;
          if (score > bestScore) { bestScore = score; best = cand; }
        }
      } else best = Math.min(hi, Math.max(lo, nominal));
      pos = best;
    }
    if (pos + FRAME > frames) break;
    const n = Math.min(FRAME, outFrames - outPos);
    for (let i = 0; i < n; i++) {
      const w = window[i]!;
      const o = (outPos + i) * CHANNELS;
      out[o] = out[o]! + pcm.data[(pos + i) * CHANNELS]! * w;
      out[o + 1] = out[o + 1]! + pcm.data[(pos + i) * CHANNELS + 1]! * w;
    }
    prev = pos;
  }
  return { data: out, frames: outFrames };
}

/**
 * Limitador con anticipación sobre un buffer estéreo entrelazado (se modifica en sitio). Garantiza |muestra| ≤ `ceiling`.
 * Ganancia objetivo = ceiling / pico; se toma el mínimo de la ventana siguiente y se suaviza con media móvil, de modo que
 * la bajada es gradual y la subida (release) dura `lookaheadMs`.
 */
export function limitPeaks(data: Float32Array, ceiling = 0.97, sampleRate = 44100, lookaheadMs = 8): { limited: boolean; peak: number } {
  const n = Math.floor(data.length / CHANNELS);
  let peak = 0;
  for (let i = 0; i < data.length; i++) { const a = Math.abs(data[i]!); if (a > peak) peak = a; }
  if (peak <= ceiling) return { limited: false, peak };
  const la = Math.max(1, Math.round((lookaheadMs / 1000) * sampleRate));
  const target = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const m = Math.max(Math.abs(data[i * CHANNELS]!), Math.abs(data[i * CHANNELS + 1]!));
    target[i] = m > ceiling ? ceiling / m : 1;
  }
  // Mínimo sobre [i, i+la) con cola monótona.
  const minAhead = new Float32Array(n);
  const dq = new Int32Array(n + 1);
  let head = 0, tail = 0;
  for (let i = n - 1; i >= 0; i--) {
    while (tail > head && target[dq[tail - 1]!]! >= target[i]!) tail--;
    dq[tail++] = i;
    while (dq[head]! >= i + la) head++;
    minAhead[i] = target[dq[head]!]!;
  }
  // Media móvil sobre (i-la, i]: cada término ya es ≤ target[i], así que la ganancia final también.
  let acc = 0;
  for (let i = 0; i < n; i++) {
    acc += minAhead[i]!;
    if (i >= la) acc -= minAhead[i - la]!;
    const count = Math.min(i + 1, la);
    const g = acc / count;
    data[i * CHANNELS] = data[i * CHANNELS]! * g;
    data[i * CHANNELS + 1] = data[i * CHANNELS + 1]! * g;
  }
  return { limited: true, peak };
}
