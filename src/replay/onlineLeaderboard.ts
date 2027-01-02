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
  uid?: number;
}
/** Ranking del jugador (no del mapa). */
export interface PlayerProfile { uid: number; globalRank?: number; countryRank?: number; country?: string;
  pp?: number; playCount?: number; accuracy?: number; topPlays?: TopPlay[] }
export interface TopPlay { title: string; mods: string; pp: number | null; grade: string }
export interface OnlineBoard { playerName: string; playerAvatar?: string; playerUid?: number; profile?: PlayerProfile; rivals: BoardRow[];
  /** La misma tabla pedida por puntuación (la principal viene por pp). */
  scoreRivals?: BoardRow[];
  /** Nombre en el servidor cuando esta jugada figura con otro (cambio de nombre). */
  serverName?: string;
  /** Puntuación que el servidor da a esta jugada (puede no ser la del replay). */
  playScore?: number }
/** Datos del replay con los que se reconoce la jugada en el marcador. */
export interface Play { score: number; combo?: number; accuracy?: number; mods?: readonly string[] }
export type OnlineResult = { board: OnlineBoard; note: string } | { board: null; note: string };

const SOURCES = [
  (hash: string) => `https://new.osudroid.moe/api2/game/leaderboard/?hash=${hash}&type=pp`,
  (hash: string) => `https://odp.mysterken.com/api/leaderboard/beatmaps/${hash}?order=score&page=0`,
];

const PROFILE_API = 'https://new.osudroid.moe/api2/frontend';
export const avatarUrl = (uid: number): string => `${PROFILE_API}/avatar/userid/${uid}?size=128`;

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
  // La API no está documentada: se aceptan las variantes del nombre de cada campo.
  const lower = new Map(Object.entries(p).map(([k, v]) => [k.toLowerCase(), v]));
  const pick = (...keys: string[]): unknown => keys.map((k) => lower.get(k)).find((v) => v !== undefined && v !== null);
  const uid = Number(pick('userid', 'uid', 'playerid', 'user_id')) || undefined;
  const raw = str(pick('avatarurl', 'avatar'));
  // La API del juego manda la foto como ruta relativa, y en ella va el id.
  const given = raw?.startsWith('/') ? `https://new.osudroid.moe${raw}` : raw;
  const id = uid ?? (Number(raw?.match(/\/userid\/(\d+)/)?.[1]) || undefined);
  const avatar = given && /^https?:/.test(given) ? given.replace(/^http:/, 'https:') : id ? avatarUrl(id) : undefined;
  if (pp !== undefined) row.pp = pp;
  if (acc !== undefined) row.accuracy = acc <= 1 ? acc * 100 : acc;
  if (combo !== undefined) row.combo = combo;
  if (grade) row.grade = grade;
  if (Array.isArray(mods)) row.mods = mods.flatMap((m: { acronym?: unknown }) => str(m?.acronym) ?? []);
  if (avatar) row.avatar = avatar;
  if (id) row.uid = id;
  return [row];
}

/**
 * Filas del mapa sin las del propio jugador (su fila la dibuja el replay, en vivo).
 * No hace falta que el replay figure en el marcador.
 */
export function matchBoard(data: unknown, playerName: string, play?: Play): OnlineBoard | null {
  // osudroid-hub devuelve una lista {username, score}; la API del juego, {Top50Plays: [{Username, MapTotalScore}]}.
  const plays = Array.isArray(data) ? data : (data as { Top50Plays?: unknown } | null)?.Top50Plays;
  if (!Array.isArray(plays)) return null;
  const rows = plays.flatMap(parseRow);
  if (!rows.length) return null;
  const name = playerName.trim().toLowerCase();
  const named = (r: BoardRow): boolean => r.name.trim().toLowerCase() === name;
  const modKey = (mods: readonly string[] = []): string => mods.filter((m) => m !== 'RV6').sort().join();
  /** Misma jugada: puntuación idéntica, o combo, precisión y mods (con 100 % habría demasiados empates). */
  const isPlay = (r: BoardRow): boolean => !!play && (r.score === play.score
    || (play.accuracy !== undefined && play.accuracy < 100 && r.combo === play.combo && r.accuracy !== undefined
      && Math.abs(r.accuracy - play.accuracy) < 0.001 && modKey(r.mods) === modKey(play.mods)));
  const own = rows.find((r) => named(r) && isPlay(r));
  // Tras un cambio de nombre, la jugada se reconoce por sus datos, y solo si no hay dudas.
  const others = rows.filter((r) => !named(r) && isPlay(r));
  const same = !rows.some(named) && others.length === 1 ? others[0] : undefined;
  const ours = own ?? same;
  const isMe = (r: BoardRow): boolean => named(r) || (!!same && r.name === same.name);
  const me = ours ?? rows.find(named);
  return {
    playerName: same?.name ?? playerName,
    ...(same ? { serverName: same.name } : {}),
    ...(ours ? { playScore: ours.score } : {}),
    ...(me?.avatar ? { playerAvatar: me.avatar } : {}),
    ...(me?.uid ? { playerUid: me.uid } : {}),
    rivals: rows.filter((r) => !isMe(r)),
  };
}

export function parseProfile(data: unknown): PlayerProfile | null {
  const p = data as Record<string, unknown> | null;
  const uid = num(p?.UserId);
  if (!p || !uid) return null;
  const profile: PlayerProfile = { uid };
  const global = num(p.GlobalRank), country = num(p.CountryRank), region = str(p.Region);
  if (global) profile.globalRank = global;
  if (country) profile.countryRank = country;
  if (region && /^[a-z]{2}$/i.test(region)) profile.country = region.toUpperCase();
  // La API no está documentada: estos datos se muestran solo si vienen con alguno de estos nombres.
  const pp = num(p.OverallPP) ?? num(p.PP), playCount = num(p.OverallPlaycount) ?? num(p.Playcount), accuracy = num(p.OverallAccuracy);
  if (pp) profile.pp = pp;
  if (playCount) profile.playCount = playCount;
  if (accuracy) profile.accuracy = accuracy <= 1 ? accuracy * 100 : accuracy;
  const top = parseTopPlays(p.Top50Plays ?? p.TopPlays);
  if (top.length) profile.topPlays = top;
  return profile;
}

/** De «Artista - Título (mapper) [dificultad].osu» queda «Título». */
export const songTitle = (file: string): string => file.replace(/\.osu$/i, '').replace(/\s*\[[^\]]*\]$/, '').replace(/\s*\([^()]*\)$/, '').replace(/^.*? - /, '');

export function parseTopPlays(data: unknown): TopPlay[] {
  if (!Array.isArray(data)) return [];
  return (data as (Record<string, unknown> | null)[]).flatMap((s) => {
    const name = str(s?.Filename) ?? str(s?.MapTitle) ?? str(s?.title) ?? str(s?.filename);
    if (!s || !name) return [];
    const mods = Array.isArray(s.Mods) ? (s.Mods as { acronym?: unknown }[]).flatMap((m) => str(m?.acronym) ?? []).join('') : '';
    return [{ title: songTitle(name), mods, pp: num(s.MapPP) ?? num(s.pp) ?? null, grade: str(s.MapRank) ?? str(s.rank) ?? '' }];
  }).slice(0, 6);
}

async function getJson(url: string, fetcher: typeof fetch): Promise<unknown> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetcher(url, { signal: AbortSignal.timeout(8_000) });
      if (res.ok) return await res.json();
      if (res.status !== 429 && res.status < 500) return null;
    } catch { /* se reintenta */ }
    await new Promise((done) => setTimeout(done, 500 * (attempt + 1)));
  }
  return null;
}

async function loadProfile(name: string, fetcher: typeof fetch): Promise<PlayerProfile | null> {
  const first = parseProfile(await getJson(`${PROFILE_API}/profile-username/${encodeURIComponent(name)}`, fetcher));
  if (!first) return null;
  return parseProfile(await getJson(`${PROFILE_API}/profile-uid/${first.uid}`, fetcher)) ?? first;
}

const setUid = (row: BoardRow, uid: number): void => {
  row.uid = uid;
  row.avatar ??= avatarUrl(uid);
};

/**
 * Completa el id (y con él la foto) de los rivales que no lo traen: primero con la búsqueda de scores del mapa,
 * que devuelve muchos de una vez, y lo que falte, perfil por perfil.
 */
export async function fillAvatars(rows: BoardRow[], hash: string, fetcher: typeof fetch): Promise<void> {
  const missing = new Map(rows.filter((r) => !r.avatar).map((r) => [r.name.trim().toLowerCase(), r]));
  for (let page = 0; page < 10 && missing.size; page++) {
    const list = await getJson(`${PROFILE_API}/score-search?hash=${encodeURIComponent(hash)}&order=pp&page=${page}`, fetcher);
    if (!Array.isArray(list) || !list.length) break;
    for (const score of list as { uid?: unknown; username?: unknown }[]) {
      const name = str(score.username)?.trim().toLowerCase();
      const row = name === undefined ? undefined : missing.get(name);
      const uid = num(score.uid);
      if (row && uid) { setUid(row, uid); missing.delete(name!); }
    }
  }
  const queue = [...missing.values()];
  const worker = async (): Promise<void> => {
    for (let row = queue.shift(); row; row = queue.shift()) {
      const found = parseProfile(await getJson(`${PROFILE_API}/profile-username/${encodeURIComponent(row.name)}`, fetcher));
      if (found) setUid(row, found.uid);
    }
  };
  await Promise.all(Array.from({ length: 3 }, worker));
}

/**
 * UID del autor de la jugada, buscándola por puntuación y combo en los scores del mapa; así sigue funcionando
 * aunque haya cambiado de nombre. Las páginas vienen ordenadas por puntuación: se para al pasar de la nuestra.
 * Si varios jugadores empatan y ninguno conserva el nombre del replay, no se adivina.
 */
export async function findPlayUid(hash: string, playerName: string, play: Play, fetcher: typeof fetch = fetch, scoreId?: number): Promise<number | null> {
  const found = new Map<number, string>();
  let complete = false;
  for (let page = 0; page < 30 && !complete; page++) {
    const list = await getJson(`${PROFILE_API}/score-search?hash=${encodeURIComponent(hash)}&order=score&page=${page}`, fetcher);
    if (!Array.isArray(list)) break;
    const rows = list as { id?: unknown; uid?: unknown; username?: unknown; score?: unknown; combo?: unknown }[];
    for (const row of rows) {
      const uid = num(row.uid);
      // El id de la jugada deshace los empates (dos SS puntúan igual).
      if (uid && scoreId && row.id === scoreId && row.score === play.score) return uid;
      if (uid && row.score === play.score && row.combo === play.combo) found.set(uid, str(row.username) ?? '');
    }
    complete = !rows.length || (num(rows[rows.length - 1]!.score) ?? Infinity) < play.score;
  }
  const name = playerName.trim().toLowerCase();
  const named = [...found].find(([, n]) => n.trim().toLowerCase() === name);
  if (named) return named[0];
  // Con la búsqueda incompleta podría quedar otro empate sin ver.
  return complete && found.size === 1 ? [...found.keys()][0]! : null;
}

/** Perfil y nombre actuales del autor, por UID. */
async function loadAuthor(replay: PlayInfo, fetcher: typeof fetch): Promise<{ profile: PlayerProfile; name: string } | null> {
  const play = playOf(replay);
  if (!play) return null;
  const uid = await findPlayUid(replay.beatmapMD5, replay.playerName, play, fetcher, replay.scoreId);
  if (!uid) return null;
  const data = await getJson(`${PROFILE_API}/profile-uid/${uid}`, fetcher);
  const profile = parseProfile(data);
  const name = str((data as { Username?: unknown } | null)?.Username);
  return profile && name ? { profile, name } : null;
}

type PlayInfo = Pick<OdrReplay, 'beatmapMD5' | 'playerName'> & Partial<Pick<OdrReplay, 'stats' | 'mods' | 'scoreId'>>;

function playOf({ stats, mods }: PlayInfo): Play | undefined {
  if (!stats) return undefined;
  const total = stats.h300 + stats.h100 + stats.h50 + stats.misses;
  return {
    score: stats.score, combo: stats.maxCombo, mods: mods?.map((m) => m.acronym) ?? [],
    ...(total ? { accuracy: (300 * stats.h300 + 100 * stats.h100 + 50 * stats.h50) / (3 * total) } : {}),
  };
}

async function loadRows(replay: PlayInfo, fetcher: typeof fetch): Promise<OnlineResult> {
  let failure = '';
  let answered = false;
  for (const url of SOURCES) {
    try {
      const res = await fetcher(url(encodeURIComponent(replay.beatmapMD5)), { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const board = matchBoard(await res.json(), replay.playerName, playOf(replay));
      answered = true;
      if (board) return { board, note: `marcador del mapa: ${board.rivals.length} rivales` };
    } catch (e) {
      failure = e instanceof Error ? e.message : String(e);
    }
  }
  return { board: null, note: answered ? 'marcador del mapa: sin puntuaciones' : `marcador del mapa no disponible (${failure})` };
}

export async function loadOnlineBoard(replay: PlayInfo, fetcher: typeof fetch = fetch): Promise<OnlineResult> {
  const [result, author] = await Promise.all([loadMapBoard(replay, fetcher), loadAuthor(replay, fetcher)]);
  if (!author) return result;
  const { profile, name } = author;
  const names = [name, replay.playerName].map((n) => n.trim().toLowerCase());
  const others = (r: BoardRow): boolean => (r.uid ? r.uid !== profile.uid : !names.includes(r.name.trim().toLowerCase()));
  const board: OnlineBoard = result.board ?? { playerName: name, rivals: [] };
  board.rivals = board.rivals.filter(others);
  if (board.scoreRivals) board.scoreRivals = board.scoreRivals.filter(others);
  board.playerName = name;
  if (names[0] !== names[1]) board.serverName = name;
  board.profile = profile;
  board.playerUid = profile.uid;
  board.playerAvatar = avatarUrl(profile.uid);
  return { board, note: result.note.replace(' · ranking del jugador no disponible', '') };
}

/** Marcador y perfil reconociendo al jugador por el nombre (respaldo si no se halla su UID). */
async function loadMapBoard(replay: PlayInfo, fetcher: typeof fetch): Promise<OnlineResult> {
  const [result, ownProfile] = await Promise.all([loadRows(replay, fetcher), loadProfile(replay.playerName, fetcher)]);
  if (result.board) {
    const byScore = await getJson(`https://new.osudroid.moe/api2/game/leaderboard/?hash=${encodeURIComponent(replay.beatmapMD5)}&type=score`, fetcher);
    const scored = matchBoard(byScore, replay.playerName, playOf(replay));
    const playScore = scored?.playScore ?? result.board.playScore;
    if (playScore) result.board.playScore = playScore;
    // El cambio de nombre puede verse solo en una de las dos tablas: se quita de ambas.
    const alias = result.board.serverName ?? scored?.serverName;
    const others = (r: BoardRow): boolean => r.name !== alias;
    if (alias) {
      result.board.serverName = result.board.playerName = alias;
      result.board.rivals = result.board.rivals.filter(others);
    }
    const scoreRivals = scored?.rivals.filter(others);
    if (scoreRivals?.length) result.board.scoreRivals = scoreRivals;
    await fillAvatars(result.board.rivals, replay.beatmapMD5, fetcher);
    const known = new Map(result.board.rivals.map((r) => [r.name, r]));
    for (const row of scoreRivals ?? []) {
      const same = known.get(row.name);
      if (same?.avatar) row.avatar ??= same.avatar;
    }
    await fillAvatars(scoreRivals ?? [], replay.beatmapMD5, fetcher);
  }
  // Con cambio de nombre, el perfil es el del nombre actual (el antiguo puede no existir o ser de otro).
  const alias = result.board?.serverName;
  const profile = alias ? await loadProfile(alias, fetcher) : ownProfile;
  if (result.board && alias) result.note = `marcador del mapa: ${result.board.rivals.length} rivales`;
  if (!profile) return { ...result, note: `${result.note} · ranking del jugador no disponible` };
  const board: OnlineBoard = result.board ?? { playerName: replay.playerName, rivals: [] };
  board.profile = profile;
  board.playerUid = profile.uid;
  board.playerAvatar ??= avatarUrl(profile.uid);
  return { board, note: result.note };
}
