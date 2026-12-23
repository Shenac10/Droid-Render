/** Animaciones de `GameScene.createHitEffect` y `applyBurstEffect` de osu!droid. Tiempos en ms. */
export const BURST_MS = 240;
export const JUDGEMENT_LIFETIME_MS = 1220; // entrada 120 + espera 500 + salida 600

const clamp = (v: number): number => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, p: number): number => a + (b - a) * clamp(p);

export function burstTransform(age: number): { scale: number; alpha: number } {
  const p = clamp(age / BURST_MS);
  return { scale: 1 + 0.4 * (1 - (1 - p) ** 2), alpha: 1 - p };
}

/** `spin` ∈ [-1, 1] sustituye al giro aleatorio de ±8,6° del miss (determinista para el vídeo). */
export function judgementTransform(age: number, miss: boolean, animated: boolean, spin = 0): { scale: number; alpha: number; y: number; rotation: number } {
  const alpha = age < 120 ? clamp(age / 120) : 1 - clamp((age - 620) / 600);
  if (animated) return { scale: 1, alpha, y: 0, rotation: 0 };
  if (miss) {
    const r = (spin * 8.6 * Math.PI) / 180;
    return {
      scale: lerp(1.6, 1, (age / 100) ** 2), alpha,
      y: lerp(-5, 80, clamp(age / 1100) ** 2),
      rotation: age < 120 ? lerp(0, r, age / 120) : lerp(r, 2 * r, clamp((age - 120) / 980) ** 2),
    };
  }
  const scale = age < 96 ? lerp(0.6, 1.1, age / 96) : age < 120 ? 1.1 : age < 144 ? lerp(1.1, 0.9, (age - 120) / 24) : lerp(0.95, 1, (age - 144) / 24);
  return { scale, alpha, y: 0, rotation: 0 };
}
