/**
 * Núcleo de la mezcla de audio del vídeo: canción + hitsounds + bucles de slider en la línea temporal de los fotogramas.
 *
 * Es independiente de cómo se decodifica (ffmpeg en el worker, Web Audio en el navegador): quien lo llama aporta un
 * `MixDecoder`. Fotograma i ↔ beatmap `startMs + i·(1000/fps)·rate`, así que un instante de beatmap `t` cae en el segundo
 * de vídeo `(t − startMs) / rate / 1000`. DT/HT conservan el tono de la canción; NC lo sube; los hitsounds no cambian de tono.
 */
import { defaultComboBreak } from './comboBreakDefault';
import { findFile, type OszContents } from '../beatmap/osz';
import { cuesForEvent, sliderLoopSample, type SampleRef } from '../audioPlan';
import type { OdrReplay } from '../replay/odr';
import { gameplayConfig, resultsSecondsOf, type GameplayConfig } from '../engine/gameplayConfig';
import { sceneBounds, sceneTimeline, type SessionScene } from '../session';
import { SoundBank } from './bank';
import { addClip, addLoop, createTrack, peakOf, type MixTrack } from './mixer';
import { emptyPcm, SAMPLE_RATE, type Pcm } from './pcm';

export interface MixDecoder {
  /** Decodifica la canción ya a la velocidad del replay (`rate`; `nightcore` = sube el tono). */
  song(bytes: Uint8Array, rate: number, nightcore: boolean): Promise<Pcm>;
  /** Decodifica una muestra (hitsound) a PCM estéreo 44,1 kHz. */
  sample(bytes: Uint8Array): Promise<Pcm>;
}

export interface AudioMixStats {
  rate: number;
  durationMs: number;
  songFound: boolean;
  cuesPlayed: number;
  cuesMissing: number;
  /** Muestras que no existen ni en la skin ni en el .osz (únicas, para el log). */
  missingSamples: string[];
  loops: number;
  /** Pico antes del limitador; > 1 significa que el limitador actuará. */
  peak: number;
  notes: string[];
}

export interface AudioMixResult {
  track: MixTrack;
  stats: AudioMixStats;
}

export interface MixSceneInput {
  scene: SessionScene;
  bundle: OszContents;
  replay: OdrReplay | null;
  /** Skin (.zip/.osk); null = sin hitsounds. */
  skinBytes: Uint8Array | null;
  decoder: MixDecoder;
  /** Ganancias lineales. */
  musicGain?: number;
  effectsGain?: number;
  /** Se consulta entre muestras para poder cancelar. */
  signal?: AbortSignal;
  /** Debe coincidir con la del renderer: decide cuándo empieza y acaba el vídeo. */
  sceneStyle?: GameplayConfig['sceneStyle'];
  /** Debe coincidir con la del renderer: segundos de pantalla de resultados. */
  resultsTime?: number;
  /** Opciones del render: volúmenes, hitsounds, intro y resultados. */
  options?: Partial<GameplayConfig>;
  onProgress?: (fraction: number) => void;
}

const describeRef = (ref: SampleRef): string =>
  ref.type === 'skin' ? `${ref.sample}(set ${ref.set}${ref.index > 1 ? `, ${ref.index}` : ''})` : ref.type === 'skinSound' ? ref.name : ref.filename;

/** Rampa lineal a silencio desde `fromSec` hasta el final de la pista. */
function fadeOut(track: MixTrack, fromSec: number): void {
  const from = Math.max(0, Math.round(fromSec * SAMPLE_RATE));
  for (let i = from; i < track.frames; i++) {
    const gain = 1 - (i - from) / Math.max(1, track.frames - from);
    track.data[i * 2]! *= gain;
    track.data[i * 2 + 1]! *= gain;
  }
}

export async function mixScene(input: MixSceneInput): Promise<AudioMixResult> {
  const { scene, bundle, replay, decoder } = input;
  const notes: string[] = [];
  const mods = replay?.mods ?? [];
  const rate = scene.fx.rate;
  const nightcore = mods.some((m) => m.acronym === 'NC');
  const cfg = gameplayConfig(input.options);
  const sceneStyle = input.sceneStyle ?? cfg.sceneStyle;
  const master = cfg.globalVolume / 100;
  const resultsSeconds = scene.results ? input.resultsTime ?? resultsSecondsOf(cfg) : 0;
  const { startMs, endMs } = sceneBounds(scene.map, scene.fx, sceneStyle, resultsSeconds, cfg);
  const durationMs = (endMs - startMs) / rate;
  const track = createTrack(durationMs);

  // Canción.
  let songFound = false;
  const songBytes = scene.map.audioFilename ? findFile(bundle, scene.map.audioFilename) : undefined;
  if (songBytes) {
    try {
      const song = await decoder.song(songBytes, rate, nightcore);
      songFound = addClip(track, song, -startMs / rate / 1000, (input.musicGain ?? 0.85) * master * (cfg.musicVolume / 100));
      // danser baja la música durante el fundido final. La pista aún solo contiene la canción.
      // Con resultados la música sigue durante el panel y baja en sus últimos `segundos + 0,5` (`volumeGlider` de danser).
      if (sceneStyle === 'danser') {
        fadeOut(track, resultsSeconds > 0
          ? durationMs / 1000 - (resultsSeconds + 0.5)
          : (sceneTimeline(scene.map, scene.fx, 0, cfg).beatmapEnd - startMs) / rate / 1000);
      }
    } catch (e) {
      notes.push(`⚠ no se pudo decodificar la canción: ${e instanceof Error ? e.message : String(e)}`);
    }
  } else {
    notes.push(`⚠ el .osz no contiene la canción (${scene.map.audioFilename || 'AudioFilename vacío'})`);
  }

  // Hitsounds y bucles.
  const skinBytes = cfg.useSkinHitsounds ? input.skinBytes : null;
  const bank = new SoundBank(skinBytes, bundle.files, scene.map.hitObjects.map((o) => o.customSampleFilename).filter(Boolean));
  if (!input.skinBytes) notes.push('sin skin: se usarán los hitsounds del beatmap si están incluidos; no se incluye una skin predeterminada');
  const decoded = new Map<string, Promise<Pcm>>();
  const undecodable = new Set<string>();
  const getPcm = (key: string, bytes: Uint8Array): Promise<Pcm> => {
    let p = decoded.get(key);
    if (!p) {
      p = decoder.sample(bytes).catch(() => { undecodable.add(key.replace(/^(skin|map):/, '')); return emptyPcm(); });
      decoded.set(key, p);
    }
    return p;
  };
  const effects = (input.effectsGain ?? 1) * master * (cfg.hitsoundVolume / 100);
  const layeredHitSounds = skinBytes ? await readLayered(skinBytes, true) : true;
  const missing = new Set<string>();
  let played = 0;
  let missingCount = 0;
  let loops = 0;

  const endSec = durationMs / 1000;
  const mono = defaultComboBreak(SAMPLE_RATE);
  const comboBreak: Pcm = { data: new Float32Array(mono.length * 2), frames: mono.length };
  mono.forEach((v, i) => { comboBreak.data[i * 2] = comboBreak.data[i * 2 + 1] = v; });
  const total = scene.soundSchedule.length;
  let done = 0;
  for (const event of scene.soundSchedule) {
    if (input.signal?.aborted) throw new DOMException('Mezcla cancelada', 'AbortError');
    if (++done % 200 === 0) { input.onProgress?.(done / total); await Promise.resolve(); }
    if (!cfg.showSectionResult && (event.kind === 'sectionPass' || event.kind === 'sectionFail')) continue;
    const at = (event.time - startMs) / rate / 1000;
    if (at < -0.05 || at > endSec) continue;
    for (const cue of cuesForEvent(event, layeredHitSounds)) {
      const entry = bank.resolve(cue.sample);
      if (!entry && cue.sample.type === 'skinSound' && cue.sample.name === 'combobreak' && !bank.isSilenced('combobreak')) {
        if (addClip(track, comboBreak, at, cue.volume * effects)) played++;
        continue;
      }
      if (!entry) { missingCount++; missing.add(describeRef(cue.sample)); continue; }
      const pcm = await getPcm(entry.key, entry.bytes);
      if (addClip(track, pcm, at, cue.volume * effects)) played++;
    }
    if (event.kind === 'spinnerStart' && event.object.kind === 'spinner') {
      const entry = bank.resolve({ type: 'skinSound', name: 'spinnerspin' });
      if (!entry) missing.add('spinnerspin');
      else if (addLoop(track, await getPcm(entry.key, entry.bytes), at, (event.object.endTime - event.object.time) / rate / 1000, effects)) loops++;
    }
    const slider = event.object.kind === 'slider' ? event.object : null;
    if (event.kind === 'head' && slider) {
      const sample = sliderLoopSample(slider.hitSound);
      const set = (slider.sampleSet === 1 || slider.sampleSet === 2 || slider.sampleSet === 3 ? slider.sampleSet : 0) as 0 | 1 | 2 | 3;
      const ref: SampleRef = { type: 'skin', sample, set, index: slider.sampleIndex };
      const entry = bank.resolve(ref);
      if (!entry) { missing.add(describeRef(ref)); continue; }
      const pcm = await getPcm(entry.key, entry.bytes);
      const start = (slider.time - startMs) / rate / 1000;
      if (addLoop(track, pcm, start, (slider.endTime - slider.time) / rate / 1000, (slider.sampleVolume / 100) * effects)) loops++;
    }
  }
  if (undecodable.size) notes.push(`muestras que no se pudieron decodificar (silencio): ${[...undecodable].slice(0, 8).join(', ')}`);
  if (missing.size) notes.push(`muestras sin archivo (se omiten): ${[...missing].slice(0, 8).join(', ')}${missing.size > 8 ? '…' : ''}`);

  return {
    track,
    stats: { rate, durationMs, songFound, cuesPlayed: played, cuesMissing: missingCount, missingSamples: [...missing], loops, peak: peakOf(track), notes },
  };
}

/** `LayeredHitSounds` de la skin sin cargar el motor gráfico: lectura mínima de skin.ini (por defecto true). */
export async function readLayered(skinBytes: Uint8Array, fallback: boolean): Promise<boolean> {
  const { unzipSync } = await import('fflate');
  const files = unzipSync(skinBytes);
  const jsonEntry = Object.entries(files)
    .filter(([name]) => /(^|\/)skin\.json$/i.test(name))
    .sort((a, b) => a[0].split('/').length - b[0].split('/').length)[0]?.[1];
  if (jsonEntry) {
    try {
      const json = JSON.parse(new TextDecoder().decode(jsonEntry)) as { Utils?: { layeredHitSounds?: unknown } };
      const value = json.Utils?.layeredHitSounds;
      if (typeof value === 'boolean') return value;
      if (typeof value === 'number') return value !== 0;
      if (typeof value === 'string') return value === '1' || value.toLowerCase() === 'true';
      // skin.json is authoritative when present; its official default is true.
      return true;
    } catch { /* JSON inválido: continuar con skin.ini como fallback */ }
  }
  const ini = Object.entries(files)
    .filter(([name]) => /(^|\/)skin\.ini$/i.test(name))
    .sort((a, b) => a[0].split('/').length - b[0].split('/').length)[0]?.[1];
  if (!ini) return fallback;
  const m = /^\s*layeredhitsounds\s*:\s*(\S+)/im.exec(new TextDecoder().decode(ini));
  if (!m) return fallback;
  return m[1] === '1' || m[1]!.toLowerCase() === 'true';
}
