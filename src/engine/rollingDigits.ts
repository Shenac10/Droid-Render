/**
 * Dígitos que ruedan: solo se mueve el que cambia. Duración (200 ms) y curva (`ease` de CSS) como los
 * contadores Odometer que usan los overlays de tosu (github.com/tosuapp/counters).
 */
export const ROLL_MS = 200;

/** `cubic-bezier(.25, .1, .25, 1)`, la curva `ease` de CSS. */
export function ease(p: number): number {
  const at = (a: number, b: number, u: number): number => 3 * a * u * (1 - u) ** 2 + 3 * b * u ** 2 * (1 - u) + u ** 3;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (at(0.25, 0.25, mid) < p) lo = mid; else hi = mid;
  }
  return at(0.1, 1, (lo + hi) / 2);
}

export interface Transition<T> { value: T; prev: T; p: number }

/** Último cambio de `f` dentro de los `d` ms anteriores a `t` (función pura: sirve al render offline). */
export function transition<T>(f: (t: number) => T, t: number, d = ROLL_MS): Transition<T> {
  const value = f(t);
  let lo = t - d;
  if (f(lo) === value) return { value, prev: value, p: 1 };
  let hi = t;
  for (let i = 0; i < 9; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) === value) hi = mid; else lo = mid;
  }
  return { value, prev: f(lo), p: Math.max(0, Math.min(1, (t - hi) / d)) };
}

/** 417 · 2.8K · 58.5K · 125K · 10.1M */
export function shortScore(score: number): string {
  if (score >= 1e6) return `${(Math.floor(score / 1e5) / 10).toFixed(1)}M`;
  if (score >= 1e5) return `${Math.floor(score / 1e3)}K`;
  if (score >= 1e3) return `${(Math.floor(score / 100) / 10).toFixed(1)}K`;
  return String(Math.floor(score));
}
