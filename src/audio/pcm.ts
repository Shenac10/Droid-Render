/** Tipos y constantes de audio compartidos por el mezclador del worker (Node) y el exportador del navegador. */

export const SAMPLE_RATE = 44100;
export const CHANNELS = 2;

/** Audio decodificado: PCM float32 estéreo entrelazado a 44,1 kHz. */
export interface Pcm {
  data: Float32Array;
  /** Fotogramas (pares L/R). */
  frames: number;
}

export const emptyPcm = (): Pcm => ({ data: new Float32Array(0), frames: 0 });
