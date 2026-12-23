import { describe, expect, it } from 'vitest';
import { sanitizeOptions } from '../src/settings';
import { danserSliderLayers } from '../src/engine/sliderBody';

describe('opciones de render', () => {
  it('descarta claves y tipos no válidos', () => {
    expect(sanitizeOptions({ cursorGlow: false, danserCursorSize: 'x', otra: 1 })).toEqual({ cursorGlow: false });
  });
  it('slider de danser: sombra, borde blanco y degradado hacia un centro más oscuro', () => {
    const layers = danserSliderLayers(64, 0xff0000);
    expect(layers[0]).toMatchObject({ width: 128, color: 0x000000 });
    expect(layers[1]!.color).toBe(0xffffff);
    expect(layers[2]!.color).toBeGreaterThan(layers[layers.length - 1]!.color);
  });
});
