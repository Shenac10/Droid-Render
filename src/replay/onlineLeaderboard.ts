/** Marcador del mapa: primero odp.mysterken.com (osudroid-hub); si no responde, la API del juego. */
import type { OdrReplay } from './odr';

export interface OnlineBoard { playerName: string; rivals: { name: string; score: number }[] }
export type OnlineResult = { board: OnlineBoard; note: string } | { board: null; note: string };

const SOURCES = [
  (hash: string) => `https://odp.mysterken.com/api/leaderboard/beatmaps/${hash}?order=score&page=0`,
  (hash: string) => `https://new.osudroid.moe/api2/game/leaderboard/?hash=${hash}&type=score`,
];

/** Solo si nombre y puntuación del replay están en el marcador; esa fila se sustituye por la del replay. */
export function matchBoard(data: unknown, playerName: string, score: number): OnlineBoard | null {
  // osudroid-hub devuelve una lista {username, score}; la API del juego, {Top50Plays: [{Username, MapTotalScore}]}.
  const plays = Array.isArray(data) ? data : (data as { Top50Plays?: unknown } | null)?.Top50Plays;
  if (!Array.isArray(plays)) return null;
  const rows = plays.flatMap((p: { username?: unknown; score?: unknown; Username?: unknown; MapTotalScore?: unknown }) => {
    const rowName = p?.username ?? p?.Username;
    const rowScore = p?.score ?? p?.MapTotalScore;
    return typeof rowName === 'string' && typeof rowScore === 'number' ? [{ name: rowName, score: rowScore }] : [];
  });
  const name = playerName.trim().toLowerCase();
  const mine = rows.findIndex((r) => r.name.trim().toLowerCase() === name && r.score === score);
  return mine < 0 ? null : { playerName, rivals: rows.filter((_, i) => i !== mine) };
}

export async function loadOnlineBoard(replay: Pick<OdrReplay, 'beatmapMD5' | 'playerName' | 'stats'>, fetcher: typeof fetch = fetch): Promise<OnlineResult> {
  let failure = '';
  let answered = false;
  for (const url of SOURCES) {
    try {
      const res = await fetcher(url(encodeURIComponent(replay.beatmapMD5)), { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const board = matchBoard(await res.json(), replay.playerName, replay.stats.score);
      answered = true;
      if (board) return { board, note: `marcador del mapa: ${replay.playerName} encontrado` };
    } catch (e) {
      failure = e instanceof Error ? e.message : String(e);
    }
  }
  return { board: null, note: answered ? 'marcador del mapa: nombre y puntuación no coinciden' : `marcador del mapa no disponible (${failure})` };
}
