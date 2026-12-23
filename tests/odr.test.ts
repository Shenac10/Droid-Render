import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { unzipSync, zipSync } from 'fflate';
import { parseEdr, parseOdr, parseReplayFile, pointersToFrames, replayRate, ReplayFormatError } from '../src/replay/odr';
import { md5 } from '../src/util/md5';

const fixture = new Uint8Array(readFileSync(new URL('./fixtures/bang-bang-rita-summers-mg_andy.edr', import.meta.url)));

/** Entrada `data` (stream Java) del .odr contenido en el fixture. */
function innerData(): Uint8Array {
  const edr = unzipSync(fixture);
  const entry = JSON.parse(new TextDecoder().decode(edr['entry.json'])) as { replaydata: { replayfile: string } };
  return unzipSync(edr[entry.replaydata.replayfile]!)['data']!;
}

describe('md5', () => {
  const enc = (s: string) => new TextEncoder().encode(s);
  it('vectores conocidos', () => {
    expect(md5(enc(''))).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(md5(enc('abc'))).toBe('900150983cd24fb0d6963f7d28e17f72');
    expect(md5(enc('The quick brown fox jumps over the lazy dog'))).toBe('9e107d9d372bb6826bd81d3542a419d6');
  });
  it('mensajes que cruzan el límite de bloque (55, 56, 64, 1000 bytes)', () => {
    expect(md5(enc('a'.repeat(55)))).toBe('ef1772b6dff9a122358552954ad0df65');
    expect(md5(enc('a'.repeat(56)))).toBe('3b0c8ac703f828b04c6c197006d17218');
    expect(md5(enc('a'.repeat(64)))).toBe('014842d480b571495a4a0363793f7367');
    expect(md5(enc('a'.repeat(1000)))).toBe('cabe45dcc9ae5b66ba86600cca6b8ba8');
  });
});

describe('.edr real (osu!droid, versión 9)', () => {
  const { entry, replay } = parseEdr(fixture);
  const s = entry.replaydata;

  it('metadatos coinciden con entry.json', () => {
    expect(replay.version).toBe(9);
    expect(replay.playerName).toBe(s.playername);
    expect(replay.beatmapMD5).toBe(s.beatmapMD5);
    expect(replay.modsRaw).toBe(s.mods);
    expect(replay.fileName).toBe("Green Day - Bang Bang (Rita Summers) [Class of '09]");
  });

  it('estadísticas coinciden con entry.json', () => {
    expect(replay.stats.time).toBe(s.time);
    expect(replay.stats.h300k).toBe(s.h300k);
    expect(replay.stats.h300).toBe(s.h300);
    expect(replay.stats.h100k).toBe(s.h100k);
    expect(replay.stats.h100).toBe(s.h100);
    expect(replay.stats.h50).toBe(s.h50);
    expect(replay.stats.misses).toBe(s.misses);
    expect(replay.stats.score).toBe(s.score);
    expect(replay.stats.maxCombo).toBe(s.combo);
  });

  it('mods: velocidad personalizada 1.05 y HD', () => {
    expect(replay.mods.map((m) => m.acronym)).toEqual(['CS', 'HD']);
    expect(replayRate(replay.mods)).toBeCloseTo(1.05, 10);
  });

  it('resultados por objeto coinciden con los contadores', () => {
    const count = (g: string) => replay.objects.filter((o) => o.grade === g).length;
    expect(replay.objects.length).toBe(880);
    expect(count('h300')).toBe(s.h300);
    expect(count('h100')).toBe(s.h100);
    expect(count('h50')).toBe(s.h50);
    expect(count('miss')).toBe(s.misses);
    expect(count('unknown')).toBe(0);
    expect(replay.objects.find((o) => o.grade === 'miss')!.accuracyMs).toBe(10000);
    // sliders = objetos con tickset
    expect(replay.objects.filter((o) => o.tickBits.length > 0).length).toBe(s.sliderEndHits);
  });

  it('dedos: 10 punteros, down y up balanceados', () => {
    expect(replay.pointers.length).toBe(10);
    expect(replay.pointers.map((p) => p.length)).toEqual([5898, 667, 9, 0, 0, 0, 0, 0, 0, 0]);
    for (const p of replay.pointers) {
      const downs = p.filter((e) => e.type === 'down').length;
      const ups = p.filter((e) => e.type === 'up').length;
      expect(downs).toBe(ups);
    }
    expect(replay.pointers[0]![0]).toMatchObject({ time: 152, type: 'down' });
  });

  it('frames fusionados quedan ordenados y con teclas coherentes', () => {
    const frames = pointersToFrames(replay.pointers);
    expect(frames.length).toBe(5898 + 667 + 9);
    for (let i = 1; i < frames.length; i++) {
      expect(frames[i]!.time).toBeGreaterThanOrEqual(frames[i - 1]!.time);
    }
    expect(frames[0]!.keys).toBe(1);
    expect(frames[frames.length - 1]!.keys).toBe(0);
    for (const f of frames) expect(Number.isFinite(f.x) && Number.isFinite(f.y)).toBe(true);
  });

  it('parseReplayFile detecta .edr', () => {
    expect(parseReplayFile(fixture).replay.playerName).toBe('MG_Andy');
  });
});

describe('errores explícitos', () => {
  it('rechaza archivos que no son zip', () => {
    expect(() => parseReplayFile(new Uint8Array([1, 2, 3, 4]))).toThrow(ReplayFormatError);
  });

  it('rechaza un zip sin data', () => {
    const zip = zipSync({ 'otra.txt': new Uint8Array([1]) });
    expect(() => parseOdr(zip)).toThrow(/data/);
  });

  it('rechaza versiones no validadas', () => {
    // Misma estructura que el fixture pero con versión 8
    const copy = innerData().slice();
    const view = new DataView(copy.buffer);
    // el entero de versión está justo tras la cabecera de clase (offset 81)
    expect(view.getInt32(81)).toBe(9);
    view.setInt32(81, 10);
    const zip = zipSync({ data: copy });
    expect(() => parseOdr(zip)).toThrow(/no soportada/);
  });

  it('detecta streams truncados', () => {
    const zip = zipSync({ data: innerData().slice(0, 5000) });
    expect(() => parseOdr(zip)).toThrow();
  });
});
