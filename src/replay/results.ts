/**
 * Datos de la pantalla de resultados. Los contadores y el combo máximo son los que el juego guardó en el replay; la
 * puntuación con mods, el dpp y las estadísticas de sliders y error salen del modelo nativo (`gameplayStats`).
 * La nota es `StatisticV2.getMark()` de osu!droid.
 */
import type { Beatmap, Slider } from '../beatmap/types';
import type { Mod, OdrReplay } from './odr';
import type { StatTimeline } from './gameplayStats';
import type { PpTimeline } from './ppTimeline';

export type Mark = 'XH' | 'X' | 'SH' | 'S' | 'A' | 'B' | 'C' | 'D';

export interface HitCounts { h300k: number; h300: number; h100k: number; h100: number; h50: number; misses: number }

export interface ResultsData extends HitCounts {
  score: number;
  maxCombo: number;
  accuracy: number;
  mark: Mark;
  /** `StatisticV2.isPerfect()`: precisión del 100 %. */
  perfect: boolean;
  pp: number | null;
  mods: string[];
  title: string;
  mapper: string;
  player: string;
  /** Fecha de la jugada en UTC (como danser por defecto); vacío si el replay no la guarda. */
  playedAt: string;
  rate: number;
  unstableRate: number;
  /** Media de los golpes adelantados (≤ 0) y atrasados (≥ 0), en ms. */
  earlyError: number;
  lateError: number;
  sliderTicks: [hit: number, total: number];
  sliderRepeats: [hit: number, total: number];
  sliderEnds: [hit: number, total: number];
  /** Vida tras cada objeto, con un máximo de 100 puntos (como el panel de danser). */
  hpGraph: { time: number; hp: number }[];
}

/** `StatisticV2.getMark()`, con la aritmética `float` del cliente. */
export function markOf(c: HitCounts, mods: readonly Mod[]): Mark {
  const hidden = mods.some((m) => m.acronym === 'HD' || m.acronym === 'FL');
  const total = c.h300 + c.h100 + c.h50 + c.misses;
  if (c.h100 === 0 && c.h50 === 0 && c.misses === 0) return hidden ? 'XH' : 'X';
  const great = Math.fround(c.h300 / total);
  const meh = Math.fround(c.h50 / total);
  const over = (limit: number): boolean => great > Math.fround(limit);
  if (over(0.9) && c.misses === 0 && meh < Math.fround(0.01)) return hidden ? 'SH' : 'S';
  if ((over(0.8) && c.misses === 0) || over(0.9)) return 'A';
  if ((over(0.7) && c.misses === 0) || over(0.8)) return 'B';
  return over(0.6) ? 'C' : 'D';
}

/** Quita puntos de dos en dos desde el final hasta que queden 100 o menos (`NewRankingPanel` de danser). */
export function thinGraph<T>(points: readonly T[], max = 100): T[] {
  let out = [...points];
  while (out.length > max) {
    const last = out.length - 1;
    out = out.filter((_, i) => (last - i) % 2 === 1);
  }
  return out;
}

const two = (n: number): string => String(n).padStart(2, '0');

export function formatPlayedAt(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())} UTC`;
}

export function buildResults(
  map: Beatmap, replay: OdrReplay, mods: Mod[], rate: number, stats: StatTimeline, pp: PpTimeline | null,
): ResultsData {
  const s = replay.stats;
  const counts: HitCounts = { h300k: s.h300k, h300: s.h300, h100k: s.h100k, h100: s.h100, h50: s.h50, misses: s.misses };
  const total = counts.h300 + counts.h100 + counts.h50 + counts.misses;
  const accuracy = total > 0 ? (6 * counts.h300 + 2 * counts.h100 + counts.h50) / (6 * total) : 1;
  const sliders = map.hitObjects.filter((o): o is Slider => o.kind === 'slider');
  const sum = (f: (s: Slider) => number): number => sliders.reduce((n, o) => n + f(o), 0);
  const { final } = stats;
  return {
    ...counts,
    score: final.score,
    maxCombo: s.maxCombo,
    accuracy,
    mark: markOf(counts, mods),
    perfect: accuracy === 1,
    pp: pp?.final ?? null,
    mods: mods.map((m) => m.acronym).filter((a) => a !== 'RV6'),
    title: `${map.artist} - ${map.title} [${map.version}]`,
    mapper: `Beatmap by ${map.creator}`,
    player: replay.playerName,
    playedAt: formatPlayedAt(s.time),
    rate,
    unstableRate: final.unstableRate,
    earlyError: final.earlyError,
    lateError: final.lateError,
    sliderTicks: [final.sliderTickHits, sum((o) => o.tickTimes.length)],
    sliderRepeats: [final.sliderRepeatHits, sum((o) => o.repeatTimes.length)],
    sliderEnds: [final.sliderEndHits, sliders.length],
    hpGraph: thinGraph(stats.noteHits),
  };
}
