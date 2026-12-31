import type { Beatmap, Difficulty, HitObject } from '../beatmap/types';
import { SliderPath } from '../beatmap/slider';
import { droidHitWindows, type HitWindows } from './hitwindow';
import { replayRate, type Mod } from './odr';

/**
 * Efectos de los mods de osu!droid sobre la reproducción. Fórmulas tomadas de
 * osu-droid-module (Rian8337): MapStats (modo droid), CircleSizeCalculator, ModHidden.
 * Los mods sin efecto visual (NF, SD, PF, V2, TD, AT, AP, RX...) se aceptan y se listan.
 */
export interface ModEffects {
  /** Velocidad total (DT/NC 1.5, HT 0.75, velocidad personalizada). */
  rate: number;
  hidden: boolean;
  flashlight: boolean;
  /** Ajustes de ModFlashlight (valores por defecto de osu!droid). */
  flashlightSettings: { followDelay: number; size: number; comboBased: boolean };
  /** HR: el beatmap se voltea verticalmente (y -> 384 - y). */
  flip: boolean;
  precise: boolean;
  /** Radio del círculo en osu!pixels (escala de droid, con EZ/HR/RE/SC). */
  radius: number;
  /** Tiempo de aparición en ms de beatmap (no depende de la velocidad). */
  preempt: number;
  /** Tiempo de fade-in del objeto (HitObject.timeFadeIn). */
  fadeIn: number;
  /** Relación para la escala inicial del approach circle del cliente nativo. */
  approachScaleRatio: number;
  /** AR efectivo en tiempo de beatmap. */
  ar: number;
  /** OD tras mods (sin tocar por la velocidad). */
  od: number;
  /** HP (drenaje) tras mods: HR ×1.4, EZ ×0.5, máx. 10. */
  hp: number;
  windows: HitWindows;
  /** Acrónimos con efecto aplicado. */
  applied: string[];
  /** Acrónimos sin efecto visual o desconocidos. */
  ignored: string[];
}

const AR0_MS = 1800;
const AR5_MS = 1200;
const AR10_MS = 450;

function arToMs(ar: number): number {
  return ar < 5 ? AR0_MS - ((AR0_MS - AR5_MS) / 5) * ar : AR5_MS - ((AR5_MS - AR10_MS) / 5) * (ar - 5);
}

/** `CircleSizeCalculator.DROID_STANDARD_CS_OFFSET` y el ajuste «gamefield redondeado» de osu!droid. */
const DROID_STANDARD_CS_OFFSET = 6.855634;
const BROKEN_GAMEFIELD_ROUNDING_ALLOWANCE = 1.00041;
/** Radio base de un objeto (`HitObject.OBJECT_RADIUS`). */
export const OBJECT_RADIUS = 64;

/** `CircleSizeCalculator.droidCSToDroidScale`: escala de gameplay en osu!pixels (replays de versión 7 en adelante). */
export function droidScale(cs: number): number {
  return Math.max(1e-3, ((1 - (0.7 * (cs - DROID_STANDARD_CS_OFFSET - 5)) / 5) / 2) * BROKEN_GAMEFIELD_ROUNDING_ALLOWANCE);
}

/**
 * Radio de gameplay (osu!pixels) de osu!droid: `OBJECT_RADIUS · gameplayScale`. HR multiplica el CS por 1,3 (tope 10),
 * EZ y RE por 0,5 y SC suma 4 (`ModHardRock/ModEasy/ModReallyEasy/ModSmallCircle`). A pantalla mide
 * `radio · altoPantalla / 480` (`HitObject.screenSpaceGameplayScale`). Es solo la versión de respaldo: `officialLayout`
 * toma el valor de la librería oficial cuando está disponible.
 */
export function droidRadius(cs: number, has: (a: string) => boolean): number {
  let c = cs;
  if (has('HR')) c = Math.min(c * 1.3, 10);
  else if (has('EZ')) c *= 0.5;
  if (has('RE')) c *= 0.5;
  if (has('SC')) c += 4;
  return OBJECT_RADIUS * droidScale(c);
}

const VISUAL_NONE = new Set(['NF', 'SD', 'PF', 'V2', 'TD', 'AT', 'AP', 'RX', 'SO']);

/** Lee ajustes forzados (mod DA); los nombres de claves no están verificados con un replay real. */
function forced(mods: Mod[], names: string[]): number | undefined {
  for (const m of mods) {
    if (m.acronym !== 'DA' || !m.settings) continue;
    for (const n of names) {
      const v = m.settings[n];
      if (typeof v === 'number') return v;
    }
  }
  return undefined;
}

function flashlightSettings(fl: Mod | undefined): ModEffects['flashlightSettings'] {
  const num = (key: string, fallback: number): number => {
    const v = fl?.settings?.[key];
    return typeof v === 'number' ? v : fallback;
  };
  return { followDelay: num('areaFollowDelay', 0.12), size: num('sizeMultiplier', 1), comboBased: fl?.settings?.comboBasedSize !== false };
}

export function computeModEffects(diff: Difficulty, mods: Mod[]): ModEffects {
  const has = (a: string): boolean => mods.some((m) => m.acronym === a);
  const rate = replayRate(mods);
  const statMult = (has('HR') ? 1.4 : 1) * (has('EZ') ? 0.5 : 1);
  const re = has('RE');

  const cs = forced(mods, ['cs', 'circleSize', 'circle_size']) ?? diff.cs;
  let od = (forced(mods, ['od', 'overallDifficulty', 'overall_difficulty']) ?? diff.od) * statMult;
  if (re) od /= 2;
  od = Math.min(od, 10);

  let ar = forced(mods, ['ar', 'approachRate', 'approach_rate']);
  const arForced = ar !== undefined;
  ar ??= diff.ar;
  if (!arForced) {
    // ModHardRock aplica AR × 1,4 con tope 10; ModEasy aplica AR × 0,5.
    if (has('HR')) ar = Math.min(ar * 1.4, 10);
    else if (has('EZ')) ar *= 0.5;
  }
  if (!arForced && re) {
    if (has('EZ')) {
      ar *= 2;
      ar -= 0.5;
    }
    ar -= 0.5;
    ar -= rate - 1;
  }
  // osu-droid-module usa difficultyRangeInt() para timePreempt, pero GameScene calcula
  // originalTimePreempt con difficultyRange() sin truncar. No se limita AR a 0..10:
  // los ajustes de dificultad del cliente pueden extender el rango por encima de AR10.
  const rawPreempt = arToMs(ar);
  const preempt = Math.trunc(rawPreempt);
  const fadeIn = 400 * Math.min(1, preempt / AR10_MS);
  const approachScaleRatio = rawPreempt > 0 ? preempt / rawPreempt : 1;

  const precise = has('PR');
  const applied: string[] = [];
  const ignored: string[] = [];
  const EFFECT = new Set(['HR', 'EZ', 'HD', 'FL', 'PR', 'RE', 'SC', 'DT', 'NC', 'HT', 'DC', 'CS', 'DA']);
  for (const m of mods) {
    if (m.acronym === 'RV6') continue; // mod de sistema: apilado y escala antiguos
    if (EFFECT.has(m.acronym)) applied.push(m.acronym);
    else ignored.push(m.acronym);
  }
  void VISUAL_NONE;

  return {
    rate,
    hidden: has('HD'),
    flashlight: has('FL'),
    flashlightSettings: flashlightSettings(mods.find((m) => m.acronym === 'FL')),
    flip: has('HR'),
    precise,
    radius: droidRadius(cs, has),
    preempt,
    fadeIn,
    approachScaleRatio,
    ar,
    od,
    hp: Math.min(10, diff.hp * statMult),
    windows: droidHitWindows(od, precise),
    applied,
    ignored,
  };
}

/** Devuelve el beatmap tal como se juega con los mods (HR voltea verticalmente objetos y sliders). */
export function applyModsToMap(map: Beatmap, fx: ModEffects): Beatmap {
  if (!fx.flip) return map;
  const flipY = (y: number): number => 384 - y;
  const hitObjects: HitObject[] = map.hitObjects.map((o) => {
    const pos = { x: o.pos.x, y: flipY(o.pos.y) };
    if (o.kind !== 'slider') return { ...o, pos };
    return { ...o, pos, path: new SliderPath(o.path.points.map((p) => ({ x: p.x, y: flipY(p.y) }))) };
  });
  return { ...map, hitObjects };
}

/** Opacidad de un objeto con HD antes de su hit: aparece en 0.4·preempt y se desvanece en 0.3·preempt. */
export function hiddenAlpha(t: number, objectTime: number, preempt: number): number {
  const start = objectTime - preempt;
  const fadeIn = 0.4 * preempt;
  const fadeOut = 0.3 * preempt;
  const a = Math.min(1, Math.max(0, (t - start) / fadeIn));
  const b = 1 - Math.min(1, Math.max(0, (t - (start + fadeIn)) / fadeOut));
  return a * b;
}
