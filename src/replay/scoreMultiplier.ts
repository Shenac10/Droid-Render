import type { Difficulty } from '../beatmap/types';
import type { Mod } from './odr';

/** Port de `com.osudroid.scoring.ScoreMultiplierCalculator` (puntuación actual de osu!droid). */
const RATE_MODS = new Set(['DT', 'NC', 'HT', 'DC', 'CS']);

const halfTime = (r: number): number => Math.max(0.1, r * 1.5 - 0.5);
const doubleTime = (r: number): number => 1 + (r - 1) * 0.46;

function num(m: Mod | undefined, keys: string[]): number | undefined {
  for (const k of keys) {
    const v = m?.settings?.[k];
    if (typeof v === 'number') return v;
  }
  return undefined;
}

/**
 * @param base dificultad del beatmap ANTES de los mods.
 * @param appliedOd OD tras aplicar mods (solo lo usa PR).
 * @param rate velocidad combinada de los mods de ritmo.
 */
export function modScoreMultiplier(mods: Mod[], base: Difficulty, appliedOd: number, rate: number): number {
  const by = new Map(mods.map((m) => [m.acronym, m] as const));
  const has = (a: string): boolean => by.has(a);
  let r = 1;

  if (has('EZ')) r *= 0.8;
  if (has('NF')) r *= 0.5;
  if (has('RE')) r *= 0.3;
  if (has('HR')) r *= 1.04;
  if (has('PR')) r *= 1.02 + 0.08 * (appliedOd / 10) ** 2;
  if (has('HD')) r *= by.get('HD')?.settings?.onlyFadeApproachCircles === true ? 1.03 : 1.06;
  if (has('TC')) r *= 1.03;
  if (has('FL')) {
    const fl = by.get('FL');
    const size = num(fl, ['sizeMultiplier']) ?? 1;
    const comboBased = fl?.settings?.comboBasedSize !== false;
    const value = Math.min(1.2, Math.max(1.02, 1.2 - 0.2 * (size - 1)));
    const flMul = comboBased ? value : 1 + (value - 1) / 5;
    r *= has('FF') ? 1 + (flMul - 1) / 2 : flMul;
  }
  if (has('DA')) {
    const da = by.get('DA');
    const cs = num(da, ['cs', 'circleSize', 'circle_size']);
    const od = num(da, ['od', 'overallDifficulty', 'overall_difficulty']);
    if (cs !== undefined) {
      const d = cs - base.cs;
      r *= d >= 0 ? 1 + 0.0075 * d ** 1.5 : 2 / (1 + Math.exp(-0.5 * d));
    }
    if (od !== undefined) {
      const d = od - base.od;
      r *= d >= 0 ? 1 + 0.005 * d ** 1.3 : 2 / (1 + Math.exp(-0.25 * d));
    }
  }
  if (mods.some((m) => RATE_MODS.has(m.acronym))) r *= rate < 1 ? halfTime(rate) : doubleTime(rate);
  if (has('RX')) r *= 1e-3;
  if (has('AP')) r *= 1e-3;
  if (has('RD')) r *= 0.7;
  if (has('AD')) r *= 0.7;
  if (has('SY')) r *= 0.99;
  return r;
}
