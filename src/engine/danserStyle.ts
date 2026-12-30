/**
 * Curvas y tiempos de animación de danser-go (Wieku), https://github.com/Wieku/danser-go — GPL-3.0.
 * Fuentes: beatmap/objects/{circle,slider}.go, overlays/play/hitresults.go, containers/objects.go.
 */
const clamp = (v: number): number => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, p: number): number => a + (b - a) * clamp(p);
const outQuad = (p: number): number => 1 - (1 - clamp(p)) ** 2;
const inQuad = (p: number): number => clamp(p) ** 2;
const span = (t: number, from: number, to: number): number => (to <= from ? (t >= to ? 1 : 0) : clamp((t - from) / (to - from)));

export const HIT_FADE_OUT = 240;

export interface CircleState { alpha: number; scale: number; numberAlpha: number; approachAlpha: number; approachScale: number }

export function danserCircle(t: number, o: {
  time: number; preempt: number; fadeIn: number; hidden: boolean;
  judge: { time: number; hit: boolean; missFadeFrom?: number } | null;
}): CircleState {
  const start = o.time - o.preempt;
  const approachScale = lerp(4, 1, span(t, start, o.time));
  const base = o.hidden
    ? (t < start + o.preempt * 0.4 ? span(t, start, start + o.preempt * 0.4) : 1 - span(t, start + o.preempt * 0.4, start + o.preempt * 0.7))
    : span(t, start, start + o.fadeIn);
  const approachAlpha = o.hidden ? 0 : 0.9 * span(t, start, Math.min(o.time, start + o.fadeIn * 2));
  const judge = o.judge;
  if (judge && t >= judge.time) {
    const age = t - judge.time;
    if (judge.hit && !o.hidden) {
      const p = span(age, 0, HIT_FADE_OUT);
      return { alpha: 1 - p, scale: lerp(1, 1.4, outQuad(p)), numberAlpha: 1 - span(age, 0, 60), approachAlpha: 0, approachScale };
    }
    const from = judge.missFadeFrom !== undefined && judge.time > judge.missFadeFrom
      ? 1 - span(judge.time, judge.missFadeFrom, judge.time) : 1;
    const alpha = Math.min(base, from) * (1 - outQuad(age / 60));
    return { alpha, scale: 1, numberAlpha: 1, approachAlpha: 0, approachScale };
  }
  const late = judge && !judge.hit && judge.missFadeFrom !== undefined ? 1 - span(t, judge.missFadeFrom, judge.time) : 1;
  return { alpha: base * late, scale: 1, numberAlpha: 1, approachAlpha: t > o.time ? 0 : approachAlpha, approachScale };
}

/** Flecha de reversa: 1,3 → 1 lineal en bucles de 300 ms. */
export function danserArrowScale(age: number): number {
  return 1.3 - 0.3 * (((age % 300) + 300) % 300) / 300;
}

/** Follow circle: entrada, pulso en cada tick/repetición y salida de 200 ms. */
export function danserFollow(t: number, start: number, end: number, points: readonly number[]): { alpha: number; scale: number } {
  if (t > end) {
    const p = span(t, end, end + 200);
    return { alpha: 1 - inQuad(p), scale: lerp(1, 0.8, outQuad(p)) };
  }
  const fadeInEnd = Math.min(start + 180, end);
  const alpha = span(t, start, Math.min(start + 60, end));
  if (t < fadeInEnd) return { alpha, scale: lerp(0.5, 1, outQuad(span(t, start, fadeInEnd))) };
  let scale = 1;
  for (const point of points) if (t >= point && t < point + 200) scale = lerp(1.1, 1, (t - point) / 200);
  return { alpha, scale };
}

export function danserJudgement(age: number, miss: boolean, animated: boolean, spin = 0): { scale: number; alpha: number; y: number; rotation: number } {
  const alpha = age < 120 ? clamp(age / 120) : 1 - span(age, 500, 1100);
  if (animated) return { scale: 1, alpha, y: 0, rotation: 0 };
  const scale = age < 96 ? lerp(0.6, 1.1, age / 96) : age < 120 ? 1.1 : age < 144 ? lerp(1.1, 0.9, (age - 120) / 24) : age < 168 ? lerp(0.9, 1, (age - 144) / 24) : 1;
  if (!miss) return { scale, alpha, y: 0, rotation: 0 };
  const r = spin * 0.15;
  return { scale, alpha, y: lerp(-5, 40, age / 1100), rotation: age < 120 ? lerp(0, r, age / 120) : lerp(r, 2 * r, span(age, 120, 1100)) };
}

export interface FollowPoint { x: number; y: number; alpha: number; scale: number; rotation: number; age: number }

/** Puntos de seguimiento entre `from` (fin del objeto anterior) y `to` (inicio del siguiente). */
export function danserFollowPoints(
  t: number, from: { x: number; y: number; time: number }, to: { x: number; y: number; time: number }, fadeIn: number,
): FollowPoint[] {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy);
  const out: FollowPoint[] = [];
  for (let d = Math.max(48, distance - 5000); d < distance - 32; d += 32) {
    const f = d / distance;
    const end = from.time + f * (to.time - from.time);
    const start = end - 800;
    if (t < start || t >= end + fadeIn) continue;
    const move = outQuad(span(t, start, start + fadeIn));
    out.push({
      x: from.x + dx * lerp(f - 0.1, f, move), y: from.y + dy * lerp(f - 0.1, f, move),
      alpha: t < end ? span(t, start, start + fadeIn) : 1 - span(t, end, end + fadeIn),
      scale: lerp(1.5, 1, move), rotation: Math.atan2(dy, dx), age: t - start,
    });
  }
  return out;
}
