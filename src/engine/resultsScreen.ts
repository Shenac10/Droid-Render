/**
 * Pantalla de resultados. Los tiempos son los de danser-go (`overlays/play/ranking.go`, GPL-3.0), igual que el cuadro de
 * estadísticas y la gráfica de vida; las posiciones son las de `ScoringScene` de osu!droid, que es para las que están
 * dibujadas las skins de droid. La escena es de 1280×720, la resolución lógica del cliente en 16:9.
 */
import { modIcon } from './modIcons';
import { Container, Graphics, Sprite, Text, type Texture } from 'pixi.js';
import type { ResultsData } from '../replay/results';
import type { DroidSkin } from './skin';

const W = 1280;
const H = 720;
/** `scaledContainer.setPosition(0f, 100f)`. */
const PANEL_Y = 100;
/** `panel`: tamaño de la textura × 0,9. */
const PANEL_SCALE = 0.9;
/** danser dibuja el fondo del mapa al 75 %. */
const BG_TINT = 0xbfbfbf;

const MOD_ICONS: Record<string, string> = {
  AT: 'autoplay', DT: 'doubletime', EZ: 'easy', FL: 'flashlight', HT: 'halftime', HR: 'hardrock', HD: 'hidden', NC: 'nightcore',
  NF: 'nofail', PF: 'perfect', PR: 'precise', RX: 'relax', AP: 'relax2', RE: 'reallyeasy', V2: 'scorev2', SD: 'suddendeath',
  SC: 'smallcircle', MR: 'mirror', TC: 'traceable',
};

const HIT_ICONS = [
  // [textura, centro x, centro y, clave, x del número, y del número]
  ['hit300', 70, 130, 'h300', 138, 110], ['hit100', 70, 222, 'h100', 138, 195], ['hit50', 70, 314, 'h50', 138, 280],
  ['hit300g', 340, 130, 'h300k', 400, 110], ['hit100k', 340, 222, 'h100k', 400, 195], ['hit0', 340, 314, 'misses', 400, 280],
] as const;

const label = (value: string, size: number, fill = 0xffffff, weight: '400' | '700' = '400'): Text =>
  new Text({ text: value, style: { fill, fontSize: size, fontWeight: weight, fontFamily: 'sans-serif' } });

function place<T extends Container>(node: T, x: number, y: number): T {
  node.position.set(x, y);
  return node;
}

/** Líneas del cuadro de estadísticas de danser; entre paréntesis, los valores en tiempo real si la velocidad no es 1. */
export function statsLines(r: ResultsData): string[] {
  const real = (v: number): string => (v / r.rate).toFixed(2);
  const changed = Math.abs(r.rate - 1) > 1e-6;
  return [
    `Slider ticks: ${r.sliderTicks[0]}/${r.sliderTicks[1]}`,
    `Slider repeats: ${r.sliderRepeats[0]}/${r.sliderRepeats[1]}`,
    `Slider ends: ${r.sliderEnds[0]}/${r.sliderEnds[1]}`,
    'Accuracy:',
    `Error: ${r.earlyError.toFixed(2)}ms - ${r.lateError.toFixed(2)}ms avg`,
    ...(changed ? [`            (${real(r.earlyError)}ms - ${real(r.lateError)}ms)`] : []),
    `Unstable Rate: ${r.unstableRate.toFixed(2)}${changed ? ` (${real(r.unstableRate)})` : ''}`,
  ];
}

export class ResultsScreen {
  readonly view = new Container();
  private readonly background = new Sprite();
  private readonly content = new Container();
  private data: ResultsData | null = null;
  private skin: DroidSkin | null = null;
  private dirty = true;

  constructor() {
    const base = new Graphics().rect(0, 0, W, H).fill(0x101018);
    this.background.visible = false;
    this.background.tint = BG_TINT;
    this.view.addChild(base, this.background, this.content);
    this.view.visible = false;
  }

  set(data: ResultsData | null, skin: DroidSkin | null): void {
    this.data = data;
    this.skin = skin;
    this.dirty = true;
  }

  setBackground(texture: Texture | null): void {
    this.background.visible = texture !== null;
    if (!texture) return;
    const scale = Math.max(W / texture.width, H / texture.height);
    this.background.texture = texture;
    this.background.scale.set(scale);
    this.background.position.set((W - texture.width * scale) / 2, (H - texture.height * scale) / 2);
  }

  update(alpha: number): void {
    this.view.visible = alpha > 0 && this.data !== null;
    if (!this.view.visible) return;
    this.view.alpha = alpha;
    if (this.dirty) this.build(this.data!);
  }

  private sprite(name: string, x: number, y: number): Sprite | null {
    const texture = this.skin?.texture(name);
    return texture ? place(new Sprite(texture), x, y) : null;
  }

  /** `ScoreNumber`: glifos `score-*` seguidos; sin skin, texto del sistema. */
  private number(value: string, x: number, y: number): Container {
    const skin = this.skin;
    const prefix = skin?.config.scorePrefix ?? 'score';
    const names: Record<string, string> = { '.': '.', '%': '%', x: 'x' };
    const glyphs = [...value].map((c) => skin?.digitTexture(prefix, names[c] ?? c));
    if (glyphs.some((g) => !g)) return place(label(value, 40, 0xffffff, '700'), x, y);
    const row = new Container();
    let dx = 0;
    for (const texture of glyphs) {
      row.addChild(place(new Sprite(texture!), dx, 0));
      dx += texture!.width;
    }
    return place(row, x, y);
  }

  private build(r: ResultsData): void {
    this.dirty = false;
    this.content.removeChildren().forEach((c) => c.destroy({ children: true }));
    const panel = new Container();
    panel.position.set(0, PANEL_Y);

    const panelSprite = this.sprite('ranking-panel', 0, 0);
    if (panelSprite) { panelSprite.scale.set(PANEL_SCALE); panel.addChild(panelSprite); }
    else panel.addChild(new Graphics().rect(0, 0, 580, 440).fill({ color: 0x000000, alpha: 0.6 }));

    for (const [name, cx, cy, key, nx, ny] of HIT_ICONS) {
      const icon = this.skin?.texture(name);
      if (icon) {
        const s = new Sprite(icon);
        s.anchor.set(0.5);
        panel.addChild(place(s, cx, cy));
      } else {
        const t = label(name.slice(3) === '0' ? 'miss' : name.slice(3), 30, 0xffffff, '700');
        t.anchor.set(0.5);
        panel.addChild(place(t, cx, cy));
      }
      panel.addChild(this.number(`${r[key]}x`, nx, ny));
    }

    panel.addChild(this.number(String(r.score).padStart(8, '0'), 220, 18));
    for (const [name, text, x] of [['ranking-maxcombo', 'Max Combo', 20], ['ranking-accuracy', 'Accuracy', 260]] as const) {
      panel.addChild(this.sprite(name, x, 332) ?? place(label(text, 24, 0xffffff, '700'), x, 332));
    }
    panel.addChild(this.number(`${r.maxCombo}x`, 20, 370));
    const accuracy = this.number(`${(r.accuracy * 100).toFixed(2)}%`, 260, 370);
    panel.addChild(accuracy);
    if (r.perfect) {
      const perfect = this.sprite('ranking-perfect', 0, 370 + accuracy.height + 10);
      if (perfect) panel.addChild(perfect);
    }
    this.content.addChild(panel);

    const top = new Graphics().rect(0, 0, W, 100).fill({ color: 0x000000, alpha: 0.8 });
    this.content.addChild(top);
    const title = this.skin?.texture('ranking-title');
    if (title) this.content.addChild(place(new Sprite(title), (W * 5) / 6 - title.width / 2, 0));

    this.content.addChild(
      place(label(r.title, 28, 0xffffff, '700'), 5, 4),
      place(label(r.mapper, 20), 5, 40),
      place(label(`Played by ${r.player}${r.playedAt ? ` on ${r.playedAt}` : ''}`, 20), 5, 66),
    );

    const mark = this.skin?.texture(`ranking-${r.mark}`);
    const markW = mark?.width ?? 200;
    const markH = mark?.height ?? 260;
    const markX = (W * 5) / 6 - markW / 2;
    if (mark) this.content.addChild(place(new Sprite(mark), markX, 80));
    else {
      const t = label(r.mark, 180, 0xffffff, '700');
      t.anchor.set(0.5);
      this.content.addChild(place(t, markX + markW / 2, 80 + markH / 2));
    }

    // Cada icono se solapa 30 px con el anterior, como en el cliente; los recuadros de texto (mods sin textura) no.
    let modX = markX - 30;
    const modY = 80 + (markH * 2) / 3;
    for (const acronym of r.mods) {
      const icon = modIcon(acronym);
      const texture = icon ?? this.skin?.texture(`selection-mod-${MOD_ICONS[acronym] ?? ''}`);
      if (texture) {
        const s = place(new Sprite(texture), modX, modY);
        s.setSize(68, 66);
        this.content.addChild(s);
        modX -= 30;
      } else {
        const box = new Container();
        box.addChild(new Graphics().roundRect(4, 14, 60, 38, 10).fill({ color: 0x000000, alpha: 0.75 }));
        const t = label(acronym, 24, 0xffffff, '700');
        t.anchor.set(0.5);
        box.addChild(place(t, 34, 33));
        this.content.addChild(place(box, modX, modY));
        modX -= 64;
      }
    }

    this.buildGraph(r);
    this.buildStats(r);
    if (r.pp !== null) {
      const pp = label(`${r.pp.toFixed(2)}dpp`, 52, 0xffffff, '700');
      pp.anchor.set(0.5);
      pp.style.dropShadow = { color: 0x000000, alpha: 0.6, distance: 2, blur: 0, angle: Math.PI / 4 };
      this.content.addChild(place(pp, (W * 5) / 6, 620));
    }
  }

  private buildGraph(r: ResultsData): void {
    // danser: textura `ranking-graph` (~308×156) y trazo de 298×137,6 a 8 px del borde; aquí al 90 % como el panel.
    const x = 20, y = 550, w = 308 * PANEL_SCALE, h = 156 * PANEL_SCALE;
    const frame = this.skin?.texture('ranking-graph');
    if (frame) {
      const s = place(new Sprite(frame), x, y);
      s.scale.set(PANEL_SCALE);
      this.content.addChild(s);
    } else this.content.addChild(new Graphics().rect(x, y, w, h).fill({ color: 0x000000, alpha: 0.6 }));
    const points = r.hpGraph;
    if (points.length < 2) return;
    const begin = points[0]!.time;
    const span = Math.max(1, points[points.length - 1]!.time - begin);
    const lines = new Graphics();
    const px = (time: number): number => x + PANEL_SCALE * (8 + (298 * (time - begin)) / span);
    const py = (hp: number): number => y + PANEL_SCALE * (8 + 137.6 * (1 - hp));
    for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i]!, b = points[i + 1]!;
      lines.moveTo(px(a.time), py(a.hp)).lineTo(px(b.time), py(b.hp))
        .stroke({ width: 2, color: (a.hp + b.hp) / 2 > 0.5 ? 0x33ff33 : 0xff3333 });
    }
    this.content.addChild(lines);
  }

  private buildStats(r: ResultsData): void {
    const x = 348, y = 550;
    const texts = statsLines(r).map((line, i) => place(label(line, 16), x + 8, y + 6 + i * 20));
    const w = Math.max(...texts.map((t) => t.width)) + 16;
    const h = texts.length * 20 + 12;
    this.content.addChild(new Graphics().rect(x, y, w, h).fill({ color: 0x000000, alpha: 0.8 }).stroke({ width: 2, color: 0xffffff }), ...texts);
  }
}
