/**
 * Marcador lateral y contador de dpp como la grabación de referencia (762×428 llevada a 1280×720).
 * Todo se calcula a partir del tiempo, así que la vista previa y el video coinciden.
 */
import { CPOL_GRADE_COLORS } from './gradeColors';
import '@fontsource/nunito/500.css';
import '@fontsource/nunito/700.css';
import { Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import type { BoardRow, OnlineBoard } from '../replay/onlineLeaderboard';
import { MOD_ASPECT, modIcon } from './modIcons';
import { ease, ROLL_MS, shortScore, transition } from './rollingDigits';

export interface Live {
  score: (t: number) => number;
  pp: ((t: number) => number) | null;
  maxPp: ((t: number) => number) | null;
  combo: (t: number) => number;
  accuracy: (t: number) => number;
  grade: (t: number) => string;
  mods: readonly string[];
}

const ROWS = 8;
const TOP = 102;
const PITCH = 43.7;
const LEFT = 1026;
const WIDTH = 200;
const SWAP_MS = 500;
/** Cambio de puesto de las tarjetas cpol, como en v0.51.0. */
const CPOL_SWAP_MS = 170;
/** Tarjeta de 244×40 centrada en la fila, con el lado interior inclinado como los paneles de la vida cpol. */
const PANEL_W = 244;
const PANEL_SHAPE = [{ x: -4, y: -20 }, { x: PANEL_W, y: -20 }, { x: PANEL_W, y: 20 }, { x: 10, y: 20 }];
/** Colores del panel (los mismos que la vida cpol «Barras», con su color elegido). */
export function panelColors(accent: number | null): { panel: number; pink: number } {
  if (accent === null) return { panel: 0x1c1c1c, pink: 0xc26a6e };
  const dim = (shift: number): number => Math.round((accent >> shift & 255) * 0.3);
  return { panel: (dim(16) << 16) | (dim(8) << 8) | dim(0), pink: accent };
}
/** El mismo panel con la inclinación a la derecha, para cuando el marcador va a la izquierda. */
const PANEL_SHAPE_LEFT = [{ x: -4, y: -20 }, { x: PANEL_W + 12, y: -20 }, { x: PANEL_W, y: 20 }, { x: -4, y: 20 }];
/** Desplazamiento en x que lleva la columna (pensada para la derecha) al borde izquierdo. */
export const LEFT_SHIFT = -1012;
const ENTER_MS = 450;
const STAGGER_MS = 70;
const PULSE_MS = 700;
/** Entrada escalonada de la fila `slot`: 0 = aún fuera, 1 = en su sitio. */
export const enterProgress = (since: number, slot: number): number => 1 - (1 - Math.max(0, Math.min(1, (since - slot * STAGGER_MS) / ENTER_MS))) ** 3;
const REEL_MS = 1800;
const REEL_STEPS = 108;
const BADGE_MS = 2600;
const MODS_PER_PAGE = 2;
const MODS_PAGE_MS = 2500;
const MODS_SWAP_MS = 450;

/** Curva de seno: su velocidad máxima es la mitad que la de una cúbica. */
const easeInOut = (p: number): number => (1 - Math.cos(Math.PI * p)) / 2;

/**
 * Puesto (con decimales) que muestra el carrete: promedia los puestos de los últimos `REEL_MS` con los pesos de la
 * curva, así un salto acelera y frena, y varios seguidos se encadenan sin tirones. `placeAt` 0 = primero.
 */
export function reelPlace(placeAt: (t: number) => number, t: number): number {
  let place = 0;
  for (let k = 0; k < REEL_STEPS; k++) {
    place += placeAt(t - ((k + 0.5) / REEL_STEPS) * REEL_MS) * (easeInOut((k + 1) / REEL_STEPS) - easeInOut(k / REEL_STEPS));
  }
  return place;
}

/** Puestos ganados en la racha reciente, hace cuánto fue el último adelantamiento y desde qué puesto. */
export function lastGain(placeAt: (t: number) => number, t: number): { age: number; gained: number; from: number } | null {
  const now = placeAt(t);
  const gained = placeAt(t - BADGE_MS) - now;
  if (gained <= 0) return null;
  let lo = t - BADGE_MS, hi = t;
  for (let i = 0; i < 11; i++) {
    const mid = (lo + hi) / 2;
    if (placeAt(mid) > now) lo = mid; else hi = mid;
  }
  return { age: t - hi, gained, from: placeAt(lo) };
}

/** Página de mods visible en `t` y avance (0–1) del cambio desde la anterior. */
export function modsPage(count: number, t: number): { page: number; prev: number; p: number } {
  const pages = Math.max(1, Math.ceil(count / MODS_PER_PAGE));
  if (pages === 1) return { page: 0, prev: 0, p: 1 };
  const turn = Math.floor(Math.max(0, t) / MODS_PAGE_MS);
  const p = turn === 0 ? 1 : Math.min(1, (t - turn * MODS_PAGE_MS) / MODS_SWAP_MS);
  return { page: turn % pages, prev: (turn + pages - 1) % pages, p };
}

const GRADE_COLORS: Record<string, number> = { X: 0xf0b45b, XH: 0xc7d0e0, S: 0xf0b45b, SH: 0xc7d0e0, A: 0x6ce5b1, B: 0x69aefc, C: 0xb48cff, D: 0xff7b93 };

const text = (size: number, weight: '500' | '700', fill = 0xffffff): Text =>
  new Text({ text: '', style: { fontFamily: 'DM Sans, sans-serif', fontSize: size, fontWeight: weight, fill }, resolution: 2 });

/** Acorta con "..." hasta que quepa en `max` píxeles. */
export function fitText(view: Text, value: string, max: number): void {
  view.text = value;
  for (let n = value.length - 1; n > 0 && view.width > max; n--) view.text = `${value.slice(0, n).trimEnd()}...`;
}

/** Texto por celdas: al cambiar una, la anterior sale hacia arriba y la nueva entra desde abajo. */
export class RollingText extends Container {
  private readonly cells: [Text, Text][] = [];
  private family = 'DM Sans, sans-serif';
  constructor(private readonly size: number, private readonly weight: '500' | '700', private readonly fill = 0xffffff) { super(); }

  setFamily(family: string): void {
    if (family === this.family) return;
    this.family = family;
    for (const cell of this.cells) for (const t of cell) t.style.fontFamily = family;
  }

  /** Devuelve el ancho. `align` 1 ancla por la derecha en x = 0. */
  set(value: string, prev: string, p: number, down: boolean, align: 0 | 1 = 0): number {
    const old = prev.padStart(value.length).slice(-value.length);
    const dir = down ? -1 : 1;
    const e = ease(p);
    let x = 0;
    for (let i = 0; i < value.length; i++) {
      let cell = this.cells[i];
      if (!cell) {
        cell = [text(this.size, this.weight, this.fill), text(this.size, this.weight, this.fill)];
        for (const t of cell) t.style.fontFamily = this.family;
        this.cells.push(cell);
        this.addChild(...cell);
      }
      const [now, before] = cell;
      const ch = value[i]!;
      const rolling = p < 1 && old[i] !== ch;
      now.visible = true;
      now.text = ch;
      now.position.set(x, rolling ? dir * (1 - e) * this.size * 0.6 : 0);
      now.alpha = rolling ? e : 1;
      before.visible = rolling;
      if (rolling) {
        before.text = old[i]!;
        before.position.set(x, -dir * e * this.size * 0.6);
        before.alpha = 1 - e;
      }
      x += now.width;
    }
    for (let i = value.length; i < this.cells.length; i++) for (const t of this.cells[i]!) t.visible = false;
    for (const [a, b] of this.cells) { a.pivot.x = align * x; b.pivot.x = align * x; }
    return x;
  }

  fixed(value: string, align: 0 | 1 = 0): number {
    return this.set(value, value, 1, false, align);
  }
}

class RowView extends Container {
  readonly bg = new Graphics();
  readonly rank = new Text({ text: '', style: { fontFamily: 'Space Grotesk, sans-serif', fontSize: 13, fontWeight: '700', fill: 0xffffff }, resolution: 2 });
  readonly avatar = new Sprite(Texture.EMPTY);
  readonly placeholder = new Placeholder(27);
  readonly gradeText = new Text({ text: '', style: { fontFamily: 'Space Grotesk, sans-serif', fontSize: 15, fontWeight: '700', fill: 0xffffff }, resolution: 2 });
  readonly playerName = new Text({ text: '', style: { fontFamily: 'Space Grotesk, sans-serif', fontSize: 12.5, fontWeight: '700', fill: 0xffffff }, resolution: 2 });
  readonly score = new RollingText(11, '500', 0xc8c8c8);
  readonly combo = new RollingText(11, '500', 0xc8c8c8);
  readonly pp = new RollingText(14, '700');
  readonly acc = new RollingText(11, '500', 0xc8c8c8);
  readonly mods = new Container();
  private modsKey = '';
  private pages: Container[] = [];
  private readonly flash = new Graphics();
  /** Aviso «▲ +N» tras un salto grande. */
  readonly badge = new Container();
  private readonly badgeBg = new Graphics().roundRect(-30, -12, 60, 24, 12).fill({ color: 0x3fbf7f });
  private readonly badgeText = text(14, '700', 0x08210f);
  private nameKey = '';
  private panels = false;

  /** Tipografía de las tarjetas cpol (Nunito) o la de las filas clásicas. */
  setPanels(on: boolean): void {
    if (on === this.panels) return;
    this.panels = on;
    this.nameKey = '';
    const family = on ? 'Nunito, sans-serif' : 'Space Grotesk, sans-serif';
    for (const t of [this.rank, this.gradeText, this.playerName]) t.style.fontFamily = family;
    for (const r of [this.score, this.combo, this.pp, this.acc]) r.setFamily(on ? 'Nunito, sans-serif' : 'DM Sans, sans-serif');
  }

  /** El nombre ocupa solo el hueco que deja la columna de pp. */
  setName(name: string, ppWidth: number): void {
    const max = 194 - 68 - ppWidth - 6;
    const key = `${name}|${Math.round(max)}`;
    if (key === this.nameKey) return;
    this.nameKey = key;
    fitText(this.playerName, name, max);
  }

  constructor() {
    super();
    this.rank.anchor.set(0.5);
    this.rank.position.set(19, 0);
    this.avatar.position.set(32, -13);
    this.placeholder.position.set(32, -13);
    this.gradeText.anchor.set(0.5);
    this.gradeText.position.set(55, 7);
    this.playerName.position.set(68, -19);
    this.score.position.set(68, 1);
    this.combo.position.set(111, 1);
    this.pp.position.set(194, -19);
    this.acc.position.set(194, 1);
    this.mods.position.set(207, -9);
    this.addChild(this.bg, this.rank, this.placeholder, this.avatar, this.gradeText, this.playerName, this.score, this.combo, this.pp, this.acc, this.mods, this.badge);
    this.badgeText.anchor.set(0.5);
    this.badge.addChild(this.badgeBg, this.badgeText);
    this.badge.visible = false;
  }

  setBadge(jump: { age: number; gained: number } | null, left: boolean): void {
    this.badge.visible = !!jump;
    if (!jump) return;
    this.badgeText.text = `▲ +${jump.gained}`;
    this.badge.position.set(left ? 290 : -40, 0);
    const pop = Math.min(1, jump.age / 300);
    this.badge.scale.set(1 + 2.7 * (pop - 1) ** 3 + 1.7 * (pop - 1) ** 2);
    this.badge.alpha = Math.min(1, (BADGE_MS - jump.age) / 350);
  }

  /** Con más de dos mods se alternan por parejas: la anterior sube y la nueva entra con rebote y un destello. */
  setMods(mods: readonly string[], t: number, accent: number): void {
    const list = mods.filter((m) => m !== 'RV6');
    const key = list.map((m) => `${m}:${modIcon(m) ? 1 : 0}`).join();
    if (key !== this.modsKey) {
      this.modsKey = key;
      for (const strip of this.pages) strip.destroy({ children: true });
      this.mods.removeChildren();
      this.pages = [];
      for (let i = 0; i < list.length; i += MODS_PER_PAGE) this.pages.push(modStrip(list.slice(i, i + MODS_PER_PAGE)));
      this.mods.addChild(this.flash, ...this.pages);
    }
    this.flash.clear();
    if (!this.pages.length) return;
    const { page, prev, p } = modsPage(list.length, t);
    for (const strip of this.pages) strip.visible = false;
    const now = this.pages[page]!;
    now.visible = true;
    // easeOutBack: se pasa un poco y vuelve.
    const back = 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2;
    now.y = (1 - back) * 14;
    now.alpha = Math.min(1, p * 2);
    if (p >= 1) return;
    const old = this.pages[prev]!;
    old.visible = true;
    old.y = -14 * p;
    old.alpha = Math.max(0, 1 - p * 2);
    this.flash.roundRect(-4, -4, 46, 24, 7).fill({ color: accent, alpha: 0.75 * Math.sin(Math.PI * p) });
  }
}

/** Fila de iconos de mods (o su acrónimo si no hay icono). */
function modStrip(list: readonly string[]): Container {
  const strip = new Container();
  const height = 16, width = height * MOD_ASPECT;
  list.forEach((m, i) => {
    const x = i * (width - 3);
    const texture = modIcon(m);
    if (texture) {
      const icon = new Sprite(texture);
      icon.setSize(width, height);
      icon.position.set(x, 0);
      strip.addChild(icon);
      return;
    }
    const box = new Graphics().roundRect(x, 0, width - 4, height, 4).fill({ color: 0xe58a86 });
    const label = text(8, '700', 0x3a1210);
    label.text = m;
    label.anchor.set(0.5);
    label.position.set(x + (width - 4) / 2, height / 2);
    strip.addChild(box, label);
  });
  return strip;
}

/** Recorta la foto en cuadrado con esquinas redondeadas. */
function roundTexture(image: ImageBitmap): Texture {
  const size = 128;
  const canvas = new OffscreenCanvas(size, size);
  const g = canvas.getContext('2d')!;
  g.beginPath();
  g.roundRect(0, 0, size, size, size * 0.22);
  g.clip();
  const side = Math.min(image.width, image.height);
  g.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, size, size);
  return Texture.from(canvas.transferToImageBitmap());
}

/** Para quien no tiene foto: cuadro redondeado con su inicial. */
export class Placeholder extends Container {
  private readonly disc = new Graphics();
  private readonly initial: Text;
  constructor(size: number) {
    super();
    this.initial = text(size * 0.55, '700');
    this.initial.anchor.set(0.5);
    this.initial.position.set(size / 2, size / 2);
    this.disc.roundRect(0, 0, size, size, size * 0.22).fill({ color: 0x4a4a55 });
    this.addChild(this.disc, this.initial);
  }
  set(name: string): void { this.initial.text = name.slice(0, 1).toUpperCase(); }
}

async function fetchImage(url: string): Promise<ImageBitmap | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
      if (res.ok) return await createImageBitmap(await res.blob());
      if (res.status !== 429 && res.status < 500) return null;
    } catch { /* se reintenta */ }
    await new Promise((done) => setTimeout(done, 500 * (attempt + 1)));
  }
  return null;
}

export class VideoHud {
  /** Overlay cpol activo: letras de ranking con los colores de DroidCard. */
  cpol = false;
  /** Estilo `panels`: cada fila es una tarjeta. */
  panels = false;
  /** Color elegido para el overlay cpol (null = original). */
  accent: number | null = null;
  /** Marcador a la izquierda. */
  left = false;
  /** Instante en que las filas empiezan a entrar; -Infinity = ya colocadas. */
  enterAt = -Infinity;
  readonly boardView = new Container();
  readonly dppView = new Container();
  private readonly list = new Container();
  private readonly rows: RowView[] = [];
  private readonly box = new Graphics();
  private readonly dpp = new RollingText(21, '500');
  private readonly slash = new RollingText(21, '500');
  private readonly maxDpp = new RollingText(21, '500');
  private readonly avatars = new Map<string, Texture>();
  private readonly flags = new Map<string, Texture>();

  constructor() {
    this.boardView.addChild(this.list);
    this.dppView.addChild(this.box, this.dpp, this.slash, this.maxDpp);
  }

  avatar(url: string | undefined): Texture | null { return (url && this.avatars.get(url)) || null; }
  flag(country: string | undefined): Texture | null { return (country && this.flags.get(country)) || null; }

  /** Descarga todas las fotos (y la bandera) antes de dibujar, con reintento en la dirección alternativa. */
  async loadAvatars(board: OnlineBoard | null): Promise<void> {
    if (!board) return;
    const queue = [{ url: board.playerAvatar, uid: board.playerUid }, ...[...board.rivals, ...(board.scoreRivals ?? [])].map((r) => ({ url: r.avatar, uid: r.uid }))];
    const worker = async (): Promise<void> => {
      for (let item = queue.shift(); item; item = queue.shift()) {
        const { url, uid } = item;
        if (!url || this.avatars.has(url)) continue;
        const image = (await fetchImage(url)) ?? (uid ? await fetchImage(`https://osudroid.moe/user/avatar/${uid}.png`) : null);
        if (image) this.avatars.set(url, roundTexture(image));
      }
    };
    await Promise.all(Array.from({ length: 3 }, worker));
    const country = board.profile?.country;
    if (country && !this.flags.has(country)) {
      const image = await fetchImage(`https://flagcdn.com/w80/${country.toLowerCase()}.png`);
      if (image) this.flags.set(country, Texture.from(image));
    }
  }

  /** `rivals` null = sin marcador; `live.pp`/`live.maxPp` null = sin dpp. */
  update(t: number, live: Live | null, rivals: readonly BoardRow[] | null, me: { name: string; avatar?: string | undefined }, showDpp: boolean, metric: 'score' | 'dpp' = 'score'): void {
    this.list.visible = !!live && !!rivals;
    if (live && rivals) this.drawBoard(t, live, rivals, me, metric);
    const dppOn = !!live?.pp && showDpp;
    for (const item of [this.box, this.dpp, this.slash, this.maxDpp]) item.visible = dppOn;
    if (dppOn) this.drawDpp(t, live!);
  }

  private drawBoard(t: number, live: Live, rivals: readonly BoardRow[], me: { name: string; avatar?: string | undefined }, metric: 'score' | 'dpp'): void {
    // Con pp en todas las filas se ordena por pp (estilo cpol); si no, por puntuación.
    const byPp = metric === 'dpp' && !!live.pp && rivals.length > 0 && rivals.every((r) => r.pp !== undefined);
    const key = (r: BoardRow): number => (byPp ? r.pp! : r.score);
    const sorted = [...rivals].sort((a, b) => key(b) - key(a));
    const rankAt = (time: number): number => {
      const mine = byPp ? Math.round(live.pp!(time)) : Math.round(live.score(time));
      let i = 0;
      while (i < sorted.length && Math.round(key(sorted[i]!)) >= mine) i++;
      return i;
    };
    // `panels` = tarjetas de danser (recorren la lista); sin paneles = tarjetas cpol (cambio directo).
    const rank = transition(rankAt, t, this.panels ? SWAP_MS : CPOL_SWAP_MS);
    const total = sorted.length + 1;
    const startFor = (mine: number): number => Math.max(0, Math.min(mine - (ROWS - 1), total - ROWS));
    const e = this.panels ? easeInOut(rank.p) : 1 - (1 - rank.p) ** 2;
    const start = startFor(rank.value);
    const prevStart = startFor(rank.prev);
    /** Posición (0 = arriba) del rival `i` o de la fila propia cuando yo ocupo `mine`. */
    const slot = (i: number | null, mine: number): number => (i === null ? mine : i < mine ? i : i + 1);
    // Fuera de los primeros puestos, cada adelantamiento recorre la lista; arriba, la tarjeta sube con un pulso.
    const from = rankAt(t - REEL_MS);
    const reel = this.panels && from !== rankAt(t) && Math.max(from, rankAt(t)) >= ROWS ? reelPlace(rankAt, t) : null;
    const passed = this.panels ? lastGain(rankAt, t) : null;
    const gain = passed && passed.from >= ROWS ? passed : null;
    let used = 0;
    const entries: (number | null)[] = [...sorted.keys(), null];
    for (const i of entries) {
      const now = slot(i, rank.value) - start;
      const before = slot(i, rank.prev) - prevStart;
      let at = before + (now - before) * e;
      let shown = now >= 0 && now < ROWS;
      let edge = 1;
      let number = slot(i, rank.value) + 1;
      if (reel !== null) {
        const first = Math.max(0, Math.min(reel - (ROWS - 1), total - ROWS));
        const place = i === null ? reel : i + Math.max(0, Math.min(1, i + 1 - reel));
        at = place - first;
        shown = at > -1 && at < ROWS;
        // En los bordes las filas aparecen y desaparecen poco a poco.
        edge = Math.max(0, Math.min(1, at + 1, ROWS - at));
        number = Math.round(place) + 1;
      }
      if (!shown) continue;
      let row = this.rows[used];
      if (!row) { row = new RowView(); this.rows.push(row); this.list.addChild(row); }
      used++;
      row.visible = true;
      const enter = enterProgress(t - this.enterAt, reel === null ? now : at);
      row.position.set(LEFT + (1 - enter) * (this.left ? -300 : 300), TOP + at * PITCH + PITCH / 2);
      row.alpha = enter * edge;
      row.zIndex = i === null ? 1 : 0;
      this.fill(row, t, live, i === null ? null : sorted[i]!, me, number, metric);
      row.setBadge(i === null ? gain : null, this.left);
      // Al adelantar, la tarjeta propia da un pulso (crece y destella).
      row.scale.set(1);
      if (this.panels && i === null && reel === null && !gain) {
        const climb = transition(rankAt, t, PULSE_MS);
        if (climb.value < climb.prev && climb.p < 1) {
          const k = Math.sin(Math.PI * climb.p);
          row.scale.set(1 + 0.07 * k);
          // A la derecha crece hacia dentro, para no salirse de la pantalla.
          if (!this.left) row.x -= 244 * 0.07 * k;
          const { pink } = panelColors(this.accent);
          row.bg.roundShape(this.left ? PANEL_SHAPE_LEFT : PANEL_SHAPE, 10).fill({ color: pink, alpha: 0.55 * (1 - climb.p) });
        }
      }
    }
    for (let k = used; k < this.rows.length; k++) this.rows[k]!.visible = false;
    this.list.sortableChildren = true;
  }

  private fill(row: RowView, t: number, live: Live, rival: BoardRow | null, me: { name: string; avatar?: string | undefined }, rank: number, metric: 'score' | 'dpp'): void {
    row.bg.clear();
    row.setPanels(this.panels);
    if (this.panels) {
      const { panel, pink } = panelColors(this.accent);
      const shape = this.left ? PANEL_SHAPE_LEFT : PANEL_SHAPE;
      row.bg.roundShape(shape, 10).fill({ color: panel, alpha: rival ? 0.85 : 0.96 });
      // La fila propia lleva el borde y la marca del color del overlay.
      if (!rival) {
        row.bg.roundShape(shape, 10).stroke({ width: 2, color: pink });
        row.bg.roundRect(7, -11, 4, 22, 2).fill({ color: pink });
      }
    } else if (!rival) {
      row.bg.roundRect(0, -21, WIDTH, 42, 8).fill({ color: 0x262626, alpha: 0.85 });
      row.bg.roundRect(7, -11, 4, 22, 2).fill({ color: 0xffffff });
    }
    row.rank.text = String(rank);
    const url = rival ? rival.avatar : me.avatar;
    const texture = this.avatar(url);
    row.placeholder.visible = !texture;
    row.placeholder.set(rival?.name ?? me.name);
    row.avatar.visible = !!texture;
    if (texture) {
      row.avatar.texture = texture;
      row.avatar.setSize(27, 27);
    }
    const grade = rival ? rival.grade ?? '' : live.grade(t);
    row.gradeText.text = grade.replace(/H$/, '');
    row.gradeText.style.fill = (this.cpol ? CPOL_GRADE_COLORS : GRADE_COLORS)[grade] ?? 0xffffff;
    row.setMods(rival ? rival.mods ?? [] : live.mods, t, panelColors(this.accent).pink);
    if (rival) {
      row.score.fixed(metric === 'score' && rival.pp !== undefined ? `${Math.round(rival.pp)}pp` : shortScore(rival.score));
      row.combo.fixed(rival.combo === undefined ? '' : `${rival.combo}x`);
      row.setName(rival.name, row.pp.fixed(metric === 'score' ? shortScore(rival.score) : rival.pp === undefined ? '' : `${Math.round(rival.pp)}pp`, 1));
      row.acc.fixed(rival.accuracy === undefined ? '' : `${rival.accuracy.toFixed(2)}%`, 1);
      return;
    }
    const roll = (view: RollingText, value: (time: number) => number, format: (v: number) => string, align: 0 | 1 = 0): number => {
      const tr = transition((time) => format(value(time)), t);
      return view.set(tr.value, tr.prev, tr.p, value(t) < value(t - ROLL_MS), align);
    };
    const asPp = (v: number): string => `${Math.round(v)}pp`;
    roll(row.combo, live.combo, (v) => `${v}x`);
    let bigWidth = 0;
    // El valor grande es el que ordena la tabla: puntuación o pp.
    if (metric === 'score') {
      bigWidth = roll(row.pp, live.score, shortScore, 1);
      if (live.pp) roll(row.score, live.pp, asPp);
      else row.score.fixed('');
    } else {
      roll(row.score, live.score, shortScore);
      if (live.pp) bigWidth = roll(row.pp, live.pp, asPp, 1);
      else row.pp.fixed('', 1);
    }
    row.setName(me.name, bigWidth);
    roll(row.acc, live.accuracy, (v) => `${(v * 100).toFixed(2)}%`, 1);
  }

  private drawDpp(t: number, live: Live): void {
    const draw = (view: RollingText, value: (time: number) => number): number => {
      const tr = transition((time) => `${Math.round(value(time))}dpp`, t);
      return view.set(tr.value, tr.prev, tr.p, value(t) < value(t - ROLL_MS));
    };
    const a = draw(this.dpp, live.pp!);
    const s = live.maxPp ? this.slash.fixed(' / ') : this.slash.fixed('');
    const b = live.maxPp ? draw(this.maxDpp, live.maxPp) : this.maxDpp.fixed('');
    const width = a + s + b;
    const x = 358 - width / 2;
    const y = 668;
    this.box.clear().roundRect(x - 16, y - 8, width + 32, 45, 12).fill({ color: 0x1c1c1c, alpha: 0.75 });
    this.dpp.position.set(x, y);
    this.slash.position.set(x + a, y);
    this.maxDpp.position.set(x + a + s, y);
  }
}
