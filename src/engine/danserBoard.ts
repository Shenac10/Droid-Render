/**
 * Marcador del mapa como el de danser-go (GPL-3.0): app/states/components/overlays/play/scoreboard.go y
 * scoreboardentry.go. Seis filas (el 1.º siempre visible), tarjetas `menu-button-background`, cifras `scoreentry`,
 * movimiento de 600 ms y destello `scoreboard-explosion` al adelantar. Todo es función del tiempo.
 */
import { Container, Graphics, Rectangle, Sprite, Text, Texture } from 'pixi.js';
import type { BoardRow } from '../replay/onlineLeaderboard';
import type { DroidSkin } from './skin';
import type { Live } from './videoHud';

const VISIBLE = 6;
const SPACING = 57.6;
const START_Y = 348;
const PADDING = 142;
const AVATAR = 52;
const MOVE_MS = 600;
/** Muestras para suavizar el movimiento (una por fotograma a 60 fps). */
const STEPS = 36;
const EXPLOSION_MS = 700;
/** danser dibuja sobre 768 de alto; el vídeo tiene 720. */
export const DANSER_SCALE = 720 / 768;
const BG_SCALE = 0.625;

const easeOutQuad = (p: number): number => p * (2 - p);
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/** Fila de cada entrada (null = oculta) cuando el jugador va en la posición `me` (0 = primero). */
export function boardSlots(total: number, me: number): (number | null)[] {
  const startI = Math.max(0, me - (VISIBLE - 1));
  let shift = 0;
  return Array.from({ length: total }, (_, i) => ((i === 0 || i > startI) && shift < VISIBLE ? shift++ : null));
}

/** Puestos que ocupa el jugador: cuántos rivales le igualan o superan. `keys` va de mayor a menor. */
export function playerPlace(keys: readonly number[], mine: number): number {
  let lo = 0, hi = keys.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (Math.round(keys[mid]!) >= Math.round(mine)) lo = mid + 1; else hi = mid;
  }
  return lo;
}

/**
 * Posición y opacidad de cada entrada (rivales ordenados y, al final, el jugador). Promedia el destino de los
 * últimos 600 ms con los pesos de OutQuad (600 ms lineales en la opacidad), así un salto aislado sigue la curva
 * de danser y varios seguidos se encadenan sin tirones.
 */
export function boardMotion(placeAt: (t: number) => number, total: number, t: number): { row: number; alpha: number }[] {
  const out = Array.from({ length: total }, () => ({ row: 0, alpha: 0, shown: 0 }));
  const me = total - 1;
  for (let k = 0; k < STEPS; k++) {
    const place = placeAt(t - ((k + 0.5) / STEPS) * MOVE_MS);
    const slots = boardSlots(total, place);
    const move = easeOutQuad((k + 1) / STEPS) - easeOutQuad(k / STEPS);
    for (let i = 0; i < total; i++) {
      // `i` es la entrada; su puesto depende de dónde esté el jugador.
      const rank = i === me ? place : i < place ? i : i + 1;
      const slot = slots[rank]!;
      const item = out[i]!;
      // Como en danser, una fila oculta se va al hueco de la siguiente visible mientras se desvanece.
      item.row += move * (slot ?? slots.slice(0, rank).filter((s) => s !== null).length);
      if (slot !== null) item.alpha += (i === me ? 0.8 : 0.8 - 0.3 * rank / total) / STEPS;
    }
  }
  return out;
}

/** Último adelantamiento dentro de la duración del destello: hace cuánto fue y desde qué puesto. */
export function lastOvertake(placeAt: (t: number) => number, t: number): { age: number; from: number } | null {
  const step = EXPLOSION_MS / 42;
  let now = placeAt(t);
  for (let age = 0; age < EXPLOSION_MS; age += step) {
    const before = placeAt(t - age - step);
    if (before > now) return { age, from: before };
    now = before;
  }
  return null;
}

/** Separador de miles de `utils.Humanize`. */
export const humanize = (v: number): string => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** Cifras con las imágenes `scoreentry-*` de la skin; sin ellas, texto. */
class Digits extends Container {
  private readonly text: Text;
  private readonly sprites = new Container();
  private key = '';
  private skin: DroidSkin | null = null;

  constructor(private readonly size: number, private readonly align: 0 | 1) {
    super();
    this.text = new Text({ text: '', style: { fontFamily: 'Nunito, sans-serif', fontSize: size, fontWeight: '700', fill: 0xffffff }, resolution: 2 });
    this.text.anchor.set(align, 0);
    this.addChild(this.sprites, this.text);
  }

  set(value: string, skin: DroidSkin | null, color: number): void {
    this.sprites.tint = color;
    this.text.tint = color;
    if (value === this.key && skin === this.skin) return;
    this.key = value;
    this.skin = skin;
    for (const child of this.sprites.removeChildren()) child.destroy();
    const textures = [...value].map((c) => skin?.digitTexture('scoreentry', c));
    const complete = value !== '' && textures.every((tex) => tex !== undefined);
    this.text.visible = !complete;
    if (!complete) { this.text.text = value; return; }
    let x = 0;
    const k = this.size / 16;
    for (const texture of textures as Texture[]) {
      const sprite = new Sprite(texture);
      sprite.scale.set(k);
      sprite.position.x = x;
      x += (texture.width - 2.5) * k;
      this.sprites.addChild(sprite);
    }
    this.sprites.position.x = -this.align * x;
  }
}

class Entry extends Container {
  private readonly panel = new Sprite();
  private readonly plain = new Graphics();
  private readonly body = new Container();
  private readonly avatar = new Sprite(Texture.EMPTY);
  private readonly placeholder = new Graphics();
  private readonly shadow = new Text({ text: '', style: { fontFamily: 'Nunito, sans-serif', fontSize: 17, fontWeight: '700', fill: 0x1a1a1a }, resolution: 2 });
  private readonly playerName = new Text({ text: '', style: { fontFamily: 'Nunito, sans-serif', fontSize: 17, fontWeight: '700', fill: 0xffffff }, resolution: 2 });
  private readonly place = new Digits(35, 1);
  private readonly score = new Digits(16, 0);
  private readonly combo = new Digits(16, 1);
  private nameKey = '';
  private source: Texture | null = null;
  private cropped: Texture | null = null;

  constructor() {
    super();
    this.panel.anchor.set(0, 0.5);
    this.placeholder.roundRect(0, -AVATAR / 2, AVATAR, AVATAR, 4).fill({ color: 0x4a4a55 });
    this.avatar.anchor.set(0, 0.5);
    this.shadow.position.set(3.5, -21);
    this.playerName.position.set(3, -21.5);
    this.place.position.set(PADDING - 10, -23);
    this.score.position.set(3.2, 6);
    this.combo.position.set(PADDING - 10, 6);
    this.body.addChild(this.place, this.score, this.combo, this.shadow, this.playerName);
    this.addChild(this.plain, this.panel, this.placeholder, this.avatar, this.body);
  }

  update(data: { name: string; score: string; combo: string; place: number; player: boolean }, skin: DroidSkin | null, avatar: Texture | null, avatars: boolean, alpha: number, right: boolean): void {
    const offset = avatars ? AVATAR : 0;
    const color = data.player ? 0xe6e6e6 : 0x1f7399;
    const background = skin?.texture('menu-button-background') ?? null;
    const width = 229 * BG_SCALE + offset;
    this.panel.visible = !!background;
    this.plain.clear();
    if (background) {
      // danser recorta la textura y deja ver su extremo derecho.
      const wanted = Math.min(background.width, width / BG_SCALE);
      if (background !== this.source || this.cropped?.frame.width !== wanted) {
        this.cropped?.destroy();
        this.source = background;
        this.cropped = new Texture({
          source: background.source,
          frame: new Rectangle(background.frame.x + background.width - wanted, background.frame.y, wanted, background.height),
        });
        this.panel.texture = this.cropped;
      }
      this.panel.setSize(width, background.height * BG_SCALE);
      // A la derecha la tarjeta se refleja para que el extremo redondeado mire hacia dentro.
      this.panel.scale.x = (right ? -1 : 1) * Math.abs(this.panel.scale.x);
      this.panel.x = right ? width : 0;
      this.panel.tint = color;
      this.panel.alpha = 0.6;
    } else {
      this.plain.roundRect(-8, -26, width + 8, 53, 8).fill({ color, alpha: 0.6 });
    }
    const photo = avatars && !!avatar;
    this.avatar.visible = photo;
    this.placeholder.visible = avatars && !avatar;
    if (photo) {
      this.avatar.texture = avatar!;
      this.avatar.setSize(AVATAR, AVATAR);
    }
    this.body.x = offset;
    if (data.name !== this.nameKey) {
      this.nameKey = data.name;
      let name = data.name;
      this.playerName.text = name;
      for (let n = data.name.length - 1; n > 0 && this.playerName.width > 135; n--) this.playerName.text = name = `${data.name.slice(0, n)}...`;
      this.shadow.text = name;
    }
    this.place.visible = data.place <= 50;
    this.place.alpha = 0.32;
    this.place.set(String(data.place), skin, 0xffffff);
    this.score.set(data.score, skin, 0xffffff);
    this.combo.set(data.combo, skin, 0x99faff);
    this.alpha = alpha;
  }
}

export class DanserBoard {
  readonly view = new Container();
  private readonly list = new Container();
  private readonly flashes: [Sprite, Sprite] = [new Sprite(), new Sprite()];
  private readonly entries: Entry[] = [];
  private skin: DroidSkin | null = null;

  constructor() {
    this.view.scale.set(DANSER_SCALE);
    this.view.visible = false;
    for (const flash of this.flashes) flash.anchor.set(0, 0.5);
    this.view.addChild(this.list, ...this.flashes);
  }

  setSkin(skin: DroidSkin | null): void { this.skin = skin; }

  private right = false;
  private width = 0;

  update(t: number, live: Live | null, rivals: readonly BoardRow[] | null, me: { name: string }, metric: 'score' | 'dpp',
    avatar: (row: BoardRow | null) => Texture | null, right = false): void {
    this.right = right;
    this.view.visible = !!live && !!rivals;
    if (!live || !rivals) return;
    const byPp = metric === 'dpp' && !!live.pp && rivals.length > 0 && rivals.every((r) => r.pp !== undefined);
    const key = (r: BoardRow): number => (byPp ? r.pp! : r.score);
    const sorted = [...rivals].sort((a, b) => key(b) - key(a)).slice(0, 50);
    const keys = sorted.map(key);
    const mine = byPp ? live.pp! : live.score;
    const placeAt = (time: number): number => playerPlace(keys, mine(time));
    const total = sorted.length + 1;
    const place = placeAt(t);
    const motion = boardMotion(placeAt, total, t);
    const avatars = sorted.some((r) => !!avatar(r)) || !!avatar(null);
    this.width = 229 * BG_SCALE + (avatars ? AVATAR : 0);
    this.view.x = right ? 1280 - this.width * DANSER_SCALE : 0;
    const value = (v: number): string => (byPp ? `${Math.round(v)}pp` : humanize(v));
    let used = 0;
    for (let i = 0; i < total; i++) {
      const { row, alpha } = motion[i]!;
      if (alpha < 0.01) continue;
      let entry = this.entries[used];
      if (!entry) { entry = new Entry(); this.entries.push(entry); this.list.addChild(entry); }
      used++;
      entry.visible = true;
      entry.position.set(0, START_Y + row * SPACING);
      const rival = i < sorted.length ? sorted[i]! : null;
      entry.zIndex = rival ? 0 : 1;
      const combo = rival ? rival.combo : live.combo(t);
      entry.update({
        name: rival?.name ?? me.name,
        score: value(rival ? key(rival) : mine(t)),
        combo: combo === undefined ? '' : `${humanize(combo)}x`,
        place: (rival ? (i < place ? i : i + 1) : place) + 1,
        player: !rival,
      }, this.skin, avatar(rival), avatars, alpha, right);
    }
    for (let k = used; k < this.entries.length; k++) this.entries[k]!.visible = false;
    this.list.sortableChildren = true;
    this.drawFlash(t, placeAt, total);
  }

  private drawFlash(t: number, placeAt: (t: number) => number, total: number): void {
    const hit = lastOvertake(placeAt, t);
    for (const flash of this.flashes) flash.visible = false;
    if (!hit) return;
    const y = START_Y + (boardSlots(total, hit.from)[hit.from] ?? VISIBLE - 1) * SPACING;
    const [soft, sharp] = this.flashes;
    const show = (sprite: Sprite, name: string, fade: number, grow: number, sx: number, sy: number): void => {
      const texture = this.skin?.texture(name);
      const alpha = clamp01(1 - hit.age / fade);
      if (!texture || alpha <= 0) return;
      const p = easeOutQuad(clamp01(hit.age / grow));
      sprite.visible = true;
      sprite.texture = texture;
      sprite.position.set(this.right ? this.width : 0, y);
      sprite.scale.set((this.right ? -1 : 1) * (1 + (sx - 1) * p), 1 + (sy - 1) * p);
      sprite.alpha = alpha;
    };
    show(sharp, 'scoreboard-explosion-2', 400, 200, 16, 1.2);
    show(soft, 'scoreboard-explosion-1', EXPLOSION_MS, EXPLOSION_MS, 1, 1.3);
  }
}
