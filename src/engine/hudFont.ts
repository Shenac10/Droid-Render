import { Container, Sprite, type Texture } from 'pixi.js';
import type { DroidSkin } from './skin';

export type FontAlign = 'left' | 'center' | 'right';

export interface HudFontOptions {
  skin: DroidSkin | null;
  prefix: string;
  /** Separación entre glifos (negativa = solape): `-Overlap` de la skin. */
  spacing: number;
  align?: FontAlign;
  /** Anchos de celda fijos por carácter (`fixedCharWidths`). */
  fixedWidths?: Map<string, number>;
  /** Texto con el que se mide el ancho total (`measureText`). */
  measureText?: string;
}

/**
 * Equivalente de `SpriteFont`/`UITextureText` de osu!droid: glifos de la skin con celdas (fijas o del ancho del glifo),
 * centrados en su celda y alineados arriba. Si falta algún glifo se usa `fallback` (texto del sistema).
 */
export class HudFont {
  readonly container = new Container();
  width = 0;
  height = 0;
  private lastKey = '';
  set(text: string, o: HudFontOptions): boolean {
    const glyph = (c: string): Texture | undefined => o.skin?.digitTexture(o.prefix, c);
    const chars = [...text];
    const ok = chars.length > 0 && chars.every((c) => glyph(c) !== undefined);
    const key = `${o.prefix}|${text}|${o.spacing}|${o.align ?? 'left'}|${o.measureText ?? ''}`;
    if (!ok) {
      this.container.removeChildren().forEach((c) => c.destroy());
      this.lastKey = '';
      return false;
    }
    if (key === this.lastKey) return true;
    this.lastKey = key;
    this.container.removeChildren().forEach((c) => c.destroy());
    const cell = (c: string): number => o.fixedWidths?.get(c) ?? glyph(c)!.width;
    const measured = [...(o.measureText ?? text)];
    let contentW = 0;
    let h = 0;
    for (const c of measured) {
      const g = glyph(c);
      if (!g) continue;
      contentW += cell(c) + o.spacing;
      h = Math.max(h, g.height);
    }
    contentW -= o.spacing;
    let textW = 0;
    for (const c of chars) textW += cell(c) + o.spacing;
    textW -= o.spacing;
    let x = ({ left: 0, center: 0.5, right: 1 }[o.align ?? 'left']) * (contentW - textW);
    for (const c of chars) {
      const g = glyph(c)!;
      const s = new Sprite(g);
      s.position.set(x + (cell(c) - g.width) / 2, 0);
      this.container.addChild(s);
      x += cell(c) + o.spacing;
    }
    this.width = contentW;
    this.height = h;
    return true;
  }
}

/** Anchos de celda fijos de los dígitos (el del dígito más ancho), como en HUDScoreCounter/HUDAccuracyCounter. */
export function digitCellWidths(skin: DroidSkin | null, prefix: string, extra: string[] = []): Map<string, number> {
  const widths = new Map<string, number>();
  let max = 0;
  for (const d of '0123456789') max = Math.max(max, skin?.digitTexture(prefix, d)?.width ?? 0);
  for (const d of '0123456789') widths.set(d, max);
  for (const c of extra) { const g = skin?.digitTexture(prefix, c); if (g) widths.set(c, g.width); }
  return widths;
}
