import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cuesForEvent, sampleFileCandidates, sliderLoopSample } from '../src/audioPlan';
import { parseReplayFile } from '../src/replay/odr';
import { buildScene } from '../src/session';

const osu = new Uint8Array(readFileSync('tests/fixtures/bang-bang-class-of-09.osu'));
const { replay } = parseReplayFile(new Uint8Array(readFileSync('tests/fixtures/bang-bang-rita-summers-mg_andy.edr')));
const scene = buildScene(osu, replay, replay.mods);

describe('plan de audio compartido', () => {
  it('orden de candidatos: conjunto pedido, sufijo de índice y extensiones wav>ogg>mp3', () => {
    expect(sampleFileCandidates('hitclap', 3, 2).slice(0, 7)).toEqual([
      'drum-hitclap2.wav', 'drum-hitclap2.ogg', 'drum-hitclap2.mp3', 'drum-hitclap.wav', 'drum-hitclap.ogg', 'drum-hitclap.mp3', 'normal-hitclap2.wav',
    ]);
    expect(sampleFileCandidates('hitnormal', 0, 1)[0]).toBe('normal-hitnormal.wav');
    expect(sampleFileCandidates('hitnormal', 2, 1)).toContain('hitnormal.wav');
  });

  it('el bucle de slider es whistle solo con el bit de whistle', () => {
    expect(sliderLoopSample(0)).toBe('sliderslide');
    expect(sliderLoopSample(2)).toBe('sliderwhistle');
    expect(sliderLoopSample(4)).toBe('sliderslide');
  });

  it('cada cabeza acertada produce al menos una muestra y un tick produce slidertick', () => {
    const head = scene.soundSchedule.find((e) => e.kind === 'head')!;
    expect(cuesForEvent(head, true).length).toBeGreaterThan(0);
    const tick = scene.soundSchedule.find((e) => e.kind === 'tick');
    if (tick) expect(cuesForEvent(tick, true)[0]!.sample).toMatchObject({ type: 'skin', sample: 'slidertick' });
  });

  it('sin LayeredHitSounds un objeto con whistle puro no suena como hitnormal', () => {
    const base = scene.soundSchedule.find((e) => e.kind === 'head' && e.object.kind === 'circle')!;
    const obj = { ...base.object, hitSound: 2, customSampleFilename: '' };
    const ev = { ...base, object: obj };
    const layered = cuesForEvent(ev, true).map((c) => (c.sample.type === 'skin' ? c.sample.sample : ''));
    const plain = cuesForEvent(ev, false).map((c) => (c.sample.type === 'skin' ? c.sample.sample : ''));
    expect(layered).toEqual(['hitnormal', 'hitwhistle']);
    expect(plain).toEqual(['hitwhistle']);
  });

  it('el archivo explícito del HitSample sustituye hitnormal y conserva las adiciones', () => {
    const base = scene.soundSchedule.find((e) => e.kind === 'head' && e.object.kind === 'circle')!;
    const ev = { ...base, object: { ...base.object, hitSound: 2, customSampleFilename: 'x.wav' } };
    const cues = cuesForEvent(ev, true);
    expect(cues.map((c) => c.sample.type === 'skin' ? c.sample.sample : c.sample.type)).toEqual(['custom', 'hitwhistle']);
    const notLayered = cuesForEvent(ev, false);
    expect(notLayered.map((c) => c.sample.type === 'skin' ? c.sample.sample : c.sample.type)).toEqual(['hitwhistle']);
  });

  it('los spinners usan los sonidos sueltos de la skin a volumen 1', () => {
    const sp = scene.soundSchedule.find((e) => e.kind === 'spinnerStart');
    if (sp) expect(cuesForEvent(sp, true)).toEqual([{ sample: { type: 'skinSound', name: 'spinnerspin' }, volume: 1 }]);
  });
});
