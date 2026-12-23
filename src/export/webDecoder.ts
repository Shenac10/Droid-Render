/** Decodificadores de audio del navegador para `mixScene` (en el worker se usa ffmpeg). */
import type { MixDecoder } from '../audio/mixCore';
import { resampleSpeed, timeStretch } from '../audio/dsp';
import { CHANNELS, SAMPLE_RATE, type Pcm } from '../audio/pcm';

/** `decodeAudioData` remuestrea al `sampleRate` del contexto; el contexto offline no abre ningún dispositivo de audio. */
async function decodeToPcm(bytes: Uint8Array): Promise<Pcm> {
  const ctx = new OfflineAudioContext(CHANNELS, 1, SAMPLE_RATE);
  const buffer = await ctx.decodeAudioData(bytes.slice().buffer as ArrayBuffer);
  const frames = buffer.length;
  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
  const data = new Float32Array(frames * CHANNELS);
  for (let i = 0; i < frames; i++) { data[i * 2] = left[i]!; data[i * 2 + 1] = right[i]!; }
  return { data, frames };
}

export const webDecoder: MixDecoder = {
  async song(bytes, rate, nightcore) {
    const pcm = await decodeToPcm(bytes);
    if (Math.abs(rate - 1) < 1e-6) return pcm;
    // NC sube el tono (como `asetrate`); DT/HT lo conservan (como `atempo`).
    return nightcore ? resampleSpeed(pcm, rate) : timeStretch(pcm, rate);
  },
  sample: decodeToPcm,
};
