/** Estira la canción fuera del hilo principal (WSOLA): cambia la velocidad sin cambiar el tono. */
import { timeStretch } from '../audio/dsp';

const ctx = self as unknown as { onmessage: ((e: MessageEvent<{ left: Float32Array; right: Float32Array; speed: number }>) => void) | null; postMessage(m: unknown, t: Transferable[]): void };

ctx.onmessage = (e) => {
  const { left, right, speed } = e.data;
  const data = new Float32Array(left.length * 2);
  for (let i = 0; i < left.length; i++) { data[i * 2] = left[i]!; data[i * 2 + 1] = right[i]!; }
  const out = timeStretch({ data, frames: left.length }, speed);
  const outLeft = new Float32Array(out.frames);
  const outRight = new Float32Array(out.frames);
  for (let i = 0; i < out.frames; i++) { outLeft[i] = out.data[i * 2]!; outRight[i] = out.data[i * 2 + 1]!; }
  ctx.postMessage({ left: outLeft, right: outRight }, [outLeft.buffer, outRight.buffer]);
};
