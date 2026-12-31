/** Extras opcionales en coordenadas de pantalla (1280×720). Se redibujan a partir del tiempo. */
import { Container, Graphics, Text } from 'pixi.js';
import type { Beatmap } from '../beatmap/types';
import type { JudgmentEvent } from '../replay/judgments';
import type { GameplayConfig } from './gameplayConfig';
import type { OnlineBoard } from '../replay/onlineLeaderboard';
import type { StrainGraph } from '../replay/strain';

export interface ExtrasState {
  online?: OnlineBoard | null;
  map: Beatmap; events: JudgmentEvent[]; score: number; radius: number; strain: StrainGraph | null;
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

/** Tres señales visuales aproximadas (speed, aim y reading), no son strain oficial. */
export function skillCurves(objects: readonly { time: number; pos: { x: number; y: number } }[], buckets = 100): [number[], number[], number[]] {
  const speed = new Array<number>(buckets).fill(0);
  const aim = new Array<number>(buckets).fill(0);
  const reading = new Array<number>(buckets).fill(0);
  if (objects.length < 2) return [speed, aim, reading];
  const from = objects[0]!.time;
  const length = Math.max(1, objects[objects.length - 1]!.time - from);
  for (let i = 1; i < objects.length; i++) {
    const a = objects[i - 1]!, b = objects[i]!;
    const dt = Math.max(1, b.time - a.time);
    const distance = Math.hypot(b.pos.x - a.pos.x, b.pos.y - a.pos.y);
    const k = Math.min(buckets - 1, Math.floor(((b.time - from) / length) * buckets));
    speed[k]! += 1000 / dt;
    aim[k]! += distance / dt;
    reading[k]! += 1 + Math.max(0, 600 - dt) / 150;
  }
  const normalize = (values: number[]): number[] => {
    const max = Math.max(...values, 1e-9);
    return values.map((v) => v / max);
  };
  return [normalize(speed), normalize(aim), normalize(reading)];
}

export class Extras {
  readonly view = new Container();
  private readonly g = new Graphics();
  readonly aimView = new Graphics();
  readonly strainView = new Container();
  private readonly strainCurve = new Graphics();
  /** La curva es fija; la barra de avance es lo único que cambia en cada fotograma. */
  private readonly strainBar = new Graphics();
  private drawnCurve: unknown = null;
  private readonly skillLegend = new Container();
  constructor() {
    this.view.addChild(this.g);
    const labels = [{ text: 'SPEED', color: 0x66ccff }, { text: 'AIM', color: 0x70e0a0 }, { text: 'READING', color: 0xf0b45b }];
    labels.forEach((item, i) => {
      const label = new Text({ text: item.text, style: { fontFamily: 'Arial', fontSize: 10, fontWeight: 'bold', fill: item.color } });
      label.position.set(340 + i * 78, 612);
      this.skillLegend.addChild(label);
    });
    this.view.addChild(this.skillLegend);
    this.strainView.addChild(this.strainCurve, this.strainBar);
  }

  render(t: number, cfg: GameplayConfig, s: ExtrasState | null): void {
    const g = this.g.clear();
    this.aimView.clear();
    this.strainView.visible = this.strainBar.visible = !!cfg.strainGraph && !!s?.map.hitObjects.length;
    this.skillLegend.visible = !!cfg.strainGraph;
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
      const progress = (t - first) / Math.max(1, objects[objects.length - 1]!.time - first);
      if (this.drawnCurve !== s.strain) {
        this.drawnCurve = s.strain;
        this.strainCurve.clear();
        const { speed, aim, reading } = s.strain ?? { speed: [], aim: [], reading: [] };
        const colors = [0x66ccff, 0x70e0a0, 0xf0b45b];
        [speed, aim, reading].forEach((values, series) => {
          if (!values.length) return;
          const step = values.length > 1 ? 600 / (values.length - 1) : 0;
          this.strainCurve.moveTo(340, 680 - values[0]! * 50);
          values.forEach((v, i) => this.strainCurve.lineTo(340 + i * step, 680 - v * 50));
          this.strainCurve.stroke({ width: 2, color: colors[series]!, alpha: 0.82 });
        });
      }
      this.strainBar.clear().rect(340, 684, 600, 2).fill({ color: 0xffffff, alpha: 0.18 })
        .rect(340, 684, 600 * Math.max(0, Math.min(1, progress)), 2).fill({ color: 0xffffff, alpha: 0.6 });
    }
    if (cfg.beatPulse) {
      const tp = s.map.timingPoints.filter((p) => p.beatLength > 0 && p.time <= t).pop() ?? s.map.timingPoints.find((p) => p.beatLength > 0);
      const phase = tp ? ((((t - tp.time) / tp.beatLength) % 1) + 1) % 1 : 0;
      g.rect(0, 0, 1280, 720).stroke({ width: 10, color: 0x66ccff, alpha: 0.35 * (1 - phase) ** 2, alignment: 1 });
    }
  }
}
