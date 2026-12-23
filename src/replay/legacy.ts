/**
 * Compatibilidad con replays antiguos de osu!droid. Todo sale del cliente oficial (`osudroid/osu-droid` `2a26160`):
 * `Replay.load`, `LegacyModConverter.kt`, `ModReplayV6.kt`, `Utils.realToTrackCoords` y `GameScene`.
 */
import type { Mod } from './odr';

const GAME_MODS: Record<string, string> = {
  MOD_NOFAIL: 'NF', MOD_AUTO: 'AT', MOD_EASY: 'EZ', MOD_HARDROCK: 'HR', MOD_HIDDEN: 'HD', MOD_TRACEABLE: 'TC', MOD_RELAX: 'RX',
  MOD_AUTOPILOT: 'AP', MOD_DOUBLETIME: 'DT', MOD_NIGHTCORE: 'NC', MOD_HALFTIME: 'HT', MOD_SUDDENDEATH: 'SD', MOD_PERFECT: 'PF',
  MOD_FLASHLIGHT: 'FL', MOD_PRECISE: 'PR', MOD_SMALLCIRCLE: 'SC', MOD_REALLYEASY: 'RE', MOD_SCOREV2: 'V2',
};

/** `LegacyModConverter.convert(EnumSet<GameMod>, extraModString)` + `ModReplayV6`. */
export function convertLegacyMods(gameMods: readonly string[], extra: string): Mod[] {
  const mods: Mod[] = gameMods.map((name) => {
    const acronym = GAME_MODS[name];
    if (!acronym) throw new Error(`Mod antiguo desconocido: ${name}`);
    return { acronym };
  });
  const num = (s: string): number => Number(s.replace(',', '.'));
  const da: Record<string, number> = {};
  for (const s of extra.split('|')) {
    const stat = /^(CS|AR|OD|HP)(.+)$/.exec(s);
    if (s.startsWith('x') && s.length === 5) mods.push({ acronym: 'CS', settings: { rateMultiplier: num(s.slice(1)) } });
    else if (stat && Number.isFinite(num(stat[2]!))) da[stat[1]!.toLowerCase()] = num(stat[2]!);
    else if (s.startsWith('FLD') && Number.isFinite(num(s.slice(3)))) {
      let fl = mods.find((m) => m.acronym === 'FL');
      if (!fl) mods.push((fl = { acronym: 'FL' }));
      fl.settings = { ...fl.settings, areaFollowDelay: num(s.slice(3)) };
    }
  }
  if (Object.keys(da).length > 0) mods.push({ acronym: 'DA', settings: da });
  mods.push({ acronym: 'RV6' });
  return mods;
}

/** Replays 1 y 2: coordenadas de pantalla sobre el lienzo antiguo de 1024×600 con un playfield de 820×570. */
export function oldScreenToTrack(x: number, y: number): { x: number; y: number } {
  return { x: ((x - (1024 - 820) / 2) * 512) / 820, y: ((y - (600 - 570) / 2) * 384) / 570 };
}

/**
 * ¿Se golpeó la cabeza del slider? (`GameScene`, reconstrucción del slider). Antes de la versión 8 el margen tardío
 * acababa como mucho con el slider; antes de la 6, una cabeza sin golpear podía no existir.
 */
export function sliderHeadHit(version: number, accuracyMs: number, meh: number, duration: number): boolean {
  if (version >= 6 || meh <= duration) return -meh <= accuracyMs && accuracyMs <= (version <= 7 ? Math.min(meh, duration) : meh);
  return accuracyMs <= duration;
}
