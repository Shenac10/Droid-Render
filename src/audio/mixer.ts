/** Mezclador PCM puro (sin ffmpeg ni E/S): coloca la canción, los hitsounds y los bucles de slider en una línea temporal. */
import { CHANNELS, SAMPLE_RATE, type Pcm } from './pcm';

export interface MixTrack {
  /** Buffer de salida entrelazado, `frames` fotogramas. */
  data: Float32Array;
  frames: number;
}

export function createTrack(durationMs: number): MixTrack {
  const frames = Math.max(1, Math.ceil((durationMs / 1000) * SAMPLE_RATE));
  return { data: new Float32Array(frames * CHANNELS), frames };
}

/** Suma `pcm` a `track` empezando en `startSec` (puede ser negativo: se recorta el principio). Devuelve false si no cae dentro. */
export function addClip(track: MixTrack, pcm: Pcm, startSec: number, gain: number): boolean {
  if (pcm.frames === 0 || gain === 0) return false;
  const offset = Math.round(startSec * SAMPLE_RATE);
  const from = Math.max(0, -offset);
  const to = Math.min(pcm.frames, track.frames - offset);
  if (to <= from) return false;
  for (let i = from; i < to; i++) {
    const o = (i + offset) * CHANNELS;
    const s = i * CHANNELS;
    track.data[o]! += pcm.data[s]! * gain;
    track.data[o + 1]! += pcm.data[s + 1]! * gain;
  }
  return true;
}

/** Como `addClip`, pero repite `pcm` en bucle durante `lengthSec` (bucles de slider). */
export function addLoop(track: MixTrack, pcm: Pcm, startSec: number, lengthSec: number, gain: number): boolean {
  if (pcm.frames === 0 || gain === 0 || lengthSec <= 0) return false;
  const offset = Math.round(startSec * SAMPLE_RATE);
  const total = Math.round(lengthSec * SAMPLE_RATE);
  const from = Math.max(0, -offset);
  const to = Math.min(total, track.frames - offset);
  if (to <= from) return false;
  for (let i = from; i < to; i++) {
    const o = (i + offset) * CHANNELS;
    const s = (i % pcm.frames) * CHANNELS;
    track.data[o]! += pcm.data[s]! * gain;
    track.data[o + 1]! += pcm.data[s + 1]! * gain;
  }
  return true;
}

/** Pico absoluto de la pista (para informar de saturación antes del limitador). */
export function peakOf(track: MixTrack): number {
  let peak = 0;
  for (let i = 0; i < track.data.length; i++) { const a = Math.abs(track.data[i]!); if (a > peak) peak = a; }
  return peak;
}

export const floatBytes = (track: MixTrack): Uint8Array => new Uint8Array(track.data.buffer, track.data.byteOffset, track.data.byteLength);
