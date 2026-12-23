import { describe, expect, it } from 'vitest';
import { comboNumberText, layoutComboNumber, pieceScale } from '../src/engine/comboNumber';
import { parseSkinConfiguration, type DroidSkin } from '../src/engine/skin';

// Valores reales de la skin de prueba (skin.ini + skin.json): HitCircleOverlap 12, comboTextScale 0.8, limitComboTextLength true.
const ini = '[Fonts]\nHitCirclePrefix: default\nHitCircleOverlap: 12\n';
const json = JSON.stringify({ Utils: { limitComboTextLength: true, comboTextScale: 0.8 } });
const config = parseSkinConfiguration(ini, json);

/** Skin mínima: dígitos `default-N` de 49×54 px lógicos, como en la skin de prueba. */
function fakeSkin(cfg = config): DroidSkin {
  const glyph = { width: 49, height: 54 };
  return {
    config: cfg,
    digitTexture: (prefix: string, d: string) => (prefix === 'default' && /\d/.test(d) ? (glyph as never) : undefined),
  } as unknown as DroidSkin;
}

describe('número de combo del hitcircle (osu!droid)', () => {
  it('lee los valores reales de skin.json / skin.ini', () => {
    expect(config.comboTextScale).toBe(0.8);
    expect(config.limitComboTextLength).toBe(true);
    expect(config.hitCircleOverlap).toBe(12);
  });

  it('limitComboTextLength muestra número % 10 (12 → 2, 10 → 0) y sin él el número completo', () => {
    expect(comboNumberText(12, fakeSkin())).toBe('2');
    expect(comboNumberText(10, fakeSkin())).toBe('0');
    expect(comboNumberText(7, fakeSkin())).toBe('7');
    const noLimit = parseSkinConfiguration(ini, JSON.stringify({ Utils: { comboTextScale: 0.8 } }));
    expect(comboNumberText(12, fakeSkin(noLimit))).toBe('12');
    expect(comboNumberText(12, null)).toBe('12');
  });

  it('cada glifo = tamaño nativo × comboTextScale × escala de la pieza (r / 64)', () => {
    const r = 54.4; // pieza a 0,85
    const layout = layoutComboNumber('1', r, fakeSkin())!;
    const s = pieceScale(r);
    expect(s).toBeCloseTo(0.85, 6);
    expect(layout.glyphs[0]!.width).toBeCloseTo(49 * s * 0.8, 6);
    expect(layout.height).toBeCloseTo(54 * s * 0.8, 6);
  });

  it('la separación es -HitCircleOverlap en unidades de la pieza (los glifos se solapan 12 px × escala)', () => {
    const r = 64; // pieza a 1
    const layout = layoutComboNumber('12', r, fakeSkin(parseSkinConfiguration(ini, JSON.stringify({ Utils: { comboTextScale: 0.8 } }))))!;
    const w = 49 * 0.8;
    expect(layout.glyphs[1]!.x).toBeCloseTo(w - 12, 6);
    expect(layout.width).toBeCloseTo(2 * w - 12, 6);
    // el solapamiento no depende de comboTextScale
    const full = layoutComboNumber('12', r, fakeSkin(parseSkinConfiguration(ini, JSON.stringify({ Utils: { comboTextScale: 1 } }))))!;
    expect(full.glyphs[1]!.x).toBeCloseTo(49 - 12, 6);
  });

  it('un glifo ausente del prefijo cae a default-N y, si tampoco existe, devuelve null (texto de respaldo)', () => {
    const custom = parseSkinConfiguration('[Fonts]\nHitCirclePrefix: custom\nHitCircleOverlap: 0\n', null);
    expect(layoutComboNumber('3', 40, fakeSkin(custom))).not.toBeNull();
    const none = { config, digitTexture: () => undefined } as unknown as DroidSkin;
    expect(layoutComboNumber('3', 40, none)).toBeNull();
  });
});
