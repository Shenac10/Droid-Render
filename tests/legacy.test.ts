/** Fixtures v0–v9 generados con `ObjectOutputStream` real de Java, en el orden de `Replay.load`. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { officialLayout } from '../src/beatmap/official';
import { convertLegacyMods, sliderHeadHit } from '../src/replay/legacy';
import { flipPointers, parseReplayFile } from '../src/replay/odr';

const load = (v: number) => parseReplayFile(new Uint8Array(readFileSync(`tests/fixtures/legacy/v${v}.odr`))).replay;

describe('replays antiguos', () => {
  it.each([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])('lee la versión %i completa', (v) => {
    const r = load(v);
    expect(r.version).toBe(v);
    expect(r.beatmapMD5).toBe('md5');
    expect(r.objects).toHaveLength(1);
    expect(r.objects[0]!.grade).toBe(v === 0 ? 'unknown' : 'h300');
    expect(r.objects[0]!.accuracyMs).toBe(-5);
    expect(r.playerName).toBe(v >= 3 ? 'jugador' : '');
    expect(r.stats.score).toBe(v >= 3 ? 12345 : 0);
  });

  it('convierte coordenadas y mods según la versión', () => {
    const at = (v: number) => load(v).pointers[0]![0]!;
    expect(at(1).x).toBeCloseTo(((512 - 102) * 512) / 820);
    expect(at(1).y).toBeCloseTo(((300 - 15) * 384) / 570);
    expect(at(4)).toMatchObject({ x: 512, y: 300 });
    expect(at(5)).toMatchObject({ x: 256, y: 100 });
    expect(load(6).mods.map((m) => m.acronym).sort()).toEqual(['CS', 'DA', 'HD', 'HR', 'RV6']);
    expect(load(6).mods.find((m) => m.acronym === 'DA')!.settings).toEqual({ ar: 9.5 });
    expect(load(3).mods.map((m) => m.acronym)).not.toContain('CS');
    expect(load(8).mods).toEqual([{ acronym: 'HR' }]);
    expect(convertLegacyMods([], 'FLD0,24')[0]).toEqual({ acronym: 'FL', settings: { areaFollowDelay: 0.24 } });
  });

  it('cabeza de slider y volteo de HR', () => {
    expect(sliderHeadHit(7, 150, 200, 100)).toBe(false);
    expect(sliderHeadHit(8, 150, 200, 100)).toBe(true);
    expect(sliderHeadHit(5, -300, 200, 100)).toBe(true);
    expect(flipPointers(load(9).pointers)[0]![0]!.y).toBe(284);
  });
});

describe('mods antiguos con la librería oficial', () => {
  it('acepta RV6 junto a DA, velocidad y FL', () => {
    const osu = readFileSync('tests/fixtures/bang-bang-class-of-09.osu', 'utf8');
    const mods = convertLegacyMods(['MOD_HARDROCK', 'MOD_HIDDEN'], 'x1.25|AR9.5|FLD0.24');
    expect(officialLayout(osu, mods)).not.toBeNull();
  });
});
