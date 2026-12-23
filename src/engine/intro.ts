/**
 * Intro de danser-go (GPL-3.0): logo central (`states/components/common/coin.go`, `beatsynced.go`) y aviso de
 * epilepsia (`player.go`, `drawEpilepsyWarning`). La imagen del aviso es `assets/textures/warning.png` de danser.
 */
import { Assets, Container, Sprite, type Texture } from 'pixi.js';
import logoUrl from '../assets/intro-logo.png';
import warningUrl from '../assets/danser-warning.png';
import type { TimingPoint } from '../beatmap/types';

/** `coin.SetScale(0.25 · lado menor)` por el 1,05 de `coin.go`: diámetro base respecto al lado menor. */
const LOGO_SIZE = 0.25 * 2 * 1.05;

const outQuad = (t: number): number => t * (2 - t);

/** Latido 0–0,5 de `BeatSynced` con volumen constante, suavizado a la mitad por cada 1/60 s. */
export function beatAt(points: readonly TimingPoint[], t: number, rate: number): number {
  const base = points.filter((p) => p.beatLength > 0);
  if (!base.length) return 0;
  let beat = 0;
  for (let k = 0; k < 8; k++) {
    const time = t - k * (1000 / 60) * rate;
    let tp = base[0]!;
    for (const p of base) if (p.time <= time) tp = p;
    const phase = ((((time - tp.time) / tp.beatLength) % 1) + 1) % 1;
    beat += 0.5 ** (k + 1) * 0.5 * (1 - phase);
  }
  return beat;
}

export class Intro {
  /** Va sobre el fondo y bajo el campo de juego. */
  readonly logo = new Container();
  /** Va encima de todo. */
  readonly warning = new Container();
  private constructor(
    private readonly bottom: Sprite, private readonly top: Sprite, private readonly sign: Sprite,
    private readonly width: number, private readonly height: number,
  ) {
    this.logo.addChild(bottom, top);
    this.warning.addChild(sign);
    for (const s of [bottom, top, sign]) { s.anchor.set(0.5); s.position.set(width / 2, height / 2); }
    this.logo.visible = false;
    this.warning.visible = false;
  }

  static async load(width: number, height: number): Promise<Intro> {
    const [logo, warning] = await Promise.all([Assets.load<Texture>(logoUrl), Assets.load<Texture>(warningUrl)]);
    return new Intro(new Sprite(logo), new Sprite(logo), new Sprite(warning), width, height);
  }

  update(logoAlpha: number, beat: number, warningAlpha: number): void {
    this.logo.visible = logoAlpha >= 0.01;
    if (this.logo.visible) {
      const size = LOGO_SIZE * Math.min(this.width, this.height);
      const eased = outQuad(beat);
      this.bottom.width = this.bottom.height = size * (1.05 - eased * 0.05);
      this.top.width = this.top.height = size * (1.05 + eased * 0.03);
      this.bottom.alpha = logoAlpha;
      this.top.alpha = 0.3 * (1 - eased) * logoAlpha;
    }
    this.warning.visible = warningAlpha >= 0.01;
    if (this.warning.visible) {
      const { width, height } = this.sign.texture;
      this.sign.scale.set(Math.min(this.width / width, this.height / height) * 0.66);
      this.warning.alpha = warningAlpha;
    }
  }
}
