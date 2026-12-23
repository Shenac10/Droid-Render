/**
 * Section-pass / Section-fail de `BreakAnimator` (osu!droid): en descansos de más de 3 s, se decide con la vida al
 * empezar el descanso (> 50 % = pass) y aparece en `(duración − 1 s) / 2`, con su sonido y un parpadeo.
 */
export interface SectionResult { at: number; pass: boolean }

export const SECTION_RESULT_MS = 1297.5;

export function sectionResults(breaks: readonly { start: number; end: number }[], hpAt: (time: number) => number): SectionResult[] {
  return breaks.filter((b) => b.end - b.start > 3000)
    .map((b) => ({ at: b.start + (b.end - b.start - 1000) / 2, pass: hpAt(b.start) > 0.5 }));
}

/** Opacidad `age` ms después de aparecer: 250 fija, fundidos de 25 (fuera, pausa, dentro), 672,5 fija y 300 de salida. */
export function sectionAlpha(age: number): number {
  if (age < 0 || age >= SECTION_RESULT_MS) return 0;
  if (age < 250) return 1;
  if (age < 275) return 1 - (age - 250) / 25;
  if (age < 300) return 0;
  if (age < 325) return (age - 300) / 25;
  if (age < 997.5) return 1;
  return 1 - (age - 997.5) / 300;
}
