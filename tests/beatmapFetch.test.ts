import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { fetchBeatmapForReplay } from '../src/replay/beatmapFetch';
import { md5 } from '../src/util/md5';
import { dominantColor } from '../src/engine/skinColor';

const osu = strToU8('osu file format v14');
const osz = zipSync({ 'a.osu': osu });

describe('fetchBeatmapForReplay', () => {
  it('busca por MD5 y pasa al siguiente espejo si uno falla', async () => {
    const urls: string[] = [];
    const fetcher = (async (url: string) => {
      urls.push(url);
      if (url.includes('/md5/')) return new Response(JSON.stringify({ beatmapset_id: 7 }));
      return url.includes('hinamizawa') ? new Response('', { status: 503 }) : new Response(osz.slice());
    }) as unknown as typeof fetch;
    const bundle = await fetchBeatmapForReplay(md5(osu), false, () => {}, fetcher);
    expect(bundle.difficulties).toEqual(['a.osu']);
    expect(urls.at(-1)).toBe('https://catboy.best/d/7n');
  });

  it('rechaza un set que no trae la dificultad del replay', async () => {
    const fetcher = (async (url: string) => (url.includes('/md5/') ? new Response('{"beatmapset_id":7}') : new Response(osz.slice()))) as unknown as typeof fetch;
    await expect(fetchBeatmapForReplay('0'.repeat(32), false, () => {}, fetcher)).rejects.toThrow('otra versión');
  });
});

describe('color de la skin', () => {
  it('prioriza el color frente al blanco e ignora lo transparente', () => {
    expect(dominantColor([0, 0, 255, 255, 255, 255, 255, 30, 255, 0, 0, 0])).toBeGreaterThan(0);
    expect(dominantColor([0, 200, 0, 255])).toBe(0x00c800);
    expect(dominantColor([10, 10, 10, 0])).toBeNull();
  });
});
