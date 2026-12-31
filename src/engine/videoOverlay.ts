/**
 * Overlay del estilo «cpol»: barra superior, panel inferior, gráfica, historial de toques y franja de
 * dificultad al final. Coordenadas de 1280×720 medidas en la grabación de referencia. Cada pieza es un
 * contenedor propio para poder moverla por separado. Todo sale del tiempo de beatmap.
 */
import { cpolGradeColor } from './gradeColors';
import { Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import type { FingerTrack } from '../replay/types';
import { transition } from './rollingDigits';
import { fitText, Placeholder, RollingText } from './videoHud';

const BASE_PINK = 0xc26a6e, STAR = 0xf5c451;
// Colores del overlay; `VideoOverlay.update` los cambia según el color elegido.
let PINK = BASE_PINK, PANEL = 0x1c1c1c, PANEL_DARK = 0x4a2628;
/** Mezcla un color con negro (`k` = parte del color que queda). */
/** Color de los paneles cpol para un color de acento (null = el original). */
export const panelColor = (accent: number | null): number => (accent === null ? 0x1c1c1c : shade(accent, 0.3));
const shade = (c: number, k: number): number => (Math.round((c >> 16 & 255) * k) << 16) | (Math.round((c >> 8 & 255) * k) << 8) | Math.round((c & 255) * k);
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const out = (p: number): number => 1 - (1 - clamp01(p)) ** 3;

export interface MapStats { ar: number; od: number; cs: number; hp: number; stars: number | null }

export interface Counts { sb: number; miss: number; ok: number; meh: number; ur: number }

export interface OverlayState {
  rate: number;
  /** Primer objeto y final del último (ms de beatmap). */
  first: number; last: number;
  /** La franja final se quita cuando entran los resultados. */
  resultsAt: number | null;
  map: MapStats;
  /** Las mismas curvas speed, aim y reading que la gráfica «Strain», 0–1. */
  skills: readonly [number[], number[], number[]];
  marks: readonly { time: number; grade: string }[];
  avatar: Texture | null; flag: Texture | null; player: string;
  countryRank: number | null; globalRank: number | null;
  score: (t: number) => number; accuracy: (t: number) => number; combo: (t: number) => number;
  grade: (t: number) => string; stars: ((t: number) => number) | null; bpm: number;
  pp: ((t: number) => number) | null; maxPp: ((t: number) => number) | null;
  /** Color de los overlays (null = el original) y diseño de la barra de vida. */
  accent: number | null; hpStyle: string;
  maxCombo: number; hp: number; counts: (t: number) => Counts;
  fingers: FingerTrack | null;
  show: { score: boolean; hp: boolean; combo: boolean; pp: boolean; ur: boolean; keys: boolean; graph: boolean; mapStats: boolean };
}

const spaced = (n: number): string => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ' ');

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
/** Dígitos que ruedan al cambiar; `align` 0 izquierda, 0.5 centro, 1 derecha respecto a `x`. */
class Counter {
  readonly view: RollingText;
  constructor(size: number, fill = 0xffffff) { this.view = new RollingText(size, '700', fill); }
  set(t: number, f: (time: number) => string, x: number, y: number, align = 0): number {
    const tr = transition(f, t);
    const width = this.view.set(tr.value, tr.prev, tr.p, false);
    this.view.position.set(x - width * align, y);
    return width;
  }
}

class HealthArms extends Container {
  private readonly g = new Graphics();
  constructor() { super(); this.addChild(this.g); }
  update(s: OverlayState): void {
    const g = this.g.clear();
    if (s.hpStyle === 'arms') {
      if (!s.show.hp) return;
    // Barra de vida en dos brazos que bajan hacia la foto.
    const arm = (dir: 1 | -1, to: number, width: number, color: number): void => {
      // Distancia horizontal al centro; la vida llena desde la foto hacia fuera.
      const end = 32 + 292 * to;
      const at = (d: number): [number, number] => [640 + dir * d, 45 - 13 * (1 - Math.cos(Math.PI * clamp01((d - 54) / 52)))];
      const shown = [32, 54, 58, 63, 67, 71, 76, 80, 84, 89, 93, 97, 102, 106].filter((d) => d < end).concat(end).map(at);
      g.moveTo(...shown[0]!);
      for (const p of shown.slice(1)) g.lineTo(...p);
      g.stroke({ width, color, cap: 'round', join: 'round' });
    };
    for (const dir of [1, -1] as const) { arm(dir, 1, 8, PANEL_DARK); if (s.hp > 0) arm(dir, s.hp, 5, PINK); }
      return;
    }
    // Dos paneles inclinados a los lados de la foto. La vida se vacía desde fuera hacia la foto.
    const hp = s.show.hp ? clamp01(s.hp) : 1;
    // [x interior arriba, x interior abajo, x exterior arriba, x exterior abajo]
    for (const [it, ib, ot, ob] of [[581, 567, 353, 367], [699, 715, 927, 913]] as const) {
      g.roundShape([{ x: it, y: 16 }, { x: ot, y: 16 }, { x: ob, y: 61 }, { x: ib, y: 61 }], 14).fill({ color: PANEL, alpha: hp < 1 ? 0.35 : 0.85 });
      if (hp > 0 && hp < 1) g.roundShape([{ x: it, y: 16 }, { x: it + (ot - it) * hp, y: 16 }, { x: ib + (ob - ib) * hp, y: 61 }, { x: ib, y: 61 }], Math.min(14, 100 * hp)).fill({ color: PANEL, alpha: 0.85 });
    }
  }
}

/**
 * Foto en el centro con los rankings a los lados. 'arms' es el diseño original (nacional a la izquierda, global a la
 * derecha, a la altura de 62); 'panels' (barras) los pone a la altura del nombre, con los lados cambiados.
 */
class Player extends Container {
  private readonly g = new Graphics();
  private readonly avatar = new Sprite(Texture.EMPTY);
  private readonly placeholder = new Placeholder(50);
  private readonly flag = new Sprite(Texture.EMPTY);
  private readonly playerName = label(17, 0xffffff, '700', 0.5);
  private readonly country = label(16);
  private readonly global = label(16);

  constructor() {
    super();
    this.addChild(this.g, this.placeholder, this.avatar, this.flag, this.playerName, this.country, this.global);
  }

  update(s: OverlayState): void {
    const original = s.hpStyle === 'arms';
    const g = this.g.clear();
    this.placeholder.visible = !s.avatar;
    this.placeholder.set(s.player);
    this.placeholder.position.set(615, original ? 10 : 15);
    this.avatar.visible = !!s.avatar;
    if (s.avatar) {
      this.avatar.texture = s.avatar;
      this.avatar.position.set(original ? 615 : 611, original ? 10 : 11);
      this.avatar.setSize(original ? 50 : 58, original ? 50 : 58);
    }
    fitText(this.playerName, s.player, 190);
    this.playerName.position.set(640, original ? 82 : 81);
    this.flag.visible = !!s.flag && s.countryRank !== null;
    if (this.flag.visible) {
      this.flag.texture = s.flag!;
      this.flag.position.set(original ? 556 : 729, original ? 54 : 73);
      this.flag.setSize(original ? 24 : 18, 16);
    }
    this.country.visible = s.countryRank !== null;
    this.country.anchor.x = original ? 1 : 0;
    const countryX = original ? (this.flag.visible ? 550 : 580) : this.flag.visible ? 752 : 729;
    put(this.country, `#${s.countryRank}`, countryX, original ? 62 : 81);
    this.global.visible = s.globalRank !== null;
    this.global.anchor.x = original ? 0 : 1;
    const gx = original ? 708 : 542, gy = original ? 62 : 81;
    if (s.globalRank !== null) {
      g.circle(gx, gy, 8).stroke({ width: 1.5, color: 0xffffff });
      g.ellipse(gx, gy, 3.5, 8).stroke({ width: 1, color: 0xffffff });
      g.moveTo(gx - 8, gy).lineTo(gx + 8, gy).stroke({ width: 1, color: 0xffffff });
    }
    put(this.global, `#${s.globalRank}`, original ? 722 : 528, gy);
  }
}

class Stars extends Container {
  private readonly g = new Graphics();
  private readonly value = new Counter(17);
  constructor() { super(); this.addChild(this.g, this.value.view); }
  update(t: number, s: OverlayState): void {
    const original = s.hpStyle === 'arms';
    this.g.clear();
    this.value.view.visible = !!s.stars;
    if (!s.stars) return;
    this.g.star(original ? 333 : 374, original ? 42 : 38, 5, 8, 3.84).fill(original ? 0xd9b8bc : 0xe8ff9a);
    this.value.set(t, (time) => s.stars!(time).toFixed(1), original ? 346 : 388, original ? 31 : 27);
  }
}

class Bpm extends Container {
  private readonly g = new Graphics();
  private readonly value = label(17);
  constructor() { super(); this.addChild(this.g, this.value); }
  update(s: OverlayState): void {
    this.g.clear();
    if (s.hpStyle === 'arms') {
      this.value.anchor.x = 0.5;
      put(this.value, `${s.bpm}bpm`, 494, 42);
      return;
    }
    // Metrónomo y BPM.
    this.g.poly([506, 46, 511, 30, 517, 30, 521, 46]).stroke({ width: 2, color: 0xe8ff9a });
    this.g.moveTo(513, 41).lineTo(522, 30).stroke({ width: 2, color: 0xe8ff9a });
    this.value.anchor.x = 0;
    put(this.value, `${s.bpm}`, 527, 38);
  }
}

class Score extends Container {
  private readonly original = new Counter(17);
  private readonly bars = new Counter(15);
  constructor() { super(); this.addChild(this.original.view, this.bars.view); }
  update(t: number, s: OverlayState): void {
    const original = s.hpStyle === 'arms';
    this.original.view.visible = s.show.score && original;
    this.bars.view.visible = s.show.score && !original;
    if (!s.show.score) return;
    if (original) this.original.set(t, (time) => spaced(s.score(time)), 817, 31, 0.5);
    else this.bars.set(t, (time) => spaced(s.score(time)).replace(/ /g, ','), 730, 28);
  }
}

class Accuracy extends Container {
  private readonly original = new Counter(17);
  private readonly bars = new Counter(15);
  private readonly grade = label(18, 0x7be08a);
  constructor() { super(); this.addChild(this.original.view, this.bars.view, this.grade); }
  update(t: number, s: OverlayState): void {
    const original = s.hpStyle === 'arms';
    this.original.view.visible = s.show.score && original;
    this.bars.view.visible = s.show.score && !original;
    this.grade.visible = s.show.score;
    if (!s.show.score) return;
    const value = (time: number): string => `${(s.accuracy(time) * 100).toFixed(2)}%`;
    if (original) this.original.set(t, value, 941, 31, 1);
    else this.bars.set(t, value, 885, 28, 1);
    const grade = s.grade(t);
    this.grade.style.fontSize = original ? 18 : 22;
    this.grade.style.fill = cpolGradeColor(grade);
    put(this.grade, grade.replace(/H$/, ''), original ? 947 : 895, original ? 42 : 38);
  }
}

const badge = (g: Graphics, x: number, width: number): void => { g.roundRect(x, 675, width, 32, 7).fill({ color: PINK, alpha: 0.55 }); };

class Combo extends Container {
  private readonly g = new Graphics();
  private readonly value = new Counter(18);
  constructor() { super(); this.addChild(this.g, this.value.view); }
  update(t: number, s: OverlayState): void {
    const g = this.g.clear();
    this.value.view.visible = s.show.combo;
    if (!s.show.combo) return;
    const broke = s.maxCombo > s.combo(t);
    const width = this.value.set(t, (time) => (broke ? `${s.combo(time)} / ${s.maxCombo}x` : `${s.combo(time)}x`), 497, 680, 1);
    badge(g, 497 - width - 16, width + 30);
  }
}

class Pp extends Container {
  private readonly g = new Graphics();
  private readonly value = new Counter(18);
  constructor() { super(); this.addChild(this.g, this.value.view); }
  update(t: number, s: OverlayState): void {
    const g = this.g.clear();
    this.value.view.visible = s.show.pp && !!s.pp;
    if (!s.show.pp || !s.pp) return;
    const width = this.value.set(t, (time) => (s.maxPp ? `${spaced(s.pp!(time))} / ${Math.round(s.maxPp(time))}pp` : `${spaced(s.pp!(time))}pp`), 787, 680);
    badge(g, 773, width + 30);
  }
}

/** UR y conteos sobre la barra de error; los dígitos ruedan al cambiar. */
class ResultCounts extends Container {
  private readonly columns = (['sb', 'miss', 'ur', 'ok', 'meh'] as const).map((key, i) => {
    const color = [0xd8d8e0, 0xff6b7d, 0xffffff, 0x7be08a, 0xf0c878][i]!;
    const title = label(11, color, '700', 0.5), value = new Counter(19, color);
    title.text = ['SB', 'Miss', 'UR', 'Ok', 'Meh'][i]!;
    const x = [549, 596, 640, 687, 733][i]!;
    title.position.set(x, 657);
    this.addChild(title, value.view);
    return { key, title, value, x };
  });

  update(t: number, s: OverlayState): void {
    const now = s.counts(t);
    for (const c of this.columns) {
      // Los conteos salen cuando dejan de ser cero; el UR está siempre.
      const visible = c.key === 'ur' ? s.show.ur : now[c.key] > 0;
      c.title.visible = c.value.view.visible = visible;
      if (visible) c.value.set(t, (time) => String(Math.round(s.counts(time)[c.key])), c.x, 663, 0.5);
    }
  }
}

class Graph extends Container {
  private readonly curves = new Graphics();
  private readonly g = new Graphics();
  private readonly names = [label(12), label(12), label(12)];
  private drawn: OverlayState['skills'] | null = null;
  constructor() {
    super();
    this.addChild(this.curves, this.g, ...this.names);
    ['aim', 'speed', 'reading'].forEach((name, i) => put(this.names[i]!, name, [32, 90, 158][i]!, 254));
  }
  update(t: number, s: OverlayState): void {
    const g = this.g.clear();
    for (const n of this.names) n.visible = s.show.graph;
    this.curves.visible = s.show.graph;
    if (!s.show.graph) return;
    const X = 10, W = 199, BASE = 242, H = 100;
    const progress = clamp01((t - s.first) / Math.max(1, s.last - s.first));
    if (this.drawn !== s.skills) {
      this.drawn = s.skills;
      const curves = this.curves.clear();
      const [speed, aim, reading] = s.skills;
      const area = (v: readonly number[], color: number, alpha: number, line?: number): void => {
        if (v.length < 2) return;
        const pts = v.flatMap((y, i) => [X + (i / (v.length - 1)) * W, BASE - y * H]);
        curves.poly([X, BASE, ...pts, X + W, BASE]).fill({ color, alpha });
        if (line === undefined) return;
        curves.moveTo(pts[0]!, pts[1]!);
        for (let i = 2; i < pts.length; i += 2) curves.lineTo(pts[i]!, pts[i + 1]!);
        curves.stroke({ width: 1, color: line, alpha: 0.9 });
      };
      area(speed, 0xffffff, 0.95);
      area(aim, 0xa8e08a, 0.45, 0x6fd24a);
      area(reading, 0xe0645a, 0.5, 0xe03030);
    }
    // Lo que falta por jugar queda oscurecido.
    g.rect(X + W * progress, BASE - H - 2, W * (1 - progress), H + 2).fill({ color: 0x000000, alpha: 0.65 });
    [0xa8e08a, 0xffffff, 0xff1010].forEach((color, i) => g.roundRect([12, 70, 138][i]!, 250, 15, 8, 3).fill(color));
    g.rect(X, 266, W, 21).fill({ color: 0xffffff, alpha: 0.07 });
    for (const m of s.marks) {
      if (m.time > t) continue;
      const row = m.grade === 'h100' ? 0 : m.grade === 'miss' ? 1 : m.grade === 'h50' ? 2 : -1;
      if (row < 0) continue;
      const x = X + W * clamp01((m.time - s.first) / Math.max(1, s.last - s.first));
      g.rect(x, 266 + row * 7, 1.5, 7).fill([0x3fe060, 0xff5050, 0xffffff][row]!);
    }
  }
}

/** Un carril por dedo: cada toque es un recuadro tan largo como su duración, que se aleja hacia la izquierda. */
class Presses extends Container {
  private readonly g = new Graphics();
  private readonly counts = [label(13, 0xffffff, '700', 0.5), label(13, 0xffffff, '700', 0.5)];
  private readonly keys = [label(11, 0xbbbbbb, '500', 0.5), label(11, 0xbbbbbb, '500', 0.5)];
  private readonly bpms = [label(16, 0xffffff, '700', 1), label(16, 0xffffff, '700', 1)];
  constructor() { super(); this.addChild(this.g, ...this.counts, ...this.keys, ...this.bpms); }
  update(t: number, s: OverlayState): void {
    const g = this.g.clear();
    const fingers = s.show.keys ? s.fingers : null;
    for (const id of [0, 1]) {
      const texts = [this.counts[id]!, this.keys[id]!, this.bpms[id]!];
      for (const x of texts) x.visible = !!fingers;
      if (!fingers) continue;
      const y = 262 + id * 33, h = 26, right = 1239, width = 184;
      const step = 4 * s.rate, slots = 230; // 4 ms reales por muestra
      const starts: number[] = [];
      let from = -1;
      for (let i = 0; i <= slots; i++) {
        const time = t - (slots - 1 - i) * step;
        const down = i < slots && fingers.fingerAt(id, time) !== null;
        if (down && from < 0) { from = i; starts.push(time); }
        else if (!down && from >= 0) {
          const x = right - width + (from / slots) * width;
          const w = Math.max(2.5, ((i - from) / slots) * width);
          g.roundRect(x, y, w, h, Math.min(3, w / 2)).fill({ color: PINK, alpha: 0.12 + 0.48 * (i / slots) });
          from = -1;
        }
      }
      const held = fingers.fingerAt(id, t) !== null;
      g.rect(1242, y, 5, h).fill({ color: held ? 0xf4c8ca : PINK, alpha: held ? 1 : 0.8 });
      // BPM del dedo: un toque equivale a medio tiempo (dos dedos alternando en 1/4).
      const gap = starts.length > 1 ? (starts[starts.length - 1]! - starts[starts.length - 2]!) / s.rate : 0;
      put(texts[2]!, gap > 0 ? `${Math.round(30000 / gap)}bpm` : '', 1228, y + h / 2);
      put(texts[0]!, String(fingers.pressCount(id, t)), 1263, y + 8);
      put(texts[1]!, `k${id + 1}`, 1263, y + 20);
    }
  }
}

function star(g: Graphics, x: number, y: number, r: number, color: number): void {
  g.star(x, y, 5, r, r * 0.48).fill(color);
}

class EndBar extends Container {
  private readonly g = new Graphics();
  private readonly texts = Array.from({ length: 9 }, (_, i) => label(i === 8 ? 24 : 13, i === 8 ? STAR : 0xffffff, '700', i === 8 ? 0.5 : i % 2 ? 1 : 0));
  constructor() { super(); this.addChild(this.g, ...this.texts); }
  update(i: MapStats): void {
    const g = this.g.clear();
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
  /** Van dentro del HUD: cada una se puede mover, agrandar u ocultar. */
  readonly parts = {
    ovHp: new HealthArms(), ovPlayer: new Player(), ovStars: new Stars(), ovBpm: new Bpm(), ovScore: new Score(),
    ovAcc: new Accuracy(), ovCombo: new Combo(), ovPp: new Pp(), ovCounts: new ResultCounts(), graph: new Graph(), presses: new Presses(),
  };

  /** Franja final: va por encima de todo y no se atenúa con el HUD. */
  readonly screen = new Container();
  private readonly end = new EndBar();

  constructor() {
    this.screen.addChild(this.end);
    this.hide();
  }

  hide(): void {
    for (const view of Object.values(this.parts)) view.visible = false;
    this.screen.visible = false;
  }

  update(t: number, s: OverlayState): void {
    PINK = s.accent ?? BASE_PINK;
    PANEL = panelColor(s.accent);
    PANEL_DARK = s.accent === null ? 0x4a2628 : shade(s.accent, 0.4);
    const p = this.parts;
    for (const view of Object.values(p)) view.visible = true;
    p.ovHp.update(s);
    p.ovPlayer.update(s);
    p.ovStars.update(t, s);
    p.ovBpm.update(s);
    p.ovScore.update(t, s);
    p.ovAcc.update(t, s);
    p.ovCombo.update(t, s);
    p.ovPp.update(t, s);
    p.ovCounts.update(t, s);
    p.graph.update(t, s);
    p.presses.update(t, s);
    const since = (t - s.last - 500 * s.rate) / (500 * s.rate);
    this.screen.visible = s.show.mapStats && since > 0 && (s.resultsAt === null || t < s.resultsAt);
    if (this.screen.visible) {
      this.end.update(s.map);
      this.end.y = -62 * (1 - out(since));
    }
  }
}
