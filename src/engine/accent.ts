/** Color dominante de una imagen: promedio ponderado por saturación, aclarado para que se lea sobre negro. */
export function accentFrom(source: unknown): number | null {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 24;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(source as CanvasImageSource, 0, 0, 24, 24);
    const data = ctx.getImageData(0, 0, 24, 24).data;
    let r = 0, g = 0, b = 0, total = 0;
    for (let i = 0; i < data.length; i += 4) {
      const max = Math.max(data[i]!, data[i + 1]!, data[i + 2]!), min = Math.min(data[i]!, data[i + 1]!, data[i + 2]!);
      const w = max ? ((max - min) / max) ** 2 * (max / 255) + 0.001 : 0.001;
      r += data[i]! * w; g += data[i + 1]! * w; b += data[i + 2]! * w; total += w;
    }
    const k = 210 / Math.max(1, r / total, g / total, b / total);
    const c = (v: number): number => Math.min(255, Math.round((v / total) * k));
    return (c(r) << 16) | (c(g) << 8) | c(b);
  } catch {
    return null;
  }
}
