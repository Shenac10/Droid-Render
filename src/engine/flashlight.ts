// Flashlight como en osu!droid (FlashLightEntity, MainFlashLightSprite y GameScene):
// UNA sola luz, que sigue al «cursor principal» con retraso, aunque haya varios dedos.
import type { FingerEvent } from '../replay/types';

/** Radio del hueco en px de pantalla (1280×720) a tamaño base: flashlight_cursor.png (44 px) × escala 6. */
export const FL_RADIUS = 264;
const STEP_MS = 1000 / 60;
const AREA_FADE_MS = 800;

export interface Point { x: number; y: number }
export interface Hit extends Point { time: number }

/**
 * Recorrido de la luz. El cursor principal es el último en pulsar mientras siga apoyado; cada juicio de
 * círculo o slider lo pasa al dedo más cercano al objeto. `hits` va ordenado por tiempo.
 */
export function flashlightPath(fingers: readonly (readonly FingerEvent[])[], hits: readonly Hit[], followDelay: number): (t: number) => Point {
  const start = Math.min(...fingers.map((f) => f[0]?.time ?? Infinity));
  if (!Number.isFinite(start)) return () => ({ x: 256, y: 192 });
  const end = Math.max(...fingers.map((f) => f[f.length - 1]?.time ?? start));
  const state = fingers.map(() => ({ next: 0, down: false, downAt: -Infinity, pos: null as Point | null }));
  const count = Math.ceil((end - start) / STEP_MS) + 60;
  const path = new Float32Array(count * 2);
  let main = -1, hit = 0, x = 256, y = 192;
  let target: Point = { x, y };
  // Interpolation.floatAt(min(dt, delay), actual, destino, 0, delay, Easing.Out)
  const u = followDelay > 0 ? Math.min(1, STEP_MS / 1000 / followDelay) : 1;
  const k = u * (2 - u);

  for (let i = 0; i < count; i++) {
    const t = start + i * STEP_MS;
    fingers.forEach((events, id) => {
      const s = state[id]!;
      while (s.next < events.length && events[s.next]!.time <= t) {
        const e = events[s.next++]!;
        s.down = e.type !== 'up';
        if (e.type === 'down') s.downAt = e.time;
        if (e.type !== 'up') s.pos = { x: e.x, y: e.y };
      }
      const a = events[s.next - 1], b = events[s.next];
      if (s.down && a && b?.type === 'move' && b.time > a.time) {
        const f = (t - a.time) / (b.time - a.time);
        s.pos = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
      }
    });

    if (main >= 0 && !state[main]!.down) main = -1;
    if (main < 0) {
      let latest = -Infinity;
      state.forEach((s, id) => { if (s.downAt > latest) { latest = s.downAt; main = id; } });
    }
    if (main >= 0) target = state[main]!.pos ?? target;

    while (hit < hits.length && hits[hit]!.time <= t) {
      const h = hits[hit++]!;
      let best = Infinity;
      state.forEach((s, id) => {
        if (!s.pos) return;
        const d = (s.pos.x - h.x) ** 2 + (s.pos.y - h.y) ** 2;
        if (d < best) { best = d; main = id; }
      });
      if (main >= 0) target = state[main]!.pos ?? target;
    }

    x += (target.x - x) * k;
    y += (target.y - y) * k;
    path[i * 2] = x;
    path[i * 2 + 1] = y;
  }

  return (t) => {
    const f = Math.max(0, Math.min(count - 1, (t - start) / STEP_MS));
    const i = Math.floor(f), j = Math.min(count - 1, i + 1), r = f - i;
    return {
      x: path[i * 2]! + (path[j * 2]! - path[i * 2]!) * r,
      y: path[i * 2 + 1]! + (path[j * 2 + 1]! - path[i * 2 + 1]!) * r,
    };
  };
}

/**
 * Escala del hueco respecto al tamaño base: −10 % a los 100 y 200 de combo, y ×1,5 en los descansos
 * y al acabar el mapa, con 0,8 s de transición.
 */
export function flashlightScale(
  t: number, combo: number, breaks: readonly { start: number; end: number }[], lastObjectEnd: number,
  size: number, comboBased: boolean,
): number {
  const base = comboBased ? 1 - 0.1 * Math.min(2, Math.floor(combo / 100)) : 1;
  const mix = (from: number, to: number, since: number) => from + (to - from) * Math.min(1, since / AREA_FADE_MS);
  if (t >= lastObjectEnd) return mix(base, 1.5, t - lastObjectEnd) * size;
  for (const b of breaks) {
    if (t >= b.start && t <= b.end) return mix(base, 1.5, t - b.start) * size;
    if (t > b.end && t - b.end < AREA_FADE_MS) return mix(1.5, base, t - b.end) * size;
  }
  return base * size;
}
