import type { Vec2 } from './types';

export type CurveType = 'B' | 'L' | 'P' | 'C';

/** Polilínea muestreada de un slider con búsqueda por longitud de arco. */
export class SliderPath {
  readonly points: Vec2[];
  /** Longitud acumulada en cada punto. cum[0] = 0. */
  readonly cum: number[];
  readonly length: number;

  constructor(points: Vec2[]) {
    this.points = points;
    this.cum = [0];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!;
      const b = points[i]!;
      this.cum.push(this.cum[i - 1]! + Math.hypot(b.x - a.x, b.y - a.y));
    }
    this.length = this.cum[this.cum.length - 1] ?? 0;
  }

  /** progress en [0,1] sobre la longitud total del camino. */
  positionAt(progress: number): Vec2 {
    const pts = this.points;
    if (pts.length === 0) return { x: 0, y: 0 };
    if (pts.length === 1 || this.length === 0) return { ...pts[0]! };
    const d = Math.min(1, Math.max(0, progress)) * this.length;
    let lo = 0;
    let hi = this.cum.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.cum[mid]! <= d) lo = mid;
      else hi = mid;
    }
    const a = pts[lo]!;
    const b = pts[hi]!;
    const segLen = this.cum[hi]! - this.cum[lo]!;
    const f = segLen > 0 ? (d - this.cum[lo]!) / segLen : 0;
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
  }
}

function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function bezierPoint(ctrl: Vec2[], t: number): Vec2 {
  const xs = ctrl.map((p) => p.x);
  const ys = ctrl.map((p) => p.y);
  for (let n = ctrl.length - 1; n > 0; n--) {
    for (let i = 0; i < n; i++) {
      xs[i] = xs[i]! + (xs[i + 1]! - xs[i]!) * t;
      ys[i] = ys[i]! + (ys[i + 1]! - ys[i]!) * t;
    }
  }
  return { x: xs[0]!, y: ys[0]! };
}

function sampleBezier(ctrl: Vec2[]): Vec2[] {
  if (ctrl.length < 2) return ctrl.slice();
  if (ctrl.length === 2) return ctrl.slice();
  let poly = 0;
  for (let i = 1; i < ctrl.length; i++) poly += dist(ctrl[i - 1]!, ctrl[i]!);
  // osu!droid's slider outline is visually continuous at normal render sizes.
  // Sampling every 4 osu!px left visible facets on tight curves after the
  // playfield was scaled to 720p/1080p. Keep the geometric error small while
  // bounding pathological maps with very long control polygons.
  const n = Math.min(1200, Math.max(16, Math.ceil(poly / 1.5)));
  const out: Vec2[] = [];
  for (let i = 0; i <= n; i++) out.push(bezierPoint(ctrl, i / n));
  return out;
}

/** Los puntos duplicados consecutivos parten el slider Bézier en segmentos (anclas rojas). */
function bezierPath(ctrl: Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  let seg: Vec2[] = [];
  const flush = () => {
    if (seg.length === 0) return;
    const sampled = sampleBezier(seg);
    for (const p of sampled) {
      const last = out[out.length - 1];
      if (!last || last.x !== p.x || last.y !== p.y) out.push(p);
    }
    seg = [];
  };
  for (let i = 0; i < ctrl.length; i++) {
    const p = ctrl[i]!;
    seg.push(p);
    const next = ctrl[i + 1];
    if (next && next.x === p.x && next.y === p.y) flush();
  }
  flush();
  return out;
}

function linearPath(ctrl: Vec2[]): Vec2[] {
  return ctrl.slice();
}

function catmullPath(ctrl: Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < ctrl.length - 1; i++) {
    const v1 = ctrl[i > 0 ? i - 1 : i]!;
    const v2 = ctrl[i]!;
    const v3 = ctrl[i + 1]!;
    const v4 = ctrl[i + 2 < ctrl.length ? i + 2 : i + 1]!;
    // Adaptive subdivision avoids coarse corners on long Catmull segments
    // without oversampling short segments.
    const segmentLength = dist(v2, v3);
    const steps = Math.min(240, Math.max(12, Math.ceil(segmentLength / 1.5)));
    for (let c = 0; c <= steps; c++) {
      const t = c / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, cc: number, d: number) =>
        0.5 * (2 * b + (-a + cc) * t + (2 * a - 5 * b + 4 * cc - d) * t2 + (-a + 3 * b - 3 * cc + d) * t3);
      out.push({ x: f(v1.x, v2.x, v3.x, v4.x), y: f(v1.y, v2.y, v3.y, v4.y) });
    }
  }
  return out;
}

function perfectPath(ctrl: Vec2[]): Vec2[] | null {
  if (ctrl.length !== 3) return null;
  const a = ctrl[0]!;
  const b = ctrl[1]!;
  const c = ctrl[2]!;
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-7) return null; // colineales
  const aSq = a.x * a.x + a.y * a.y;
  const bSq = b.x * b.x + b.y * b.y;
  const cSq = c.x * c.x + c.y * c.y;
  const cx = (aSq * (b.y - c.y) + bSq * (c.y - a.y) + cSq * (a.y - b.y)) / d;
  const cy = (aSq * (c.x - b.x) + bSq * (a.x - c.x) + cSq * (b.x - a.x)) / d;
  const r = Math.hypot(a.x - cx, a.y - cy);

  const thetaStart = Math.atan2(a.y - cy, a.x - cx);
  let thetaEnd = Math.atan2(c.y - cy, c.x - cx);
  while (thetaEnd < thetaStart) thetaEnd += 2 * Math.PI;

  let dir = 1;
  let thetaRange = thetaEnd - thetaStart;
  const ortho = { x: c.y - a.y, y: -(c.x - a.x) };
  if (ortho.x * (b.x - a.x) + ortho.y * (b.y - a.y) < 0) {
    dir = -1;
    thetaRange = 2 * Math.PI - thetaRange;
  }

  const n = Math.max(2, Math.ceil(thetaRange * r / 4));
  const out: Vec2[] = [];
  for (let i = 0; i <= n; i++) {
    const th = thetaStart + (dir * (i / n) * thetaRange);
    out.push({ x: cx + r * Math.cos(th), y: cy + r * Math.sin(th) });
  }
  return out;
}

/** Recorta o extiende la polilínea para que mida exactamente pixelLength. */
function fitToLength(pts: Vec2[], pixelLength: number): Vec2[] {
  if (pts.length < 2 || pixelLength <= 0) return pts.slice(0, 1);
  const out: Vec2[] = [pts[0]!];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const seg = dist(a, b);
    if (acc + seg >= pixelLength) {
      const f = seg > 0 ? (pixelLength - acc) / seg : 0;
      out.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
      return out;
    }
    acc += seg;
    out.push(b);
  }
  // más corto que pixelLength: extender en la dirección del último segmento
  if (acc < pixelLength) {
    const a = out[out.length - 2] ?? out[0]!;
    const b = out[out.length - 1]!;
    const seg = dist(a, b);
    const extra = pixelLength - acc;
    if (seg > 0) {
      out.push({ x: b.x + ((b.x - a.x) / seg) * extra, y: b.y + ((b.y - a.y) / seg) * extra });
    }
  }
  return out;
}

/** controlPoints incluye el punto inicial del slider como primer elemento. */
export function buildSliderPath(type: CurveType, controlPoints: Vec2[], pixelLength: number): SliderPath {
  let raw: Vec2[];
  switch (type) {
    case 'L':
      raw = linearPath(controlPoints);
      break;
    case 'C':
      raw = catmullPath(controlPoints);
      break;
    case 'P': {
      raw = perfectPath(controlPoints) ?? bezierPath(controlPoints);
      break;
    }
    default:
      raw = bezierPath(controlPoints);
  }
  return new SliderPath(fitToLength(raw, pixelLength));
}
