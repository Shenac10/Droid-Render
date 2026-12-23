import type { Beatmap, HitObject, Vec2 } from '../beatmap/types';
import type { Replay, ReplayFrame } from './types';

const CENTER: Vec2 = { x: 256, y: 192 };
const STEP_MS = 8;

interface Anchor {
  start: number;
  end: number;
  startPos: Vec2;
  endPos: Vec2;
  at(t: number): Vec2;
  keyDown(t: number): boolean;
}

function smoothstep(f: number): number {
  const c = Math.min(1, Math.max(0, f));
  return c * c * (3 - 2 * c);
}

function anchorFor(o: HitObject): Anchor {
  if (o.kind === 'circle') {
    return {
      start: o.time,
      end: o.time,
      startPos: o.pos,
      endPos: o.pos,
      at: () => o.pos,
      keyDown: (t) => t >= o.time - 5 && t <= o.time + 40,
    };
  }
  if (o.kind === 'slider') {
    const endPos = o.path.positionAt(o.slides % 2 === 0 ? 0 : 1);
    return {
      start: o.time,
      end: o.endTime,
      startPos: o.pos,
      endPos,
      at: (t) => {
        const u = (t - o.time) / o.slideDuration;
        const idx = Math.min(o.slides - 1, Math.max(0, Math.floor(u)));
        const frac = Math.min(1, Math.max(0, u - idx));
        return o.path.positionAt(idx % 2 === 0 ? frac : 1 - frac);
      },
      keyDown: (t) => t >= o.time - 5 && t <= o.endTime,
    };
  }
  const spinDuration = Math.max(1, o.endTime - o.time);
  return {
    start: o.time,
    end: o.endTime,
    startPos: { x: CENTER.x + 60, y: CENTER.y },
    endPos: { x: CENTER.x + 60 * Math.cos(spinDuration * 0.02), y: CENTER.y + 60 * Math.sin(spinDuration * 0.02) },
    at: (t) => {
      const a = (t - o.time) * 0.02; // ~20 rad/s
      return { x: CENTER.x + 60 * Math.cos(a), y: CENTER.y + 60 * Math.sin(a) };
    },
    keyDown: (t) => t >= o.time && t <= o.endTime,
  };
}

/**
 * Replay sintético que toca el mapa perfecto. Sirve para probar el playback
 * sin necesitar replays reales; NO es un replay de osu!droid.
 */
export function generateAutoplay(map: Beatmap): Replay {
  const anchors = map.hitObjects.map(anchorFor);
  const frames: ReplayFrame[] = [];
  if (anchors.length === 0) return { frames: [{ time: 0, x: CENTER.x, y: CENTER.y, keys: 0 }] };

  const t0 = anchors[0]!.start - 1000;
  const t1 = anchors[anchors.length - 1]!.end + 1000;
  let i = 0;
  for (let t = t0; t <= t1; t += STEP_MS) {
    while (i < anchors.length - 1 && t > anchors[i]!.end && t >= anchors[i + 1]!.start) i++;
    let pos: Vec2;
    const cur = anchors[i]!;
    const next = anchors[i + 1];
    if (t < cur.start) {
      const prev = anchors[i - 1];
      const from = prev ? prev.endPos : CENTER;
      const fromT = prev ? prev.end : t0;
      pos = lerp(from, cur.startPos, smoothstep((t - fromT) / Math.max(1, cur.start - fromT)));
    } else if (t <= cur.end) {
      pos = cur.at(t);
    } else if (next) {
      pos = lerp(cur.endPos, next.startPos, smoothstep((t - cur.end) / Math.max(1, next.start - cur.end)));
    } else {
      pos = cur.endPos;
    }
    const down = anchors.some((a, idx) => Math.abs(idx - i) <= 1 && a.keyDown(t));
    frames.push({ time: t, x: pos.x, y: pos.y, keys: down ? 1 : 0 });
  }
  return { frames };
}

function lerp(a: Vec2, b: Vec2, f: number): Vec2 {
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}
