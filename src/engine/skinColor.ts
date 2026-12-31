/** Color representativo de una imagen de la skin (para teñir la estela de danser). */
import type { Texture } from 'pixi.js';

/** Media RGB ponderada por opacidad y saturación, para que el blanco del centro no apague el color. */
export function dominantColor(rgba: ArrayLike<number>): number | null {
  let r = 0, g = 0, b = 0, sum = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    const max = Math.max(rgba[i]!, rgba[i + 1]!, rgba[i + 2]!);
    const chroma = max - Math.min(rgba[i]!, rgba[i + 1]!, rgba[i + 2]!);
    const weight = (rgba[i + 3]! / 255) * (max / 255) * (0.02 + (chroma / 255) ** 2);
    r += rgba[i]! * weight; g += rgba[i + 1]! * weight; b += rgba[i + 2]! * weight; sum += weight;
  }
  if (sum < 0.01) return null; // imagen vacía o negra
  return (Math.round(r / sum) << 16) | (Math.round(g / sum) << 8) | Math.round(b / sum);
}

const cache = new WeakMap<Texture, number | null>();

function read(texture: Texture): number | null {
  let color = cache.get(texture);
  if (color !== undefined) return color;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  g.drawImage(texture.source.resource as CanvasImageSource, 0, 0, 64, 64);
  color = dominantColor(g.getImageData(0, 0, 64, 64).data);
  cache.set(texture, color);
  return color;
}

/** El color de `cursortrail`; si la skin no la trae o está vacía, el del cursor. */
export const skinColor = (trail: Texture | undefined, cursor: Texture): number | null =>
  (trail ? read(trail) : null) ?? read(cursor);
