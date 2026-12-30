/**
 * Overlay del estilo «Como el video»: tarjeta del mapa en la intro, barra superior, panel inferior, gráfica,
 * historial de toques y franja de dificultad al final. Coordenadas de 1280×720 medidas en la grabación de
 * referencia. Todo sale del tiempo de beatmap.
 */
import { Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import type { FingerTrack } from '../replay/types';
import { transition } from './rollingDigits';
import { RollingText } from './videoHud';

const PINK = 0xc26a6e, PINK_DARK = 0x4a2628, STAR = 0xf5c451;
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const out = (p: number): number => 1 - (1 - clamp01(p)) ** 3;

export interface MapInfo {
  title: string; artist: string; version: string; mapper: string;
  ar: number; od: number; cs: number; hp: number;
  /** Tiempo de aparición y ventana de 300 reales, en ms. */
  preemptMs: number; hit300Ms: number;
  stars: number | null; bpm: number;
  /** Densidad de movimiento por tramo, 0–1. */
  curve: readonly number[];
}

export interface OverlayState {
  info: MapInfo; rate: number;
  /** Primer objeto, momento en que aparece y final del último (ms de beatmap). */
  first: number; appears: number; last: number;
  /** La franja final se quita cuando entran los resultados. */
  resultsAt: number | null;
  thumbnail: Texture | null; avatar: Texture | null; player: string; rank: number | null;
  score: (t: number) => number; accuracy: (t: number) => number; combo: (t: number) => number;
  grade: (t: number) => string; stars: ((t: number) => number) | null; bpm: number;
  pp: ((t: number) => number) | null; maxPp: ((t: number) => number) | null;
  maxCombo: number; hp: number; counts: { sb: number; miss: number; ok: number; meh: number; ur: number };
  fingers: FingerTrack | null;
  show: { score: boolean; hp: boolean; combo: boolean; pp: boolean; ur: boolean; keys: boolean; graph: boolean };
}

/** Tarjeta del mapa: entra al empezar y baja desvaneciéndose cuando aparece el primer objeto. */
export function cardState(t: number, appears: number, introStart: number, rate: number): { alpha: number; y: number } {
  const enter = clamp01((t - introStart) / (300 * rate));
  const leave = clamp01((t - appears) / (600 * rate));
  return { alpha: enter * (1 - leave), y: leave * leave * 160 };
}

const spaced = (n: number): string => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ' ');
const cut = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

const label = (size: number, fill = 0xffffff, weight: '500' | '700' = '700', ax = 0): Text => {
  const text = new Text({ text: '', style: { fontFamily: 'Nunito, sans-serif', fontSize: size, fontWeight: weight, fill }, resolution: 2 });
  text.anchor.set(ax, 0.5);
  return text;
};
const put = (text: Text, value: string, x: number, y: number): Text => {
  text.text = value;
  text.position.set(x, y);
  return text;
};
function star(g: Graphics, x: number, y: number, r: number, color: number): void {
  g.star(x, y, 5, r, r * 0.48).fill(color);
}

/** Dígitos que ruedan al cambiar; `align` 0 izquierda, 0.5 centro, 1 derecha respecto a `x`. */
class Counter {
  readonly view: RollingText;
  constructor(size: number) { this.view = new RollingText(size, '700'); }
  set(t: number, f: (time: number) => string, x: number, y: number, align = 0): number {
    const tr = transition(f, t);
    const width = this.view.set(tr.value, tr.prev, tr.p, false);
    this.view.position.set(x - width * align, y);
    return width;
  }
}

class TopBar extends Container {
  private readonly g = new Graphics();
  private readonly avatar = new Sprite(Texture.WHITE);
  private readonly playerName = label(17, 0xffffff, '700', 0.5);
  private readonly rank = label(16, 0xffffff, '700', 1);
  private readonly stars = new Counter(17);
  private readonly bpm = label(17, 0xffffff, '700', 0.5);
  private readonly score = new Counter(17);
  private readonly acc = new Counter(17);
  private readonly grade = label(18, 0x7be08a);

  constructor() {
    super();
    this.addChild(this.g, this.avatar, this.playerName, this.rank, this.stars.view, this.bpm, this.score.view, this.acc.view, this.grade);
  }

  update(t: number, s: OverlayState): void {
    const g = this.g.clear();
    // Barra de vida en dos brazos que bajan hacia el avatar.
    const arm = (dir: 1 | -1, to: number, width: number, color: number): void => {
      // Distancia horizontal al centro; la vida llena desde el avatar hacia fuera.
      const end = 32 + 292 * to;
      const at = (d: number): [number, number] => [640 + dir * d, 45 - 13 * (1 - Math.cos(Math.PI * clamp01((d - 54) / 52)))];
      const shown = [32, 54, 58, 63, 67, 71, 76, 80, 84, 89, 93, 97, 102, 106].filter((d) => d < end).concat(end).map(at);
      g.moveTo(...shown[0]!);
      for (const p of shown.slice(1)) g.lineTo(...p);
      g.stroke({ width, color, cap: 'round', join: 'round' });
    };
    if (s.show.hp) for (const dir of [1, -1] as const) { arm(dir, 1, 8, PINK_DARK); if (s.hp > 0) arm(dir, s.hp, 5, PINK); }
    this.avatar.texture = s.avatar ?? Texture.WHITE;
    this.avatar.tint = s.avatar ? 0xffffff : 0x4a4a55;
    this.avatar.position.set(615, 10);
    this.avatar.setSize(50, 50);
    put(this.playerName, cut(s.player, 18), 640, 77);
    put(this.rank, s.rank === null ? '' : `#${s.rank}`, 605, 25);
    if (s.stars) {
      star(g, 333, 42, 8, 0xd9b8bc);
      this.stars.set(t, (time) => s.stars!(time).toFixed(1), 346, 31);
    }
    this.stars.view.visible = !!s.stars;
    put(this.bpm, `${s.bpm}bpm`, 494, 42);
    this.score.view.visible = this.acc.view.visible = this.grade.visible = s.show.score;
    this.score.set(t, (time) => spaced(s.score(time)), 817, 31, 0.5);
    this.acc.set(t, (time) => `${(s.accuracy(time) * 100).toFixed(2)}%`, 941, 31, 1);
    put(this.grade, s.grade(t).replace(/H$/, ''), 947, 42);
  }
}

class BottomBar extends Container {
  private readonly g = new Graphics();
  private readonly combo = new Counter(18);
  private readonly pp = new Counter(18);
  private readonly columns = (['SB', 'Miss', 'UR', 'Ok', 'Meh'] as const).map((name, i) => {
    const color = [0xd8d8e0, 0xff6b7d, 0xffffff, 0x7be08a, 0xf0c878][i]!;
    const title = label(11, color, '700', 0.5), value = label(19, color, '700', 0.5);
    title.text = name;
    title.position.set([549, 596, 640, 687, 733][i]!, 657);
    value.y = 674;
    value.x = title.x;
    this.addChild(title, value);
    return { title, value };
  });

  constructor() {
    super();
    this.addChildAt(this.g, 0);
    this.addChild(this.combo.view, this.pp.view);
  }

  update(t: number, s: OverlayState): void {
    const g = this.g.clear();
    const badge = (x: number, width: number): void => { g.roundRect(x, 675, width, 32, 7).fill({ color: PINK, alpha: 0.55 }); };
    this.combo.view.visible = s.show.combo;
    if (s.show.combo) {
      const broke = s.maxCombo > s.combo(t);
      const width = this.combo.set(t, (time) => (broke ? `${s.combo(time)} / ${s.maxCombo}x` : `${s.combo(time)}x`), 497, 680, 1);
      badge(497 - width - 16, width + 30);
    }
    this.pp.view.visible = s.show.pp && !!s.pp;
    if (s.show.pp && s.pp) {
      const width = this.pp.set(t, (time) => (s.maxPp ? `${spaced(s.pp!(time))} / ${Math.round(s.maxPp(time))}pp` : `${spaced(s.pp!(time))}pp`), 787, 680);
      badge(773, width + 30);
    }
    const values = [s.counts.sb, s.counts.miss, Math.round(s.counts.ur), s.counts.ok, s.counts.meh];
    this.columns.forEach((c, i) => {
      // Los conteos salen cuando dejan de ser cero; el UR está siempre.
      c.title.visible = c.value.visible = i === 2 ? s.show.ur : values[i]! > 0;
      c.value.text = String(values[i]);
    });
  }
}

class Graph extends Container {
  private readonly g = new Graphics();
  constructor() { super(); this.addChild(this.g); }
  update(t: number, s: OverlayState): void {
    const g = this.g.clear();
    if (!s.show.graph) return;
    const progress = clamp01((t - s.first) / Math.max(1, s.last - s.first));
    const n = s.info.curve.length;
    s.info.curve.forEach((v, i) => {
      g.rect(8 + i * (168 / n), 165 - v * 52, 168 / n, v * 52 + 1).fill({ color: i / n <= progress ? PINK : 0xffffff, alpha: i / n <= progress ? 0.85 : 0.3 });
    });
  }
}

/** Un carril por dedo: las pulsaciones se desplazan hacia la izquierda, con el total a la derecha. */
class Presses extends Container {
  private readonly g = new Graphics();
  private readonly counts = [label(13), label(13)];
  constructor() { super(); this.addChild(this.g, ...this.counts); }
  update(t: number, s: OverlayState): void {
    const g = this.g.clear();
    const fingers = s.show.keys ? s.fingers : null;
    this.counts.forEach((text, id) => {
      text.visible = !!fingers;
      if (!fingers) return;
      const y = 178 + id * 22;
      const step = (12 * s.rate), slots = 100;
      let from = -1;
      for (let i = 0; i <= slots; i++) {
        const down = i < slots && fingers.fingerAt(id, t - (slots - 1 - i) * step) !== null;
        if (down && from < 0) from = i;
        else if (!down && from >= 0) {
          g.roundRect(1120 + from * 1.3, y, Math.max(3, (i - from) * 1.3), 12, 2).fill({ color: PINK, alpha: 0.9 });
          from = -1;
        }
      }
      put(text, String(fingers.pressCount(id, t)), 1257, y + 6);
    });
  }
}

class MapCard extends Container {
  private readonly g = new Graphics();
  private readonly thumb = new Sprite(Texture.EMPTY);
  private readonly texts: Text[] = [];
  private key = '';
  constructor() { super(); this.addChild(this.g, this.thumb); }

  update(s: OverlayState): void {
    const i = s.info;
    const key = `${i.title}|${i.version}|${i.ar}|${i.od}|${i.cs}|${i.hp}|${i.stars}|${s.thumbnail?.uid}`;
    if (key === this.key) return;
    this.key = key;
    for (const t of this.texts.splice(0)) t.destroy();
    const g = this.g.clear();
    const add = (value: string, x: number, y: number, size: number, fill = 0xffffff, ax = 0): void => {
      const t = put(label(size, fill, '700', ax), value, x, y);
      this.texts.push(t);
      this.addChild(t);
    };
    g.roundRect(345, 186, 590, 80, 10).fill({ color: PINK, alpha: 0.95 });
    g.roundRect(345, 302, 590, 268, 10).fill({ color: PINK_DARK, alpha: 0.95 });
    this.thumb.visible = !!s.thumbnail;
    if (s.thumbnail) {
      this.thumb.texture = s.thumbnail;
      this.thumb.position.set(358, 201);
      this.thumb.setSize(72, 50);
    }
    add(cut(`${i.title} [${i.version}]`, 44), 446, 216, 18);
    add(cut(`by ${i.artist}`, 52), 446, 240, 14);
    const bar = (name: string, value: number, x: number, y: number, color: number, inside: string): void => {
      add(name, x, y, 12);
      g.roundRect(x + 24, y - 7, 244, 14, 3).fill({ color, alpha: 0.3 });
      g.roundRect(x + 24, y - 7, 244 * clamp01(value / 11), 14, 3).fill(color);
      add(inside, x + 29, y, 10);
      add(value.toFixed(2), x + 263, y, 10, 0xffffff, 1);
    };
    bar('AR', i.ar, 358, 323, 0x7fc75a, `${Math.round(i.preemptMs)}ms`);
    bar('OD', i.od, 358, 344, 0xa15fd6, `${i.hit300Ms.toFixed(1)}ms`);
    bar('CS', i.cs, 654, 323, 0xd95a5f, '');
    bar('HP', i.hp, 654, 344, 0x5f72d6, '');
    add('Densidad del mapa', 920, 370, 11, 0xd9a0a4, 1);
    g.rect(372, 385, 548, 130).stroke({ width: 1, color: 0xffffff, alpha: 0.12 });
    i.curve.forEach((v, k) => {
      const x = 372 + (k / Math.max(1, i.curve.length - 1)) * 548, y = 512 - v * 120;
      if (k === 0) g.moveTo(x, y); else g.lineTo(x, y);
    });
    if (i.curve.length > 1) g.stroke({ width: 2.5, color: 0xf0a0a4 });
    add(`mapa de ${cut(i.mapper, 24)}`, 920, 547, 13, 0xffffff, 1);
    if (i.stars !== null) star(g, 578, 600, 10, STAR);
    add(`${i.stars === null ? '' : `${i.stars.toFixed(2)}  •  `}${i.bpm}bpm`, 594, 600, 17);
  }
}

class EndBar extends Container {
  private readonly g = new Graphics();
  private readonly texts = Array.from({ length: 9 }, (_, i) => label(i === 8 ? 24 : 13, i === 8 ? STAR : 0xffffff, '700', i === 8 ? 0.5 : i % 2 ? 1 : 0));
  constructor() { super(); this.addChild(this.g, ...this.texts); }
  update(s: OverlayState): void {
    const g = this.g.clear();
    const i = s.info;
    g.rect(0, 0, 1280, 62).fill({ color: 0x000000, alpha: 0.45 });
    const stats = [['CS', i.cs, 0xd95a5f, 340], ['AR', i.ar, 0x7fc75a, 458], ['OD', i.od, 0xa15fd6, 722], ['HP', i.hp, 0x5f72d6, 840]] as const;
    stats.forEach(([name, value, color, x], k) => {
      g.roundRect(x, 8, 100, 5, 2.5).fill({ color, alpha: 0.3 });
      g.roundRect(x, 8, 100 * clamp01(value / 11), 5, 2.5).fill(color);
      put(this.texts[k * 2]!, `${name}:`, x, 26);
      put(this.texts[k * 2 + 1]!, value.toFixed(2), x + 100, 26);
    });
    this.texts[8]!.visible = i.stars !== null;
    if (i.stars !== null) {
      star(g, 640, 15, 12, STAR);
      put(this.texts[8]!, i.stars.toFixed(2), 640, 42);
    }
  }
}

export class VideoOverlay {
  /** Van dentro del HUD (se pueden mover). */
  readonly top = new TopBar();
  readonly bottom = new BottomBar();
  readonly graph = new Graph();
  readonly presses = new Presses();
  /** Van por encima de todo y no se atenúan con el HUD. */
  readonly screen = new Container();
  private readonly card = new MapCard();
  private readonly end = new EndBar();

  constructor() {
    this.screen.addChild(this.card, this.end);
    this.hide();
  }

  hide(): void {
    for (const view of [this.top, this.bottom, this.graph, this.presses, this.screen]) view.visible = false;
  }

  update(t: number, s: OverlayState, introStart: number): void {
    for (const view of [this.top, this.bottom, this.graph, this.presses, this.screen]) view.visible = true;
    this.top.update(t, s);
    this.bottom.update(t, s);
    this.graph.update(t, s);
    this.presses.update(t, s);
    const card = cardState(t, s.appears, introStart, s.rate);
    this.card.visible = card.alpha > 0;
    if (this.card.visible) {
      this.card.update(s);
      this.card.alpha = card.alpha;
      this.card.y = card.y;
    }
    const since = (t - s.last - 500 * s.rate) / (500 * s.rate);
    this.end.visible = since > 0 && (s.resultsAt === null || t < s.resultsAt);
    if (this.end.visible) {
      this.end.update(s);
      this.end.y = -62 * (1 - out(since));
    }
  }
}
