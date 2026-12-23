/**
 * Geometría de las piezas de círculo y de su número de combo, copiada del cliente de osu!droid
 * (`NumberedCirclePiece`, `GameplayHitCircle`, `SpriteFont`, `UITextureText`). Sin dependencias de PixiJS en tiempo de
 * ejecución para poder probarla en Node.
 */
import type { Sprite, Texture } from 'pixi.js';
import type { DroidSkin } from './skin';

/**
 * Escala de una pieza de círculo (círculo, overlay, número). osu!droid dibuja las texturas a su tamaño lógico nativo
 * multiplicado por `screenSpaceGameplayScale`, y su `OBJECT_RADIUS` es 64 (círculo de 128 px lógicos). `r` ya está en
 * unidades del campo, así que la escala de la pieza es r / 64.
 */
export const pieceScale = (r: number): number => r / 64;

export function applyPieceScale(sprite: Sprite, r: number): void {
  sprite.scale.set(pieceScale(r));
}

/**
 * Número de combo de un hitcircle / cabeza de slider, igual que `NumberedCirclePiece` de osu!droid:
 * - `limitComboTextLength` (skin.json → Utils): el número se muestra `% 10` (12 → 2, 10 → 0).
 * - Cada glifo se dibuja a su tamaño nativo × `comboTextScale` (skin.json → Utils) × escala de la pieza.
 * - La separación entre glifos es `-HitCircleOverlap` (skin.ini → Fonts), en unidades de la pieza (no se escala con
 *   `comboTextScale`), y la fila queda centrada en el círculo.
 * - Si falta un glifo del prefijo de la skin se usa el de `default-N`, como `getTextureWithPrefix`.
 */
export function comboNumberText(n: number, skin: DroidSkin | null): string {
  return String(skin?.config.limitComboTextLength ? n % 10 : n);
}

export interface NumberGlyphLayout { texture: Texture; x: number; width: number; height: number }

export function layoutComboNumber(text: string, r: number, skin: DroidSkin): { glyphs: NumberGlyphLayout[]; width: number; height: number } | null {
  const prefix = skin.config.hitCirclePrefix;
  const glyphScale = pieceScale(r) * skin.config.comboTextScale;
  const spacing = -skin.config.hitCircleOverlap * pieceScale(r);
  const glyphs: NumberGlyphLayout[] = [];
  let x = 0;
  let height = 0;
  for (const ch of text) {
    const texture = skin.digitTexture(prefix, ch) ?? skin.digitTexture('default', ch);
    if (!texture) return null;
    const width = texture.width * glyphScale;
    const h = texture.height * glyphScale;
    glyphs.push({ texture, x, width, height: h });
    x += width + spacing;
    height = Math.max(height, h);
  }
  if (!glyphs.length) return null;
  return { glyphs, width: x - spacing, height };
}

