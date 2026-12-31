/**
 * Flechas de aviso de danser-go (GPL-3.0), `ScoreOverlay.initArrows`: cuatro flechas parpadean antes de que vuelva
 * el juego (tras un descanso o una intro larga).
 */
import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import type { DroidSkin } from './skin';
import { DANSER_SCALE } from './danserBoard';

const BLINK_MS = 200;
const MIN_BLINKS = 5;
/** Distancia al borde (unidades de danser) que libra el marcador en cualquiera de sus lados. */
const BOARD_CLEAR = 384;

export interface Blink { start: number; times: number }

export function warningBlinks(firstTime: number, preempt: number, breaks: readonly { start: number; end: number }[]): Blink[] {
  const extra = Math.min(2, Math.floor(preempt / BLINK_MS));
  const out: Blink[] = [];
  if (firstTime > 6000) out.push({ start: firstTime - preempt - 900, times: MIN_BLINKS + extra });
  for (const pause of breaks) {
    const blinks = Math.min(MIN_BLINKS, Math.floor((pause.end - pause.start) / BLINK_MS));
    out.push({ start: pause.end - blinks * BLINK_MS, times: blinks + extra });
  }
  return out;
}

/** Encendidas la primera mitad de cada parpadeo. */
export const arrowsOn = (blinks: readonly Blink[], t: number): boolean =>
  blinks.some((b) => t >= b.start && t < b.start + b.times * BLINK_MS && (t - b.start) % BLINK_MS < BLINK_MS / 2);

export class WarningArrows {
  readonly view = new Container();
  private readonly arrows: Container[] = [];
  private skin: DroidSkin | null | undefined;
  private inward = false;

  constructor() {
    this.view.scale.set(DANSER_SCALE);
    this.view.visible = false;
  }

  private build(skin: DroidSkin | null): void {
    this.skin = skin;
    for (const child of this.view.removeChildren()) child.destroy({ children: true });
    this.arrows.length = 0;
    const own = skin?.texture('arrow-warning');
    const texture: Texture | undefined = own ?? skin?.texture('play-warningarrow');
    // Las skins ≥ 2.0 tiñen de rojo `play-warningarrow`.
    const version = skin?.version === 'latest' ? 99 : Number.parseFloat(skin?.version ?? '') || 1;
    const width = 768 * 16 / 9;
    const x0 = this.inward ? BOARD_CLEAR : 128;
    for (const [x, y, flip] of [[x0, 160, 1], [x0, 608, 1], [width - x0, 160, -1], [width - x0, 608, -1]] as const) {
      let arrow: Container;
      if (texture) {
        const sprite = new Sprite(texture);
        sprite.anchor.set(0.5);
        sprite.tint = !own && version >= 2 ? 0xff0000 : 0xffffff;
        arrow = sprite;
      } else {
        arrow = new Graphics().poly([-55, -18, 0, -18, 0, -45, 55, 0, 0, 45, 0, 18, -55, 18]).fill({ color: 0xff2f2f }).stroke({ width: 5, color: 0xffffff });
      }
      arrow.position.set(x, y);
      arrow.scale.x = flip;
      this.view.addChild(arrow);
      this.arrows.push(arrow);
    }
  }

  /** Con marcador en pantalla las flechas se meten hacia dentro para no encimarse. */
  update(on: boolean, skin: DroidSkin | null, board = false): void {
    this.view.visible = on;
    if (!on) return;
    if (this.skin !== skin || !this.arrows.length || board !== this.inward) {
      this.inward = board;
      this.build(skin);
    }
  }
}
