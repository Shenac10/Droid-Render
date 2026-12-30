/** Marcador del mapa: primero la API del juego (trae pp, mods y avatar); si no responde, odp.mysterken.com. */
import type { OdrReplay } from './odr';

export interface BoardRow {
  name: string;
  score: number;
  pp?: number;
  /** Precisión en %. */
  accuracy?: number;
  combo?: number;
  grade?: string;
  mods?: string[];
  avatar?: string;
}
export interface OnlineBoard { playerName: string; playerAvatar?: string; rivals: BoardRow[] }
export type OnlineResult = { board: OnlineBoard; note: string } | { board: null; note: string };

const SOURCES = [
  (hash: string) => `https://new.osudroid.moe/api2/game/leaderboard/?hash=${hash}&type=pp`,
  (hash: string) => `https://odp.mysterken.com/api/leaderboard/beatmaps/${hash}?order=score&page=0`,
];

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);

function parseRow(p: Record<string, unknown> | null): BoardRow[] {
  const name = str(p?.username) ?? str(p?.Username);
  const score = num(p?.score) ?? num(p?.MapTotalScore);
  if (!p || name === undefined || score === undefined) return [];
  const row: BoardRow = { name, score };
  const pp = num(p.MapPP) ?? num(p.pp);
  const acc = num(p.MapAccuracy) ?? num(p.accuracy);
  const combo = num(p.MapCombo) ?? num(p.combo);
  const grade = str(p.MapRank) ?? str(p.rank);
  const mods = p.Mods ?? p.mods;
  const uid = num(p.UserId) ?? num(p.Uid) ?? num(p.uid);
  const avatar = str(p.AvatarUrl) ?? (uid ? `https://osudroid.moe/user/avatar/${uid}.png` : undefined);
  if (pp !== undefined) row.pp = pp;
  if (acc !== undefined) row.accuracy = acc <= 1 ? acc * 100 : acc;
  if (combo !== undefined) row.combo = combo;
  if (grade) row.grade = grade;
  if (Array.isArray(mods)) row.mods = mods.flatMap((m: { acronym?: unknown }) => str(m?.acronym) ?? []);
  if (avatar) row.avatar = avatar;
  return [row];
}

/**
 * Filas del mapa sin las del propio jugador (su fila la dibuja el replay, en vivo).
 * No hace falta que el replay figure en el marcador.
 */
export function matchBoard(data: unknown, playerName: string): OnlineBoard | null {
  // osudroid-hub devuelve una lista {username, score}; la API del juego, {Top50Plays: [{Username, MapTotalScore}]}.
  const plays = Array.isArray(data) ? data : (data as { Top50Plays?: unknown } | null)?.Top50Plays;
  if (!Array.isArray(plays)) return null;
  const rows = plays.flatMap(parseRow);
  if (!rows.length) return null;
  const name = playerName.trim().toLowerCase();
  const isMe = (r: BoardRow): boolean => r.name.trim().toLowerCase() === name;
  const avatar = rows.find(isMe)?.avatar;
  return { playerName, ...(avatar ? { playerAvatar: avatar } : {}), rivals: rows.filter((r) => !isMe(r)) };
}

export async function loadOnlineBoard(replay: Pick<OdrReplay, 'beatmapMD5' | 'playerName'>, fetcher: typeof fetch = fetch): Promise<OnlineResult> {
  let failure = '';
  let answered = false;
  for (const url of SOURCES) {
    try {
      const res = await fetcher(url(encodeURIComponent(replay.beatmapMD5)), { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const board = matchBoard(await res.json(), replay.playerName);
      answered = true;
      if (board) return { board, note: `marcador del mapa: ${board.rivals.length} rivales` };
    } catch (e) {
      failure = e instanceof Error ? e.message : String(e);
    }
  }
  return { board: null, note: answered ? 'marcador del mapa: sin puntuaciones' : `marcador del mapa no disponible (${failure})` };
}
