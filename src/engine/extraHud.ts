/** Elementos opcionales al estilo o!rdr: contador de golpes, indicador de dedos y mods. Coordenadas de 1280×720. */
import { Container, Graphics, Sprite, Text } from 'pixi.js';
import { MOD_ASPECT, modIcon } from './modIcons';
import type { FingerTrack } from '../replay/types';

const label = (size: number, fill = 0xffffff): Text =>
  new Text({ text: '', style: { fill, fontSize: size, fontWeight: '700', fontFamily: 'sans-serif', stroke: { color: 0x000000, width: 3 } } });

export interface ExtraHudState {
  t: number;
  counts: { n100: number; n50: number; misses: number } | null;
  fingers: FingerTrack | null;
  mods: readonly string[];
  show: { hitCounter: boolean; keys: boolean; mods: boolean };
  /** Borde superior de los iconos de mods. */
  modsY: number;
}

export class ExtraHud {
  readonly counterView = new Container();
  readonly keysView = new Container();
  readonly modsView = new Container();
  private readonly counter = [label(30, 0x88e070), label(30, 0xf0c040), label(30, 0xff5a5a)];
  private readonly boxes = new Graphics();
  private readonly keys = [label(20), label(20), label(20), label(20)];
  private readonly mods = new Container();
  private modsKey = '';

  constructor() {
    this.counter.forEach((text, i) => { text.position.set(16, 290 + i * 40); });
    for (const key of this.keys) key.anchor.set(0.5);
    this.mods.position.set(1268, 130);
    this.counterView.addChild(...this.counter);
    this.keysView.addChild(this.boxes, ...this.keys);
    this.modsView.addChild(this.mods);
  }

  /** Iconos alineados a la derecha; un mod sin icono se escribe. */
  private drawMods(mods: readonly string[]): void {
    const key = mods.map((m) => `${m}:${modIcon(m) ? 1 : 0}`).join();
    if (key === this.modsKey) return;
    this.modsKey = key;
    for (const child of this.mods.removeChildren()) child.destroy({ children: true });
    let x = 0;
    for (const acronym of [...mods].reverse()) {
      const texture = modIcon(acronym);
      const view = texture ? new Sprite(texture) : label(22);
      if (view instanceof Sprite) view.setSize(36 * MOD_ASPECT, 36);
      else view.text = acronym;
      x -= view.width + 4;
      view.position.set(x + 4, 0);
      this.mods.addChild(view);
    }
  }

  update(s: ExtraHudState): void {
    this.counter.forEach((text, i) => {
      text.visible = s.show.hitCounter && !!s.counts;
      if (s.counts) text.text = `${['100', '50', 'X'][i]}: ${[s.counts.n100, s.counts.n50, s.counts.misses][i]}`;
    });
    this.boxes.clear();
    const fingers = s.show.keys ? s.fingers?.lanes ?? null : null;
    // Los dos primeros dedos siempre; el 3.º y 4.º solo si ya han tocado.
    this.keys.forEach((key, id) => {
      const count = fingers ? fingers.pressCount(id, s.t) : 0;
      key.visible = !!fingers && (id < 2 || count > 0);
      if (!key.visible) return;
      const y = 270 + id * 52;
      const down = fingers!.fingerAt(id, s.t) !== null;
      this.boxes.roundRect(1222, y, 46, 46, 8).fill({ color: down ? 0x38a9ff : 0x000000, alpha: down ? 0.9 : 0.55 }).stroke({ width: 2, color: 0xffffff, alpha: 0.7 });
      key.text = String(count);
      key.position.set(1245, y + 23);
    });
    this.mods.y = s.modsY;
    this.mods.visible = s.show.mods && s.mods.length > 0;
    if (this.mods.visible) this.drawMods(s.mods);
  }
}
