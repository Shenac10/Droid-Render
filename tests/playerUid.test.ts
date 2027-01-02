import { describe, expect, it } from 'vitest';
import { findPlayUid } from '../src/replay/onlineLeaderboard';

const play = { score: 100, combo: 10 };
const row = (uid: number, username: string, score = 100) => ({ uid, username, score, combo: 10 });
const api = (pages: unknown[][]) => (async (url: string) =>
  new Response(JSON.stringify(pages[Number(url.split('page=')[1])] ?? []))) as unknown as typeof fetch;

describe('findPlayUid', () => {
  it('reconoce la jugada tras un cambio de nombre, más allá de la página 5', async () => {
    const pages = [...Array.from({ length: 7 }, (_, i) => [row(i + 1, 'x', 200)]), [row(99, 'nuevo')]];
    expect(await findPlayUid('h', 'viejo', play, api(pages))).toBe(99);
  });
  it('no adivina entre empates', async () => {
    expect(await findPlayUid('h', 'viejo', play, api([[row(1, 'a'), row(2, 'b')]]))).toBeNull();
  });
  it('desempata por nombre', async () => {
    expect(await findPlayUid('h', 'b', play, api([[row(1, 'a'), row(2, 'b')]]))).toBe(2);
  });
});
