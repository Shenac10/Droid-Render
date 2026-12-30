/** Extras opcionales en coordenadas de pantalla (1280×720). Se redibujan a partir del tiempo. */
import { Container, Graphics } from 'pixi.js';
import type { Beatmap } from '../beatmap/types';
import type { JudgmentEvent } from '../replay/judgments';
import type { GameplayConfig } from './gameplayConfig';
import type { OnlineBoard } from '../replay/onlineLeaderboard';

export interface ExtrasState {
  online?: OnlineBoard | null;
  map: Beatmap; events: JudgmentEvent[]; score: number; radius: number;
  cursorAt: (time: number, x: number, y: number) => { x: number; y: number } | null;
  toScreen: (x: number, y: number) => { x: number; y: number };
}

export function parseRivals(text: string): { name: string; score: number }[] {
  return text.split('\n').flatMap((line) => {
    const m = /^(.*\S)\s+(\d+)\s*$/.exec(line);
    return m ? [{ name: m[1]!, score: Number(m[2]) }] : [];
  });
}

/** Densidad de movimiento por tramo, 0–1. Aproximación: no es el strain de la dificultad oficial. */
export function strainCurve(objects: readonly { time: number; pos: { x: number; y: number } }[], buckets = 100): number[] {
  const out = new Array<number>(buckets).fill(0);
  if (objects.length < 2) return out;
  const from = objects[0]!.time;
  const length = Math.max(1, objects[objects.length - 1]!.time - from);
  for (let i = 1; i < objects.length; i++) {
    const a = objects[i - 1]!;
    const b = objects[i]!;
    const k = Math.min(buckets - 1, Math.floor(((b.time - from) / length) * buckets));
    out[k]! += (50 + Math.hypot(b.pos.x - a.pos.x, b.pos.y - a.pos.y)) / Math.max(50, b.time - a.time);
  }
  const max = Math.max(...out, 1e-9);
  return out.map((v) => v / max);
}

export class Extras {
  readonly view = new Container();
  private readonly g = new Graphics();
  readonly aimView = new Graphics();
  readonly strainView = new Graphics();
  private curve: { map: Beatmap; values: number[] } | null = null;
  constructor() { this.view.addChild(this.g); }

  render(t: number, cfg: GameplayConfig, s: ExtrasState | null): void {
    const g = this.g.clear();
    this.aimView.clear();
    this.strainView.clear();
    if (s && s.map.hitObjects.length) this.draw(t, cfg, s, g);
  }

  private draw(t: number, cfg: GameplayConfig, s: ExtrasState, g: Graphics): void {
    const objects = s.map.hitObjects;
    const first = objects[0]!.time;
    const hits = s.events.filter((e) => e.affectsAccuracy && e.grade !== 'miss' && e.time <= t);
    if (cfg.ripples) {
      for (const e of hits) {
        const p = (t - e.time) / 700;
        if (p >= 1) continue;
        const c = s.toScreen(e.x, e.y);
        g.circle(c.x, c.y, 40 + 90 * p).stroke({ width: 3, color: 0xffffff, alpha: 0.35 * (1 - p) });
      }
    }
    if (cfg.aimError) {
      // Posición del dedo respecto al centro del objeto, en radios.
      this.aimView.circle(1180, 560, 60).fill({ color: 0x000000, alpha: 0.5 }).stroke({ width: 2, color: 0xffffff, alpha: 0.6 });
      for (const e of hits.slice(-30)) {
        const c = s.cursorAt(e.time, e.x, e.y);
        if (!c) continue;
        const dx = (c.x - e.x) / s.radius;
        const dy = (c.y - e.y) / s.radius;
        const k = Math.min(1.2, Math.hypot(dx, dy)) / (Math.hypot(dx, dy) || 1);
        this.aimView.circle(1180 + dx * k * 60, 560 + dy * k * 60, 3).fill({ color: 0x66ccff, alpha: 0.8 });
      }
    }
    if (cfg.strainGraph) {
      if (this.curve?.map !== s.map) this.curve = { map: s.map, values: strainCurve(objects) };
      const progress = (t - first) / Math.max(1, objects[objects.length - 1]!.time - first);
      this.curve.values.forEach((v, i) => {
        this.strainView.rect(340 + i * 6, 680 - v * 50, 5, v * 50 + 1).fill({ color: i / 100 <= progress ? 0x66ccff : 0xffffff, alpha: 0.45 });
      });
    }
    if (cfg.beatPulse) {
      const tp = s.map.timingPoints.filter((p) => p.beatLength > 0 && p.time <= t).pop() ?? s.map.timingPoints.find((p) => p.beatLength > 0);
      const phase = tp ? ((((t - tp.time) / tp.beatLength) % 1) + 1) % 1 : 0;
      g.rect(0, 0, 1280, 720).stroke({ width: 10, color: 0x66ccff, alpha: 0.35 * (1 - phase) ** 2, alignment: 1 });
    }
  }
}
