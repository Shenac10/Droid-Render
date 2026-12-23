import { readFileSync } from 'node:fs';
import { zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { readOsz } from '../src/beatmap/osz';
import { parseReplayFile } from '../src/replay/odr';
import { buildScene, buildSoundSchedule, frameCountFor, frameTimeMs, pickDifficulty, playbackBounds } from '../src/session';

const osu = new Uint8Array(readFileSync('tests/fixtures/bang-bang-class-of-09.osu'));
const { replay } = parseReplayFile(new Uint8Array(readFileSync('tests/fixtures/bang-bang-rita-summers-mg_andy.edr')));
const bundle = readOsz(zipSync({ 'a.osu': new TextEncoder().encode('osu file format v14\n'), 'map.osu': osu }));

describe('escena compartida', () => {
  it('elige la dificultad por MD5 y avisa si ninguna coincide', () => {
    const hit = pickDifficulty(bundle, replay);
    expect(hit?.notes[0]).toContain('map.osu');
    const miss = pickDifficulty(readOsz(zipSync({ 'a.osu': new TextEncoder().encode('x') })), replay);
    expect(miss?.notes[0]).toContain('⚠');
    expect(pickDifficulty({ files: new Map(), difficulties: [] }, replay)).toBeNull();
  });

  it('construye juicios y calendario de sonidos ordenado y coherente con el replay', () => {
    const scene = buildScene(osu, replay, replay.mods);
    expect(scene.judgments).not.toBeNull();
    const times = scene.soundSchedule.map((e) => e.time);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    // Un círculo fallado no suena; uno acertado, sí (exactamente un 'head' por objeto acertado).
    const missed = new Set(scene.judgments!.filter((e) => e.affectsAccuracy && e.grade === 'miss' && scene.map.hitObjects[e.index]!.kind !== 'spinner').map((e) => e.index));
    const heads = new Set(scene.soundSchedule.filter((e) => e.kind === 'head').map((e) => e.objectIndex));
    for (const i of missed) expect(heads.has(i) && scene.map.hitObjects[i]!.kind === 'circle').toBe(false);
    expect(heads.size).toBeGreaterThan(0);
  }, 15000);

  it('sin replay (autoplay) suenan todos los eventos del mapa', () => {
    const scene = buildScene(osu, null, []);
    expect(scene.judgments).toBeNull();
    expect(scene.fingers).toBeNull();
    const circles = scene.map.hitObjects.filter((o) => o.kind === 'circle').length;
    expect(scene.soundSchedule.filter((e) => e.kind === 'head' && e.object.kind === 'circle')).toHaveLength(circles);
    expect(buildSoundSchedule(scene.map, null)).toEqual(scene.soundSchedule.filter((e) => !e.kind.startsWith('section')));
    expect(scene.soundSchedule.filter((e) => e.kind === 'sectionPass')).toHaveLength(scene.sections.length);
  });

  it('los fotogramas avanzan a velocidad de música y cubren el rango completo', () => {
    const scene = buildScene(osu, replay, replay.mods);
    const { startMs, endMs } = playbackBounds(scene.map);
    expect(frameTimeMs(0, 30, startMs, 1.05)).toBe(startMs);
    expect(frameTimeMs(30, 30, startMs, 1.5)).toBeCloseTo(startMs + 1500, 6); // 1 s de vídeo = 1,5 s de beatmap con DT
    const n = frameCountFor(startMs, endMs, 30, 1.05);
    expect(frameTimeMs(n - 1, 30, startMs, 1.05)).toBeLessThanOrEqual(endMs);
    expect(frameTimeMs(n, 30, startMs, 1.05)).toBeGreaterThan(endMs - 1000 / 30 * 1.05 - 1);
  });
});
