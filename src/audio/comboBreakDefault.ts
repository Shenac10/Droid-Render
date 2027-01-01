/** Sonido de combobreak propio, sintetizado: se usa cuando ni la skin ni el mapa traen uno. */
export function defaultComboBreak(sampleRate: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.round(sampleRate * 0.4));
  let phase = 0;
  let seed = 1;
  for (let i = 0; i < out.length; i++) {
    const t = i / sampleRate;
    seed = (seed * 48271) % 2147483647;
    const noise = (seed / 2147483647) * 2 - 1;
    phase += (2 * Math.PI * (70 + 250 * Math.exp(-t * 9))) / sampleRate; // tono que cae
    const fade = Math.min(1, t / 0.004) * Math.min(1, (0.4 - t) / 0.05);
    out[i] = fade * (0.6 * Math.sin(phase) * Math.exp(-t * 7) + 0.25 * noise * Math.exp(-t * 25));
  }
  return out;
}
