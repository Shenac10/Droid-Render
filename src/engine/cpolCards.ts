/**
 * Intro (tarjeta del jugador y del mapa) y outro de resultados del estilo cpol, sobre una escena de 1280×720.
 * Todo sale del tiempo transcurrido, así que la vista previa y el video coinciden.
 */
import '@fontsource/nunito/500.css';
import '@fontsource/nunito/700.css';
import { Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import { tr } from '../i18n';
import type { TopPlay } from '../replay/onlineLeaderboard';
import type { ResultsData } from '../replay/results';
import { INTRO_MS } from './cpolConstants';
import { cpolGradeColor } from './gradeColors';

const W = 1280, H = 720, PINK = 0xc26a6e, GOLD = 0xf5c451;

export interface CardData {
  player: string; avatar: Texture | null; flag: Texture | null;
  countryRank: number | null; globalRank: number | null;
  pp: number | null; playCount: number | null; accuracy: number | null; topPlays: readonly TopPlay[];
  title: string; version: string; artist: string; creator: string;
  cs: number; ar: number; od: number; hp: number; stars: number | null; bpm: number;
  background: Texture | null; accent: number | null;
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const out = (p: number): number => 1 - (1 - clamp01(p)) ** 3;
/** 0 antes de `from`, 1 tras `from + ms`, con salida suave. */
const step = (t: number, from: number, ms: number): number => out((t - from) / ms);
const shade = (c: number, k: number): number => (Math.round((c >> 16 & 255) * k) << 16) | (Math.round((c >> 8 & 255) * k) << 8) | Math.round((c & 255) * k);
export const thousands = (n: number): string => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ' ');

export interface IntroState { backdrop: number; player: number; wipe: number; map: number; exit: number }
/** Fases de la intro según los ms transcurridos. */
export function introState(t: number): IntroState {
  return {
    backdrop: t < 0 || t >= INTRO_MS ? 0 : 1 - clamp01((t - (INTRO_MS - 500)) / 500),
    player: t < 1500 ? step(t, 0, 350) : 0,
    wipe: t >= 1150 && t < 1950 ? Math.sin(Math.PI * (t - 1150) / 800) : 0,
    map: t >= 1550 && t < INTRO_MS ? 1 : 0,
    exit: clamp01((t - (INTRO_MS - 600)) / 600),
  };
}

function label(parent: Container, value: string, x: number, y: number, size: number, opts: { fill?: number; ax?: number; max?: number; weight?: '500' | '700' } = {}): Text {
  const text = new Text({ text: value, style: { fontFamily: 'Nunito, sans-serif', fontSize: size, fontWeight: opts.weight ?? '700', fill: opts.fill ?? 0xffffff }, resolution: 2 });
  text.anchor.set(opts.ax ?? 0, 0.5);
  text.position.set(x, y);
  if (opts.max && text.width > opts.max) text.scale.set(opts.max / text.width);
  parent.addChild(text);
  return text;
}
const box = (parent: Container, x: number, y: number, w: number, h: number, color: number, alpha = 1, r = 12): Graphics => {
  const g = new Graphics().roundRect(x, y, w, h, r).fill({ color, alpha });
  parent.addChild(g);
  return g;
};
/** Imagen que cubre un cuadrado (o un círculo si `r` es la mitad del lado). */
function picture(parent: Container, texture: Texture | null, x: number, y: number, size: number, r = 10, fallback = ''): void {
  if (!texture) {
    box(parent, x, y, size, size, 0x4a4a55, 1, r);
    label(parent, fallback.slice(0, 1).toUpperCase(), x + size / 2, y + size / 2, size * 0.5, { ax: 0.5 });
    return;
  }
  const sprite = new Sprite(texture);
  sprite.anchor.set(0.5);
  sprite.scale.set(size / Math.min(texture.width, texture.height));
  sprite.position.set(x + size / 2, y + size / 2);
  const mask = new Graphics().roundRect(x, y, size, size, r).fill(0xffffff);
  sprite.mask = mask;
  parent.addChild(sprite, mask);
}

abstract class Cards {
  readonly view = new Container();
  protected data: CardData | null = null;
  private built = false;
  set(data: CardData | null): void { this.data = data; this.built = false; }
  protected ready(): CardData | null {
    if (this.data && !this.built) {
      this.view.removeChildren().forEach((c) => c.destroy({ children: true }));
      this.build(this.data);
      this.built = true;
    }
    return this.data;
  }
  protected abstract build(d: CardData): void;
}

export class CpolIntro extends Cards {
  private backdrop = new Graphics();
  private player = new Container();
  private map = new Container();
  private bars = new Graphics();
  private accent = PINK;

  protected build(d: CardData): void {
    this.accent = d.accent ?? PINK;
    const dark = shade(this.accent, 0.38), mid = shade(this.accent, 0.65);
    this.backdrop = new Graphics().rect(0, 0, W, H).fill({ color: 0x050505, alpha: 0.88 });
    this.player = new Container();
    this.map = new Container();
    this.bars = new Graphics();

    const p = this.player;
    box(p, 350, 180, 580, 96, mid);
    picture(p, d.avatar, 366, 192, 72, 14, d.player);
    label(p, d.player, 454, 210, 32, { max: 280 });
    if (d.flag) { const flag = new Sprite(d.flag); flag.position.set(454, 236); flag.setSize(30, 21); p.addChild(flag); }
    if (d.countryRank !== null) label(p, `#${d.countryRank}`, d.flag ? 492 : 454, 247, 20);
    if (d.globalRank !== null) label(p, `#${d.globalRank}`, 912, 212, 36, { ax: 1 });
    if (d.pp !== null) label(p, `${thousands(d.pp)}pp`, 912, 251, 22, { ax: 1 });
    const stats: [string, string][] = [];
    if (d.globalRank !== null) stats.push([tr('Ranking global'), `#${d.globalRank}`]);
    if (d.countryRank !== null) stats.push([tr('Ranking nacional'), `#${d.countryRank}`]);
    if (d.playCount !== null) stats.push([tr('Partidas'), thousands(d.playCount)]);
    if (d.accuracy !== null) stats.push([tr('Precisión'), `${d.accuracy.toFixed(2)}%`]);
    if (stats.length) {
      box(p, 350, 292, 580, 40 + stats.length * 38, dark);
      stats.forEach(([name, value], i) => {
        label(p, name, 376, 331 + i * 38, 22, { weight: '500', fill: 0xe8d4d6 });
        label(p, value, 904, 331 + i * 38, 22, { ax: 1 });
      });
    }

    const m = this.map;
    box(m, 350, 224, 580, 96, mid);
    picture(m, d.background, 366, 236, 72, 12, d.title);
    label(m, `${d.title} [${d.version}]`, 454, 258, 26, { max: 455 });
    label(m, `by ${d.artist}`, 454, 290, 20, { weight: '500', max: 455 });
    box(m, 350, 334, 580, 132, dark);
    const bar = (name: string, value: number, x: number, y: number, color: number): void => {
      label(m, name, x, y, 16);
      box(m, x + 32, y - 8, 230, 16, 0x000000, 0.35, 8);
      box(m, x + 32, y - 8, Math.max(16, 230 * clamp01(value / 11)), 16, color, 1, 8);
      label(m, value.toFixed(2), x + 256, y, 13, { ax: 1 });
    };
    bar('AR', d.ar, 366, 362, 0x7ed957); bar('OD', d.od, 366, 394, 0xb06cf0);
    bar('CS', d.cs, 652, 362, 0xe85d5d); bar('HP', d.hp, 652, 394, 0x5b7cf0);
    label(m, `${tr('Mapa de')} ${d.creator}`, 914, 441, 18, { ax: 1, max: 540 });
    label(m, `${d.stars === null ? '' : `★ ${d.stars.toFixed(2)}  •  `}${d.bpm}bpm`, 640, 496, 24, { ax: 0.5, fill: GOLD });
    this.view.addChild(this.backdrop, this.player, this.map, this.bars);
  }

  update(elapsed: number | null): void {
    const state = elapsed === null ? null : introState(elapsed);
    this.view.visible = !!state && state.backdrop > 0 && !!this.ready();
    if (!this.view.visible || !state) return;
    this.backdrop.alpha = state.backdrop;
    this.player.visible = state.player > 0;
    this.player.alpha = state.player;
    this.player.y = (1 - state.player) * -30;
    this.map.visible = state.map > 0;
    this.map.alpha = 1 - state.exit;
    this.map.y = state.exit ** 2 * 120;
    // Transición: las dos placas se cierran en barras lisas entre una tarjeta y otra.
    const g = this.bars.clear(), k = state.wipe;
    if (k > 0.02) {
      const alpha = Math.min(1, k * 2.2);
      g.roundRect(350, 224 - 44 * (1 - k), 580, 96, 12).fill({ color: shade(this.accent, 0.65), alpha });
      g.roundRect(350, 334 - 42 * (1 - k), 580, 132 + 60 * (1 - k), 12).fill({ color: shade(this.accent, 0.38), alpha });
    }
  }
}

export class CpolOutro extends Cards {
  private results: ResultsData | null = null;
  private backdrop = new Container();
  private top = new Container();
  private circle = new Container();
  private tag = new Container();
  private left = new Container();
  private right = new Container();
  private grade = new Container();

  setResults(results: ResultsData | null): void { this.results = results; this.set(this.data); }

  protected build(d: CardData): void {
    const r = this.results!;
    const accent = d.accent ?? PINK;
    [this.backdrop, this.top, this.circle, this.tag, this.left, this.right, this.grade] = Array.from({ length: 7 }, () => new Container()) as [Container, Container, Container, Container, Container, Container, Container];
    box(this.backdrop, 0, 0, W, H, 0x08070a, 1, 0);
    if (d.background) {
      const bg = new Sprite(d.background);
      bg.anchor.set(0.5);
      bg.scale.set(Math.max(W / d.background.width, H / d.background.height));
      bg.position.set(W / 2, H / 2);
      bg.alpha = 0.2;
      this.backdrop.addChild(bg);
    }

    box(this.top, 180, 12, 920, 74, 0x141414, 0.9);
    const stat = (name: string, value: number, x: number, color: number): void => {
      box(this.top, x, 28, 150, 9, 0x000000, 0.5, 4);
      box(this.top, x, 28, Math.max(9, 150 * clamp01(value / 11)), 9, color, 1, 4);
      label(this.top, `${name}:`, x, 60, 17, { weight: '500' });
      label(this.top, value.toFixed(2), x + 150, 60, 17, { ax: 1 });
    };
    stat('CS', d.cs, 204, 0xe85d5d); stat('AR', d.ar, 386, 0x7ed957); stat('OD', d.od, 744, 0xb06cf0); stat('HP', d.hp, 926, 0x5b7cf0);
    this.top.addChild(new Graphics().star(640, 36, 5, 22, 10.5).fill(GOLD));
    if (d.stars !== null) label(this.top, d.stars.toFixed(2), 640, 70, 24, { ax: 0.5, fill: GOLD });

    // El fondo del mapa dentro del círculo central.
    picture(this.circle, d.background, -150, -150, 300, 150, d.title);
    this.circle.addChild(new Graphics().circle(0, 0, 150).stroke({ width: 3, color: 0xffffff, alpha: 0.55 }));
    this.circle.x = 640;

    box(this.tag, 300, 178, 250, 58, shade(accent, 0.65));
    picture(this.tag, d.avatar, 308, 185, 44, 8, d.player);
    label(this.tag, `${d.player}${d.globalRank === null ? '' : `  #${d.globalRank}`}`, 362, 196, 19, { max: 180 });
    if (d.flag) { const flag = new Sprite(d.flag); flag.position.set(362, 212); flag.setSize(22, 15); this.tag.addChild(flag); }
    if (d.countryRank !== null) label(this.tag, `#${d.countryRank}`, d.flag ? 390 : 362, 220, 15);

    d.topPlays.slice(0, 6).forEach((play, i) => {
      const row = new Container();
      const y = 270 + i * 54;
      box(row, 190, y - 22, 300, 46, 0x1a1a1a, 0.85, 8);
      if (play.grade) label(row, play.grade.replace('H', ''), 212, y, 26, { ax: 0.5, fill: cpolGradeColor(play.grade) });
      label(row, play.title, 236, y - 9, 15, { max: 190 });
      label(row, play.mods, 236, y + 11, 13, { weight: '500', fill: 0xbbbbbb, max: 120 });
      if (play.pp !== null) label(row, `${Math.round(play.pp)}pp`, 480, y + 10, 15, { ax: 1 });
      this.left.addChild(row);
    });

    label(this.right, tr('Puntuación'), 828, 250, 15, { fill: accent });
    label(this.right, thousands(r.score), 828, 278, 30);
    label(this.right, `${r.maxCombo}x`, 828, 322, 24);
    if (r.pp !== null) { box(this.right, 822, 346, 120, 36, shade(accent, 0.75), 1, 8); label(this.right, `${Math.round(r.pp)}PP`, 882, 364, 22, { ax: 0.5 }); }
    label(this.right, `${(r.accuracy * 100).toFixed(2)}%`, 828, 406, 24);
    ([[r.h100, 0x3f9d63], [r.h50, 0xb5a043], [r.misses, 0xb0485a]] as const).forEach(([n, color], i) => {
      box(this.right, 822 + i * 56, 428, 52, 36, color, 1, 6);
      label(this.right, String(n), 848 + i * 56, 446, 20, { ax: 0.5 });
    });
    if (r.playedAt) label(this.right, r.playedAt, 640, 660, 15, { ax: 0.5, weight: '500', fill: 0xaaaaaa });

    const letter = r.mark.replace('H', '').replace('X', 'SS');
    const color = cpolGradeColor(r.mark);
    this.grade.addChild(new Graphics().circle(0, 0, 112).fill({ color, alpha: 0.12 }));
    label(this.grade, letter, 0, 0, letter.length > 1 ? 150 : 200, { ax: 0.5, fill: color });
    this.grade.position.set(640, 390);
    this.view.addChild(this.backdrop, this.top, this.circle, this.tag, this.left, this.right, this.grade);
  }

  update(elapsed: number | null): void {
    this.view.visible = elapsed !== null && elapsed > 0 && !!this.results && !!this.ready();
    if (!this.view.visible || elapsed === null) return;
    this.backdrop.alpha = step(elapsed, 0, 500);
    this.top.y = (step(elapsed, 0, 450) - 1) * 100;
    const rise = step(elapsed, 500, 700);
    this.circle.visible = rise > 0;
    this.circle.y = 390 + (1 - rise) * 500;
    const enter = (view: Container, from: number, dx: number): void => {
      const p = step(elapsed, from, 450);
      view.alpha = p;
      view.x = (1 - p) * dx;
    };
    enter(this.tag, 900, -60);
    enter(this.right, 1100, 80);
    this.left.children.forEach((row, i) => enter(row as Container, 1100 + i * 90, -80));
    const g = step(elapsed, 1500, 900);
    this.grade.alpha = g;
    this.grade.scale.set(1.5 - 0.5 * g);
  }
}
