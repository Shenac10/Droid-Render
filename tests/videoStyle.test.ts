import { describe, expect, it } from 'vitest';
import { videoSliderLayers, videoTint } from '../src/engine/videoStyle';
import { sanitizeOptions, PRESETS } from '../src/settings';

describe('estilo como el video', () => {
  it('tiñe casi blanco', () => {
    expect(videoTint(0xff0000)).toBe(0xffd9d9);
  });
  it('capas: borde opaco por fuera y brillo creciente hacia el centro', () => {
    const [border, ...inner] = videoSliderLayers(100, 0xffffff);
    expect(border).toEqual({ width: 194, color: 0xffffff, alpha: 1 });
    expect(inner[0]!.width).toBeCloseTo(176);
    for (let i = 1; i < inner.length; i++) {
      expect(inner[i]!.width).toBeLessThan(inner[i - 1]!.width);
      expect(inner[i]!.color).toBeGreaterThan(inner[i - 1]!.color);
    }
  });
  it('se puede guardar como opción', () => {
    expect(sanitizeOptions(PRESETS.video).sliderStyle).toBe('video');
  });
});
