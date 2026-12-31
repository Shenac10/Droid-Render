/**
 * Cursor y estela de danser-go (GPL-3.0): graphics/dansercursor.go, graphics/osucursor.go y
 * assets/shaders/cursortrail.{vsh,fsh}. Todo se recalcula desde el tiempo del beatmap (determinista).
 */
import { Container, Sprite, Texture } from 'pixi.js';
import { trailTaps } from './trailBlur';

export interface Point { x: number; y: number }
export type PositionAt = (time: number) => Point | null;

const STEP_MS = 1000 / 60;
/** La estela de danser se actualiza a la frecuencia de grabación; a 60 Hz se ven los vértices en saltos rápidos. */
const TRAIL_SAMPLE_MS = 1000 / 240;
const WARMUP_MS = 2000;
const MAX_POINTS = 2000;
const clamp = (v: number): number => Math.max(0, Math.min(1, v));

/** Puntos vivos de la estela (antiguo → nuevo): 1 por osu!px; se borran (n+3)/360 por ms. */
export function danserTrail(t: number, positionAt: PositionAt, length = 1): Point[] {
  const points: Point[] = [];
  let head = 0;
  let last: Point | null = null;
  let pending = 0;
  const first = Math.ceil((t - WARMUP_MS * length) / TRAIL_SAMPLE_MS);
  const lastStep = Math.floor(t / TRAIL_SAMPLE_MS);
  for (let i = first; i <= lastStep + 1; i++) {
    const time = i > lastStep ? t : i * TRAIL_SAMPLE_MS;
    const delta = i > lastStep ? t - lastStep * TRAIL_SAMPLE_MS : TRAIL_SAMPLE_MS;
    const p = positionAt(time);
    if (p) {
      if (!last) last = p; // dedo recién apoyado: no se une con el trazo anterior
      const distance = Math.hypot(p.x - last.x, p.y - last.y);
      const from: Point = last;
      for (let d = 1; d < distance; d++) {
        last = { x: from.x + ((p.x - from.x) * d) / distance, y: from.y + ((p.y - from.y) * d) / distance };
        points.push(last);
      }
    } else last = null;
    const count = points.length - head;
    if (count > 0) {
      pending += ((count + 3) * delta) / (360 * length);
      if (count > MAX_POINTS * length) { head = points.length - Math.floor(MAX_POINTS * length); pending = 0; }
      else { const drop = Math.min(count, Math.floor(pending)); head += drop; pending -= drop; }
    }
  }
  return points.slice(head);
}

/** Tamaño y opacidad de la partícula `index` de `count` en una capa de `length` puntos visibles. */
export function trailParticle(index: number, count: number, length: number, endScale: number): { scale: number; alpha: number } {
  const smooth = (a: number, b: number, v: number): number => { const p = clamp((v - a) / Math.max(1e-6, b - a)); return p * p * (3 - 2 * p); };
  return {
    scale: endScale + (1 - endScale) * smooth(count - length, count, index),
    alpha: smooth(count - length, count - (length * 2) / 3, index),
  };
}

export function hsv(hue: number): number {
  const h = (((hue % 360) + 360) % 360) / 60;
  const channel = (n: number): number => Math.round(255 * (1 - clamp(Math.min((n + h) % 6, 4 - ((n + h) % 6)))));
  return (channel(5) << 16) | (channel(3) << 8) | channel(1);
}

/** Arcoíris de danser (8°/s); cada dedo adicional se desplaza -36° y el brillo otros -36°. */
export function danserCursorColors(t: number, finger: number): { main: number; glow: number } {
  const hue = (8 * t) / 1000 - 36 * finger;
  return { main: hsv(hue), glow: hsv(hue - 36) };
}

/** Color elegido en las opciones (arcoíris o tono fijo); lo comparten los cursores danser y osu!droid. */
export function cursorColors(t: number, finger: number, options: Pick<CursorOptions, 'cursorRainbow' | 'cursorHue'>): { main: number; glow: number } {
  if (options.cursorRainbow) return danserCursorColors(t + (options.cursorHue / 8) * 1000, finger);
  return { main: hsv(options.cursorHue - 36 * finger), glow: hsv(options.cursorHue - 36 * finger - 36) };
}

/** Mezcla dos colores RGB; `k` = 0 da `a`, 1 da `b`. */
function mix(a: number, b: number, k: number): number {
  const channel = (shift: number): number => Math.round(((a >> shift) & 255) * (1 - k) + ((b >> shift) & 255) * k) << shift;
  return channel(16) | channel(8) | channel(0);
}

/** Disco suave generado a partir de pares [radio, alfa]; no se copian los assets de danser. */
function radial(stops: readonly (readonly [number, number])[]): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d')!;
  const gradient = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [r, a] of stops) gradient.addColorStop(r, `rgba(255,255,255,${a})`);
  g.fillStyle = gradient;
  g.fillRect(0, 0, 128, 128);
  return Texture.from(canvas);
}

export interface CursorOptions {
  danserCursorSize: number; cursorTrailLength: number; cursorGlow: boolean; cursorRainbow: boolean; cursorHue: number; cursorExpand: boolean; cursorScale: number; cursorTrail: boolean;
}

/** Estilo del cursor osu!droid: medidas en osu!px y ms, tomadas de un vídeo de referencia. */
export const DROID_SMEAR_MS = 40;
const DROID_SMEAR_SPACING = 1.5;

/** Difuminado tras la cabeza: marcas a distancia constante por el recorrido reciente; sin movimiento no hay ninguna. */
export function droidSmear(t: number, positionAt: PositionAt, length = 1): (Point & { life: number })[] {
  const duration = DROID_SMEAR_MS * length;
  const marks: (Point & { life: number })[] = [];
  let previous = positionAt(t);
  let carried = 0;
  for (let age = 2; previous && age <= duration; age += 2) {
    const p = positionAt(t - age);
    if (!p) break;
    const distance = Math.hypot(p.x - previous.x, p.y - previous.y);
    let d = DROID_SMEAR_SPACING - carried;
    for (; d <= distance; d += DROID_SMEAR_SPACING) {
      marks.push({ x: previous.x + ((p.x - previous.x) * d) / distance, y: previous.y + ((p.y - previous.y) * d) / distance, life: 1 - (age - 2 * (1 - d / distance)) / duration });
    }
    carried = distance - (d - DROID_SMEAR_SPACING);
    previous = p;
  }
  return marks.reverse(); // antiguo → nuevo
}

/** Obturador del motion blur del cursor, en ms. */
const CURSOR_SHUTTER_MS = 20;

/** Copias de la cabeza a lo largo de lo recorrido durante el obturador (antigua → nueva); vacío si no se movió. */
export function cursorMotionBlur(t: number, positionAt: PositionAt): (Point & { alpha: number })[] {
  const marks: (Point & { alpha: number })[] = [];
  const now = positionAt(t);
  const before = now && positionAt(t - CURSOR_SHUTTER_MS);
  if (!now || !before) return marks;
  const distance = Math.hypot(now.x - before.x, now.y - before.y);
  if (distance < 1) return marks;
  const count = Math.min(24, Math.ceil(distance / 2));
  for (let i = count; i >= 1; i--) {
    const p = positionAt(t - (CURSOR_SHUTTER_MS * i) / count);
    if (p) marks.push({ x: p.x, y: p.y, alpha: 0.45 * (1 - i / (count + 1)) });
  }
  return marks;
}

class Pool {
  readonly layer = new Container();
  private used = 0;
  begin(): void { this.used = 0; }
  draw(texture: Texture, x: number, y: number, scale: number, alpha: number, tint: number, additive = false, rotation = 0, anchor = 0.5): void {
    let sprite = this.layer.children[this.used] as Sprite | undefined;
    if (!sprite) { sprite = new Sprite(texture); this.layer.addChild(sprite); }
    this.used++;
    sprite.texture = texture;
    sprite.anchor.set(anchor);
    sprite.position.set(x, y);
    sprite.scale.set(scale);
    sprite.alpha = alpha;
    sprite.tint = tint;
    sprite.rotation = rotation;
    sprite.blendMode = additive ? 'add' : 'normal';
    sprite.visible = true;
  }
  end(): void { for (let i = this.used; i < this.layer.children.length; i++) this.layer.children[i]!.visible = false; }
}

/** `cursor.scale` de danser (`cursor.go`): 1 → 1,3 en 100 ms al pulsar y vuelta en 100 ms al soltar. */
export function expandScale(t: number, pressedAt: number | null, releasedAt: number | null): number {
  if (pressedAt === null) return 1;
  if (releasedAt === null || releasedAt < pressedAt || releasedAt > t) return 1 + 0.3 * clamp((t - pressedAt) / 100);
  const atRelease = 1 + 0.3 * clamp((releasedAt - pressedAt) / 100);
  return atRelease + (1 - atRelease) * clamp((t - releasedAt) / 100);
}

export interface SkinCursorInput {
  cursor: Texture; middle?: Texture; trail?: Texture; rotate: boolean; expand: boolean; blur: boolean;
  /** Multiplicador de tamaño y si se dibuja la estela. */
  size: number; showTrail: boolean; longTrail: boolean;
  /** `CursorCentre` de la skin: false ancla el cursor por la esquina superior izquierda. */
  centre: boolean;
  releasedAt: number | null;
}

/** Imágenes del cursor de la skin para el estilo danser; `color` tiñe la estela. */
export interface SkinHead { cursor: Texture; middle?: Texture | undefined; rotate: boolean; centre: boolean; color: number | null }

export class DanserCursor {
  private readonly pool = new Pool();
  private textures: { trail: Texture; head: Texture; top: Texture } | null = null;
  private droidTextures: { soft: Texture; dot: Texture } | null = null;
  get view(): Container { return this.pool.layer; }

  begin(): void { this.pool.begin(); }
  end(): void { this.pool.end(); }

  /** Cursor propio de danser (UseSkinCursor = false). */
  drawNative(t: number, finger: number, positionAt: PositionAt, options: CursorOptions, pressedAt: number | null, releasedAt: number | null = null, skin?: SkinHead): void {
    if (!positionAt(t)) return; // dedo levantado: no queda rastro
    this.textures ??= {
      trail: radial([[0, 0.9], [0.2, 0.83], [0.4, 0.66], [0.6, 0.43], [0.8, 0.13], [0.9, 0], [1, 0]]),
      head: radial([[0, 1], [0.4, 1], [0.5, 0.7], [0.6, 0.37], [0.7, 0.2], [0.8, 0.09], [1, 0]]),
      top: radial([[0, 1], [0.4, 0.9], [0.5, 0.1], [0.6, 0], [1, 0]]),
    };
    const picked = cursorColors(t, finger, options);
    // Con skin manda su color, salvo que se pida el arcoíris.
    const { main, glow } = skin?.color != null && !options.cursorRainbow ? { main: skin.color, glow: skin.color } : picked;
    const points = options.cursorTrail ? danserTrail(t, positionAt, options.cursorTrailLength) : [];
    const n = points.length;
    const released = releasedAt !== null && pressedAt !== null && releasedAt >= pressedAt && releasedAt <= t;
    const expand = options.cursorExpand && pressedAt !== null && !released ? 1 + 0.3 * clamp((t - pressedAt) / 100) : 1;
    const unit = (options.danserCursorSize * options.cursorScale * expand) / 64; // la textura mide 128 px; escala = radio / 64
    for (const [radius, endScale, length, tint] of [[16 / 18, 0.4, n, glow], [12 / 18, 0.4, n * 0.9, main]] as const) {
      if (radius > 0.8 && !options.cursorGlow) continue;
      for (let i = 0; i < n; i++) {
        const particle = trailParticle(i, n, length, endScale);
        if (particle.alpha > 0.004) this.pool.draw(this.textures.trail, points[i]!.x, points[i]!.y, unit * radius * particle.scale, particle.alpha, tint);
      }
    }
    const now = positionAt(t);
    if (!now) return;
    if (skin) {
      const scale = 0.625 * options.cursorScale;
      const rotation = skin.rotate ? (t / 10000) * Math.PI * 2 : 0;
      const anchor = skin.centre ? 0.5 : 0;
      for (const p of cursorMotionBlur(t, positionAt)) this.pool.draw(skin.cursor, p.x, p.y, scale * expand, p.alpha, 0xffffff, false, rotation, anchor);
      this.pool.draw(skin.cursor, now.x, now.y, scale * expand, 1, 0xffffff, false, rotation, anchor);
      if (skin.middle) this.pool.draw(skin.middle, now.x, now.y, scale, 1, 0xffffff, false, 0, anchor);
      return;
    }
    for (const p of cursorMotionBlur(t, positionAt)) this.pool.draw(this.textures.head, p.x, p.y, unit, p.alpha, main);
    this.pool.draw(this.textures.head, now.x, now.y, unit, 1, main);
    this.pool.draw(this.textures.top, now.x, now.y, unit, 1, 0xffffff);
  }

  /** Cursor osu!droid cuando la skin no trae imagen de cursor: núcleo brillante y difuminado, con las mismas opciones que el cursor danser. */
  drawDroid(t: number, finger: number, positionAt: PositionAt, options: CursorOptions, pressedAt: number | null, releasedAt: number | null): void {
    this.droidTextures ??= {
      soft: radial([[0, 1], [0.25, 0.85], [0.5, 0.45], [0.75, 0.14], [1, 0]]),
      dot: radial([[0, 1], [0.55, 0.95], [0.8, 0.35], [1, 0]]),
    };
    const { soft, dot } = this.droidTextures;
    // Sin arcoíris, todos los dedos usan el mismo tono.
    const { main } = cursorColors(t, options.cursorRainbow ? finger : 0, options);
    const size = (options.danserCursorSize / 12) * options.cursorScale * (options.cursorExpand ? expandScale(t, pressedAt, releasedAt) : 1);
    const unit = size / 64; // textura de 128 px: escala = radio en osu!px / 64
    const now = positionAt(t);
    if (options.cursorTrail) {
      const smear = mix(main, 0xffffff, 0.55);
      for (const p of droidSmear(t, positionAt, options.cursorTrailLength)) this.pool.draw(soft, p.x, p.y, unit * (8 + 10 * p.life), 0.13 * p.life, smear);
    }
    if (!now) return;
    if (options.cursorGlow) this.pool.draw(soft, now.x, now.y, unit * 24, 0.75, main, true);
    for (const p of cursorMotionBlur(t, positionAt)) this.pool.draw(dot, p.x, p.y, unit * 11.5, p.alpha, main);
    this.pool.draw(dot, now.x, now.y, unit * 11.5, 1, main);
    this.pool.draw(soft, now.x, now.y, unit * 9.5, 1, 0xffffff);
  }

  /** Cursor osu!droid con las imágenes de la skin y difuminado de `cursortrail`, sin puntos ni rastro. */
  drawDroidSkin(t: number, positionAt: PositionAt, pressedAt: number | null, length: number, skin: SkinCursorInput): void {
    const scale = 0.625 * skin.size;
    const expanded = scale * (skin.expand ? expandScale(t, pressedAt, skin.releasedAt) : 1);
    const now = positionAt(t);
    const trail = skin.trail;
    if (skin.showTrail && trail) {
      for (const p of droidSmear(t, positionAt, length)) this.pool.draw(trail, p.x, p.y, expanded * (0.55 + 0.45 * p.life), 0.1 * p.life, 0xffffff);
    }
    if (!now) return;
    const rotation = skin.rotate ? (t / 10000) * Math.PI * 2 : 0;
    const anchor = skin.centre ? 0.5 : 0;
    for (const p of cursorMotionBlur(t, positionAt)) this.pool.draw(skin.cursor, p.x, p.y, expanded, p.alpha, 0xffffff, false, rotation, anchor);
    this.pool.draw(skin.cursor, now.x, now.y, expanded, 1, 0xffffff, false, rotation, anchor);
    if (skin.middle) this.pool.draw(skin.middle, now.x, now.y, scale, 1, 0xffffff, false, 0, anchor);
  }

  /** Cursor de la skin dibujado como danser (UseSkinCursor = true, `osucursor.go`). */
  drawSkin(t: number, positionAt: PositionAt, pressedAt: number | null, skin: SkinCursorInput): void {
    const scale = 0.625 * skin.size;
    // La estela crece con el cursor; `cursormiddle` no.
    const expanded = scale * (skin.expand ? expandScale(t, pressedAt, skin.releasedAt) : 1);
    const now = positionAt(t);
    if (!now) return;
    if (!skin.showTrail) { /* sin estela */ } else if (skin.trail && (skin.middle || skin.longTrail)) { // estela larga y aditiva, 300 ms
      const spacing = (skin.trail.width / 2.5) * scale;
      let previous: Point | null = null;
      let carried = 0;
      for (let time = t - 300; time <= t; time += 4) {
        const p = positionAt(time);
        if (p && previous) {
          const distance = Math.hypot(p.x - previous.x, p.y - previous.y);
          let d = spacing - carried;
          for (; d < distance; d += spacing) this.pool.draw(skin.trail, previous.x + ((p.x - previous.x) * d) / distance, previous.y + ((p.y - previous.y) * d) / distance, expanded, clamp(1 - (t - time) / 300), 0xffffff, true);
          carried = distance - (d - spacing);
        } else carried = 0;
        previous = p;
      }
    } else if (skin.trail) { // sin cursormiddle: una marca cada 1/60 s que dura 150 ms
      for (let i = Math.ceil((t - 150) / STEP_MS); i * STEP_MS <= t; i++) {
        const life = clamp(1 - (t - i * STEP_MS) / 150);
        for (const [delay, alpha] of trailTaps(skin.blur)) {
          const p = positionAt(i * STEP_MS - delay);
          if (p) this.pool.draw(skin.trail, p.x, p.y, expanded, life * alpha, 0xffffff);
        }
      }
    }
    if (!now) return;
    const rotation = skin.rotate ? (t / 10000) * Math.PI * 2 : 0;
    const anchor = skin.centre ? 0.5 : 0;
    for (const p of cursorMotionBlur(t, positionAt)) this.pool.draw(skin.cursor, p.x, p.y, expanded, p.alpha, 0xffffff, false, rotation, anchor);
    this.pool.draw(skin.cursor, now.x, now.y, expanded, 1, 0xffffff, false, rotation, anchor);
    if (skin.middle) this.pool.draw(skin.middle, now.x, now.y, scale, 1, 0xffffff, false, 0, anchor);
  }
}
