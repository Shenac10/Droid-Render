/** Storyboard de osu!: Sprite/Animation con F M MX MY S V R C P y bucles L. Sin triggers (T). */
import type { Beatmap } from '../beatmap/types';
import type { SoundScheduleEvent } from '../session';
import { Container, Sprite, Texture } from 'pixi.js';

interface Cmd { type: string; ease: number; start: number; end: number; from: number[]; to: number[] }
export interface SbObject { layer: number; anchor: [number, number]; file: string; x: number; y: number; frames: number; delay: number; once: boolean; cmds: Cmd[]; triggers: Trigger[] }
export interface Trigger { name: string; start: number; end: number; cmds: Cmd[] }
export interface Activation { time: number; state?: 'Passing' | 'Failing'; hitSound?: number; set?: number; index?: number }

const LAYERS = ['Background', 'Fail', 'Pass', 'Foreground', 'Overlay'];
const ANCHORS: Record<string, [number, number]> = {
  TopLeft: [0, 0], TopCentre: [0.5, 0], TopRight: [1, 0], CentreLeft: [0, 0.5], Centre: [0.5, 0.5],
  CentreRight: [1, 0.5], BottomLeft: [0, 1], BottomCentre: [0.5, 1], BottomRight: [1, 1],
};
const SIZE: Record<string, number> = { F: 1, M: 2, MX: 1, MY: 1, S: 1, V: 2, R: 1, C: 3, P: 1 };

export function ease(id: number, p: number): number {
  if (id === 1) return 1 - (1 - p) ** 2;
  if (id === 2) return p * p;
  if (id < 3 || id > 23) return p;
  const family = Math.floor((id - 3) / 3);
  const into = (v: number): number => (family < 4 ? v ** (family + 2)
    : family === 4 ? 1 - Math.cos((v * Math.PI) / 2)
    : family === 5 ? (v === 0 ? 0 : 2 ** (10 * (v - 1))) : 1 - Math.sqrt(1 - v * v));
  const mode = (id - 3) % 3;
  if (mode === 0) return into(p);
  if (mode === 1) return 1 - into(1 - p);
  return p < 0.5 ? into(p * 2) / 2 : 1 - into(2 - p * 2) / 2;
}

export function parseStoryboard(...sources: string[]): SbObject[] {
  const objects: SbObject[] = [];
  for (const source of sources) {
    const vars = [...source.matchAll(/^(\$[^=\r\n]+)=(.*?)\r?$/gm)].sort((a, b) => b[1]!.length - a[1]!.length);
    let current: SbObject | null = null;
    let loop: { start: number; count: number; cmds: Cmd[] } | null = null;
    let trigger: Trigger | null = null;
    const flush = (): void => {
      if (loop && current && loop.cmds.length) {
        const length = Math.max(...loop.cmds.map((c) => c.end));
        for (let n = 0; n < Math.min(loop.count, 2000); n++) {
          for (const c of loop.cmds) current.cmds.push({ ...c, start: loop.start + n * length + c.start, end: loop.start + n * length + c.end });
        }
      }
      loop = null;
      trigger = null;
    };
    for (let line of source.split(/\r?\n/)) {
      for (const v of vars) if (!line.startsWith('$')) line = line.split(v[1]!).join(v[2]!);
      const depth = /^[ _]*/.exec(line)![0].length;
      const p = line.slice(depth).split(',');
      if (depth === 0) {
        flush();
        current = null;
        const animation = p[0] === 'Animation' || p[0] === '6';
        if (!animation && p[0] !== 'Sprite' && p[0] !== '4') continue;
        const layer = Number.isNaN(Number(p[1])) ? LAYERS.indexOf(p[1]!) : Number(p[1]);
        current = {
          layer, anchor: ANCHORS[p[2]!] ?? [0.5, 0.5], file: p[3]!.replace(/"/g, ''), x: Number(p[4]), y: Number(p[5]),
          frames: animation ? Number(p[6]) : 0, delay: animation ? Number(p[7]) : 0, once: p[8] === 'LoopOnce', cmds: [], triggers: [],
        };
        objects.push(current);
        continue;
      }
      if (!current) continue;
      if (depth === 1) flush();
      if (p[0] === 'L') { loop = { start: Number(p[1]), count: Number(p[2]), cmds: [] }; continue; }
      if (p[0] === 'T') {
        trigger = { name: p[1]!, start: p[2] ? Number(p[2]) : -Infinity, end: p[3] ? Number(p[3]) : Infinity, cmds: [] };
        current.triggers.push(trigger);
        continue;
      }
      const size = SIZE[p[0]!];
      if (!size) continue;
      const start = Number(p[2]);
      const end = p[3] === '' ? start : Number(p[3]);
      const values = p.slice(4).map((v) => (p[0] === 'P' ? v.charCodeAt(0) : Number(v)));
      const steps = Math.max(1, values.length / size - 1);
      for (let i = 0; i < steps; i++) {
        const from = values.slice(i * size, (i + 1) * size);
        const to = values.length >= (i + 2) * size ? values.slice((i + 1) * size, (i + 2) * size) : from;
        (depth > 1 && loop ? loop.cmds : depth > 1 && trigger ? (trigger as Trigger).cmds : current.cmds).push({ type: p[0]!, ease: Number(p[1]), start: start + i * (end - start), end: end + i * (end - start), from, to });
      }
    }
    flush();
  }
  for (const o of objects) o.cmds.sort((a, b) => a.start - b.start);
  return objects.filter((o) => o.cmds.length || o.triggers.length).sort((a, b) => a.layer - b.layer);
}

export function triggerMatches(name: string, a: Activation): boolean {
  if (name === 'Passing' || name === 'Failing') return a.state === name;
  if (!name.startsWith('HitSound') || a.hitSound === undefined) return false;
  const m = /^(All|Normal|Soft|Drum)?(All|Normal|Soft|Drum)?(Whistle|Finish|Clap)?(\d*)$/.exec(name.slice(8));
  if (!m) return false;
  const set = ['Normal', 'Soft', 'Drum'].indexOf(m[1] ?? '') + 1;
  const bit = m[3] === 'Whistle' ? 2 : m[3] === 'Finish' ? 4 : m[3] === 'Clap' ? 8 : 0;
  return (!set || !a.set || a.set === set) && (!bit || (a.hitSound & bit) !== 0) && (!m[4] || Number(m[4]) === a.index);
}

/** Datos que dependen de la partida: muestras, activaciones de triggers y estado pass/fail. */
export function storyboardSetup(
  scene: { map: Beatmap; sections: readonly { at: number; pass: boolean }[]; soundSchedule: readonly SoundScheduleEvent[] },
  files: ReadonlyMap<string, Uint8Array>,
): { sounds: SoundScheduleEvent[]; activations: Activation[]; passing: (t: number) => boolean; filenames: string[] } {
  const passing = (t: number): boolean => scene.sections.filter((s) => s.at <= t).pop()?.pass ?? true;
  const activations: Activation[] = scene.sections.map((s) => ({ time: s.at, state: s.pass ? 'Passing' : 'Failing' }));
  for (const e of scene.soundSchedule) {
    if (e.kind !== 'head' && e.kind !== 'edge') continue;
    activations.push({ time: e.time, hitSound: e.object.hitSound, set: e.object.sampleSet, index: e.object.sampleIndex });
  }
  const osb = [...files].find(([name]) => name.toLowerCase().endsWith('.osb'))?.[1];
  const object = scene.map.hitObjects[0]!;
  const sounds: SoundScheduleEvent[] = [];
  for (const source of [osb ? new TextDecoder().decode(osb) : '', scene.map.events ?? '']) {
    for (const m of source.matchAll(/^(?:Sample|5),(-?\d+),(\d+),"?([^",\r\n]+)"?(?:,(\d+))?/gm)) {
      const time = Number(m[1]);
      const layer = Number(m[2]);
      if ((layer === 1 && passing(time)) || (layer === 2 && !passing(time))) continue;
      sounds.push({ time, object, objectIndex: 0, kind: 'storyboard', file: m[3]!, volume: Number(m[4] ?? 100) / 100 });
    }
  }
  return { sounds, activations, passing, filenames: sounds.map((s) => s.file!) };
}

export function valueAt(cmds: readonly Cmd[], type: string, t: number, fallback: number[]): number[] {
  let found: Cmd | undefined;
  for (const c of cmds) {
    if (c.type !== type) continue;
    if (c.start > t) { found ??= { ...c, to: c.from }; break; }
    found = c;
  }
  if (!found) return fallback;
  if (t < found.start) return found.from;
  const p = found.end > found.start ? ease(found.ease, Math.min(1, (t - found.start) / (found.end - found.start))) : 1;
  return found.from.map((v, i) => v + (found.to[i]! - v) * p);
}

export class Storyboard {
  readonly view = new Container({ position: { x: 160, y: 0 }, scale: 1.5 });
  private readonly items: { o: SbObject; sprite: Sprite; textures: Texture[]; start: number; end: number }[] = [];

  static async load(objects: SbObject[], file: (name: string) => Uint8Array | null | undefined, activations: readonly Activation[] = []): Promise<Storyboard> {
    const board = new Storyboard();
    const cache = new Map<string, Promise<Texture | null>>();
    const texture = (name: string): Promise<Texture | null> => {
      let t = cache.get(name);
      if (!t) {
        const bytes = file(name.replace(/\\/g, '/'));
        t = bytes ? createImageBitmap(new Blob([bytes.slice().buffer as ArrayBuffer])).then((b) => Texture.from(b), () => null) : Promise.resolve(null);
        cache.set(name, t);
      }
      return t;
    };
    for (const o of objects) {
      for (const trigger of o.triggers) {
        for (const a of activations) {
          if (a.time < trigger.start || a.time > trigger.end || !triggerMatches(trigger.name, a)) continue;
          for (const c of trigger.cmds) o.cmds.push({ ...c, start: c.start + a.time, end: c.end + a.time });
        }
      }
      if (!o.cmds.length) continue;
      o.cmds.sort((a, b) => a.start - b.start);
      const names = o.frames ? Array.from({ length: o.frames }, (_, i) => o.file.replace(/(\.\w+)$/, `${i}$1`)) : [o.file];
      const textures = (await Promise.all(names.map(texture))).filter((x) => x !== null);
      if (!textures.length) continue;
      const sprite = new Sprite(textures[0]);
      board.view.addChild(sprite);
      board.items.push({ o, sprite, textures, start: o.cmds[0]!.start, end: Math.max(...o.cmds.map((c) => c.end)) });
    }
    return board;
  }

  update(t: number, passing = true): void {
    for (const { o, sprite, textures, start, end } of this.items) {
      sprite.visible = t >= start && t <= end && o.layer !== (passing ? 1 : 2);
      if (!sprite.visible) continue;
      const get = (type: string, fallback: number[]): number[] => valueAt(o.cmds, type, t, fallback);
      if (o.frames) {
        const frame = Math.floor((t - start) / Math.max(1, o.delay));
        sprite.texture = textures[o.once ? Math.min(frame, textures.length - 1) : frame % textures.length]!;
      }
      const flags = o.cmds.filter((c) => c.type === 'P' && t >= c.start && (c.start === c.end || t <= c.end)).map((c) => String.fromCharCode(c.from[0]!));
      const [x, y] = get('M', [o.x, o.y]);
      const [s] = get('S', [1]);
      const [vx, vy] = get('V', [1, 1]);
      const [r, g, b] = get('C', [255, 255, 255]);
      // El ancla no cambia al voltear: se invierte la textura sobre ella.
      sprite.anchor.set(o.anchor[0], o.anchor[1]);
      sprite.position.set(get('MX', [x!])[0]!, get('MY', [y!])[0]!);
      sprite.scale.set(s! * vx! * (flags.includes('H') ? -1 : 1), s! * vy! * (flags.includes('V') ? -1 : 1));
      sprite.rotation = get('R', [0])[0]!;
      sprite.alpha = Math.max(0, Math.min(1, get('F', [1])[0]!));
      sprite.tint = (Math.round(r!) << 16) | (Math.round(g!) << 8) | Math.round(b!);
      sprite.blendMode = flags.includes('A') ? 'add' : 'normal';
    }
  }
}
