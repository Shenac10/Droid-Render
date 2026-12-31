/** Consigue el .osz de un replay a partir del MD5 de su beatmap, usando espejos públicos. */
import { readOsz, type OszContents } from '../beatmap/osz';
import { md5 } from '../util/md5';

const LOOKUPS = [
  (hash: string) => `https://mirror.hinamizawa.ai/v3/osu/beatmaps/md5/${hash}`,
  (hash: string) => `https://osu.direct/api/v2/md5/${hash}`,
];

const DOWNLOADS: ((set: number, video: boolean) => string)[] = [
  (set, video) => `https://mirror.hinamizawa.ai/api/v1/hinai/d/${set}${video ? '' : '?noVideo=true'}`,
  (set, video) => `https://catboy.best/d/${set}${video ? '' : 'n'}`,
  (set, video) => `https://osu.direct/api/d/${set}${video ? '' : '?noVideo=1'}`,
  (set, video) => `https://api.nerinyan.moe/d/${set}${video ? '' : '?noVideo=true'}`,
];

/** True si alguna dificultad del paquete es exactamente la del replay. */
export const hasDifficulty = (bundle: OszContents, hash: string): boolean =>
  bundle.difficulties.some((name) => md5(bundle.files.get(name)!) === hash.toLowerCase());

export async function findSetId(hash: string, fetcher: typeof fetch = fetch): Promise<number> {
  for (const url of LOOKUPS) {
    try {
      const res = await fetcher(url(encodeURIComponent(hash.toLowerCase())), { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) continue;
      const data = (await res.json()) as { beatmapset_id?: unknown; beatmapset?: { id?: unknown } } | null;
      const id = Number(data?.beatmapset_id ?? data?.beatmapset?.id);
      if (Number.isSafeInteger(id) && id > 0) return id;
    } catch { /* se prueba el siguiente */ }
  }
  throw new Error('no se encontró un mapa con ese MD5 (puede ser una versión antigua o no subida)');
}

/** Descarga el set y comprueba que contenga la dificultad exacta del replay. */
export async function fetchBeatmapForReplay(
  hash: string, video: boolean, onStatus: (text: string) => void = () => {}, fetcher: typeof fetch = fetch,
): Promise<OszContents> {
  onStatus('Buscando el mapa del replay…');
  const set = await findSetId(hash, fetcher);
  let outdated = false;
  for (const url of DOWNLOADS) {
    try {
      onStatus(`Descargando el mapa (set ${set})…`);
      const res = await fetcher(url(set, video), { signal: AbortSignal.timeout(120_000) });
      if (!res.ok) continue;
      const bundle = readOsz(new Uint8Array(await res.arrayBuffer()));
      if (hasDifficulty(bundle, hash)) return bundle;
      outdated = true;
    } catch { /* se prueba el siguiente espejo */ }
  }
  throw new Error(outdated ? 'los espejos tienen otra versión del mapa' : `no se pudo descargar el set ${set}`);
}
