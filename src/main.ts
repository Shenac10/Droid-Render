import { watchLanguage } from './i18n';
import { defaultSkinBytes } from './defaultSkin';
import { checkForUpdate } from './updateCheck';
import { loadOnlineBoard } from './replay/onlineLeaderboard';
import { Texture } from 'pixi.js';
import { parseBeatmap } from './beatmap/parser';
import { findFile, readOsz, type OszContents } from './beatmap/osz';
import type { Beatmap } from './beatmap/types';
import { demoBeatmapText } from './demo';
import { AudioPlayer } from './engine/audio';
import { cuesForEvent, sliderLoopSample } from './audioPlan';
import { PlaybackClock } from './engine/clock';
import { resultsSecondsOf } from './engine/gameplayConfig';
import { PlayfieldRenderer } from './engine/renderer';
import { DroidSkin } from './engine/skin';
import { generateAutoplay } from './replay/autoplay';
import { computeModEffects, type ModEffects } from './replay/mods';
import { buildScene, pickDifficulty, sceneBounds, sceneTimeline, type SoundScheduleEvent } from './session';
import type { ResultsData } from './replay/results';
import { parseReplayFile, replayRate, type OdrReplay } from './replay/odr';
import { CursorTrack, FingerTrack, type ReplayFrame } from './replay/types';
import { md5 } from './util/md5';
import { fetchBeatmapForReplay, hasDifficulty } from './replay/beatmapFetch';
import { setupOptionsPanel } from './settings';
import { storyboardSetup } from './engine/storyboard';
import { setupHudEditor } from './hudEditor';
import { setupExportUi } from './export/ui';
import { setupUi } from './ui';

declare const __APP_VERSION__: string;

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Falta #${id}`);
  return el as T;
};

async function main(): Promise<void> {
  setupUi();
  void checkForUpdate(__APP_VERSION__);
  const renderer = await PlayfieldRenderer.create($('stage'));
  const clock = new PlaybackClock();
  const audio = new AudioPlayer();

  const seek = $<HTMLInputElement>('seek');
  const info = $('info');
  const status = $('status');
  const mapInput = $<HTMLInputElement>('beatmap');
  const replayInput = $<HTMLInputElement>('replay');
  const rateSel = $<HTMLSelectElement>('rate');
  const skinInput = $<HTMLInputElement>('skin');
  let skin: DroidSkin | null = null;
  let skinBytes: Uint8Array | null = null;
  let forcedMods: { acronym: string }[] | undefined;
  let previousRenderTime = -Infinity;
  let soundSchedule: SoundScheduleEvent[] = [];

  let map: Beatmap | null = null;
  let endMs = 0;
  let startMs = 0;
  let sceneEffects: ModEffects | null = null;
  let results: ResultsData | null = null;
  let isDemo = true;

  // Fuentes cargadas por el usuario
  let bundle: OszContents | null = null;
  let looseOsu: Uint8Array | null = null;
  let resolvedOsuBytes: Uint8Array | null = null;
  let resolvedForHash: string | null = null;
  let replay: OdrReplay | null = null;
  // true si el mapa actual se descargó solo; uno cargado a mano nunca se sustituye.
  let autoMap = false;
  let loadSeq = 0;

  const syncAudio = (): void => {
    if (clock.playing) audio.start(clock.now(), clock.rate);
    else audio.stop();
  };
  audio.onReady = syncAudio;

  const preloadCustomSamples = async (targetSkin: DroidSkin, targetMap: Beatmap, source: OszContents | null): Promise<void> => {
    if (!source) { targetSkin.clearMapSamples(); return; }
    const board = storyboardSetup({ map: targetMap, soundSchedule: [], sections: [] }, source.files);
    const failed = storyboardSetup({ map: targetMap, soundSchedule: [], sections: [{ at: -Infinity, pass: false }] }, source.files);
    const filenames = [...new Set([...targetMap.hitObjects.map((object) => object.customSampleFilename), ...board.filenames, ...failed.filenames].filter(Boolean))];
    await targetSkin.preloadMapSamples(source.files, filenames);
  };

  /** Línea de tiempo y rango según las opciones actuales (escena y duración de los resultados). */
  const applyBounds = (): void => {
    if (!map || !sceneEffects) return;
    const seconds = results ? resultsSecondsOf(renderer.gameplay) : 0;
    renderer.setTimeline(sceneTimeline(map, sceneEffects, seconds, renderer.gameplay));
    ({ startMs, endMs } = sceneBounds(map, sceneEffects, renderer.gameplay.sceneStyle, seconds, renderer.gameplay));
  };

  const showMap = async (m: Beatmap, from: OszContents | null, frames: ReplayFrame[], fingers: FingerTrack | null = null, fx: ModEffects | null = null, sceneResults: ResultsData | null = null): Promise<void> => {
    map = m;
    results = sceneResults;
    renderer.setScene(m, new CursorTrack(frames), fingers, fx);

    // El mapa demo no tiene mods: valen los efectos que ya aplica el renderer.
    const effects = fx ?? computeModEffects(m.difficulty, []);
    sceneEffects = effects;
    renderer.setResults(results);
    applyBounds();

    audio.clear();
    // Solo Nightcore cambia el tono de la canción; DT, HT, CS y el selector de velocidad lo conservan.
    audio.nightcore = fx?.applied.includes('NC') ?? false;
    skin?.stopAllSliderLoops();
    if (from && m.audioFilename) {
      const bytes = findFile(from, m.audioFilename);
      if (bytes) {
        try {
          await audio.load(bytes.slice().buffer as ArrayBuffer);
        } catch (e) {
          console.warn('No se pudo decodificar el audio', e);
        }
      }
    }
    renderer.setBackground(null);
    if (from && m.background) {
      const bytes = findFile(from, m.background);
      if (bytes) {
        try {
          const bmp = await createImageBitmap(new Blob([bytes.slice().buffer as ArrayBuffer]));
          renderer.setBackground(Texture.from(bmp));
        } catch (e) {
          console.warn('No se pudo cargar el fondo', e);
        }
      }
    }
    await renderer.loadStoryboard(m.events ?? '', from?.files ?? null);
    if (from && m.video) await renderer.loadVideo(findFile(from, m.video.file), m.video.offset);
    clock.pause();
    clock.seek(startMs);
    previousRenderTime = startMs;
    audio.stop();
    audio.prepare(clock.rate);
  };

  /** Combina beatmap + replay según lo cargado, eligiendo la dificultad por MD5. */
  let onlineFor: import('./replay/odr').OdrReplay | null = null;
  let online: Awaited<ReturnType<typeof loadOnlineBoard>> | null = null;
  const refresh = async (): Promise<void> => {
    const seq = ++loadSeq;
    let fetchError = '';
    const current = replay;
    if (current && !looseOsu && (!bundle || (autoMap && !hasDifficulty(bundle, current.beatmapMD5)))) {
      try {
        const found = await fetchBeatmapForReplay(current.beatmapMD5, !!currentOptions().backgroundVideo, (text) => { if (seq === loadSeq) status.textContent = text; });
        if (seq !== loadSeq) return; // mientras tanto se cargó otro archivo
        bundle = found;
        autoMap = true;
      } catch (e) {
        if (seq !== loadSeq) return;
        bundle = null;
        autoMap = false;
        fetchError = `No se pudo obtener el mapa solo: ${e instanceof Error ? e.message : String(e)}. Cárgalo a mano (.osz)`;
      }
    }
    if (replay !== onlineFor) {
      onlineFor = replay;
      online = replay ? await loadOnlineBoard(replay) : null;
      await renderer.setOnlineBoard(online?.board ?? null);
    }
    const notes: string[] = online ? [online.note, renderer.photoNote(online.board)].filter(Boolean) : [];
    if (seq !== loadSeq) return;
    if (autoMap && bundle) notes.push('mapa descargado automáticamente');
    let osuBytes: Uint8Array | null = null;

    if (bundle) {
      const picked = pickDifficulty(bundle, replay);
      if (!picked) {
        status.textContent = 'El .osz no contiene dificultades (.osu)';
        return;
      }
      osuBytes = picked.bytes;
      notes.push(...picked.notes);
    } else if (looseOsu) {
      osuBytes = looseOsu;
      if (replay) {
        notes.push(
          md5(looseOsu) === replay.beatmapMD5 ? 'MD5 del .osu coincide con el replay' : '⚠ el MD5 del .osu no coincide con el replay',
        );
      }
    }

    if (replay) {
      const rate = replayRate(replay.mods);
      const mods = replay.mods.map((m) => m.acronym).join(',') || 'sin mods';
      notes.unshift(
        `Replay de ${replay.playerName} · ${replay.stats.maxCombo}x · ${mods}` +
          (rate !== 1 ? ` · velocidad ×${rate}` : ''),
      );
      // Los tiempos del replay están en tiempo de beatmap (verificado): basta con acelerar el reloj.
      if (![...rateSel.options].some((o) => Number(o.value) === rate)) {
        const opt = document.createElement('option');
        opt.value = String(rate);
        opt.textContent = `${rate}x (replay)`;
        rateSel.appendChild(opt);
      }
      rateSel.value = String(rate);
      clock.setRate(rate);
    }

    if (!osuBytes && replay) {
      const hash = replay.beatmapMD5.toLowerCase();
      if (resolvedForHash !== hash) {
        resolvedForHash = hash;
        resolvedOsuBytes = null;
        try {
          status.textContent = 'Buscando el beatmap por MD5…';
          const response = await fetch(`https://mirror.hinamizawa.ai/v3/osu/beatmaps/osu/by-md5/${encodeURIComponent(hash)}`, { signal: AbortSignal.timeout(12_000) });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const downloaded = new Uint8Array(await response.arrayBuffer());
          if (md5(downloaded).toLowerCase() !== hash) throw new Error('El MD5 del archivo descargado no coincide');
          resolvedOsuBytes = downloaded;
        } catch (error) {
          console.warn('No se pudo resolver el beatmap por MD5:', error);
        }
      }
      if (resolvedOsuBytes) {
        osuBytes = resolvedOsuBytes;
        notes.push('Beatmap recuperado automáticamente por MD5 (solo el .osu: sin audio ni fondo)');
      }
    }

    if (!osuBytes) {
      if (fetchError) notes.push(fetchError);
      else if (replay) notes.push('No se encontró el beatmap por MD5; puedes cargar el .osz o .osu manualmente');
      status.textContent = notes.join(' · ');
      return;
    }

    // ?mods=HD,FL,HR fuerza mods (previsualizar sin un replay que los tenga)
    const forcedParam = new URLSearchParams(location.search).get('mods');
    const mods = forcedParam ? forcedParam.split(',').filter(Boolean).map((acronym) => ({ acronym: acronym.toUpperCase() })) : (replay?.mods ?? []);
    forcedMods = forcedParam ? mods : undefined;
    const scene = buildScene(osuBytes, replay, mods);
    const { map: m, fx } = scene;
    if (forcedParam) clock.setRate(fx.rate);
    if (replay || forcedParam) notes.push(`mods aplicados: ${fx.applied.join(',') || 'ninguno'}${fx.ignored.length ? ` · sin efecto visual: ${fx.ignored.join(',')}` : ''}`);
    isDemo = false;
    if (!replay) notes.push('Cursor de autoplay sintético (sin replay)');
    status.textContent = notes.join(' · ');
    if (skin) await preloadCustomSamples(skin, m, bundle);
    await showMap(m, bundle, scene.frames, scene.fingers, fx, scene.results);
    renderer.setJudgments(scene.judgments);
    renderer.setStats(scene.stats);
    renderer.setStrainGraph(scene.strain);
    renderer.setPp(scene.pp);
    renderer.setSections(scene.sections);
    soundSchedule = scene.soundSchedule;
    if (bundle && renderer.gameplay.storyboard) {
      const board = storyboardSetup(scene, bundle.files);
      soundSchedule = [...soundSchedule, ...board.sounds].sort((a, b) => a.time - b.time);
      await renderer.loadStoryboard(m.events ?? '', bundle.files, board);
    }
  };

  watchLanguage(document.body, $<HTMLSelectElement>('lang'));
  const demo = parseBeatmap(demoBeatmapText());
  await showMap(demo, null, generateAutoplay(demo).frames);
  status.textContent = 'Mapa demo con autoplay sintético. Carga un .osz y un replay .edr/.odr.';

  // ?t=<ms> salta a un instante concreto (útil para capturas y depuración)
  const t0 = new URLSearchParams(location.search).get('t');
  if (t0 !== null && Number.isFinite(Number(t0))) clock.seek(Number(t0));

  // Sin skin elegida se usa la predeterminada de osu!droid.
  void defaultSkinBytes().then(async (bytes) => {
    if (!bytes) return;
    const loaded = await DroidSkin.load(bytes);
    await loaded.preloadSounds(bytes);
    if (skin) return; // el usuario cargó la suya mientras tanto
    if (map) await preloadCustomSamples(loaded, map, bundle);
    skin = loaded; skinBytes = bytes; renderer.setSkin(skin);
  });

  skinInput.addEventListener('change', async () => {
    const file = skinInput.files?.[0]; if (!file) return;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const loaded = await DroidSkin.load(bytes);
      await loaded.preloadSounds(bytes);
      if (map) await preloadCustomSamples(loaded, map, bundle);
      skin?.stopAllSliderLoops();
      skin = loaded; skinBytes = bytes; renderer.setSkin(skin);
      status.textContent = `Skin cargado: ${skin.name}${skin.version ? ` · v${skin.version}` : ''} · ${skin.textures.size} texturas · ${skin.soundCount} hitsounds · formato ${file.name.toLowerCase().endsWith('.osk') ? '.osk' : '.zip'}`;
    } catch (e) { status.textContent = `No se pudo cargar el skin: ${e instanceof Error ? e.message : String(e)}`; }
  });

  const currentOptions = setupOptionsPanel($('options'), (options) => {
    renderer.setOptions(options);
    // Si la vista previa está al principio, sigue al principio aunque cambie la duración de la intro.
    const atStart = !clock.playing && clock.now() <= startMs;
    applyBounds();
    if (atStart) clock.seek(startMs);
  });

  setupHudEditor(renderer, { toggle: $('hudEdit'), tools: $('hudTools'), store: $<HTMLTextAreaElement>('hudPositions') });

  setupExportUi({
    status,
    // Exportar no debe competir con la reproducción en vivo (audio y hitsounds).
    beforeStart: () => { clock.pause(); skin?.stopAllSliderLoops(); audio.stop(); renderer.app.stop(); },
    afterEnd: () => renderer.app.start(),
    getSources: () => (bundle || looseOsu || resolvedOsuBytes ? { bundle, looseOsu: looseOsu ?? resolvedOsuBytes, replay, online: online?.board, skinBytes, mods: forcedMods, options: currentOptions() } : null),
  });

  $('play').addEventListener('click', () => {
    if (clock.playing) { clock.pause(); skin?.stopAllSliderLoops(); }
    else {
      if (clock.now() >= endMs) clock.seek(startMs);
      clock.play();
    }
    syncAudio();
  });

  seek.addEventListener('input', () => {
    const f = Number(seek.value) / Number(seek.max);
    clock.seek(startMs + f * (endMs - startMs));
    skin?.stopAllSliderLoops();
    previousRenderTime = clock.now();
    syncAudio();
  });

  rateSel.addEventListener('change', () => {
    clock.setRate(Number(rateSel.value));
    audio.prepare(clock.rate);
    skin?.stopAllSliderLoops();
    syncAudio();
  });

  mapInput.addEventListener('change', async () => {
    const file = mapInput.files?.[0];
    if (!file) return;
    const data = new Uint8Array(await file.arrayBuffer());
    try {
      if (file.name.toLowerCase().endsWith('.osz')) {
        bundle = readOsz(data);
        looseOsu = null;
      } else {
        bundle = null;
        looseOsu = data;
      }
      autoMap = false;
      await refresh();
    } catch (e) {
      status.textContent = `No se pudo leer el beatmap: ${e instanceof Error ? e.message : String(e)}`;
    }
  });

  replayInput.addEventListener('change', async () => {
    const file = replayInput.files?.[0];
    if (!file) return;
    try {
      replay = parseReplayFile(new Uint8Array(await file.arrayBuffer())).replay;
      await refresh();
    } catch (e) {
      replay = null;
      status.textContent = `No se pudo leer el replay: ${e instanceof Error ? e.message : String(e)}`;
    }
  });

  renderer.app.ticker.add(() => {
    if (!map) return;
    let t = clock.now();
    if (clock.playing && t >= endMs) {
      clock.pause();
      clock.seek(endMs);
      audio.stop();
      skin?.stopAllSliderLoops();
      t = endMs;
    }
    void renderer.seekVideo(t);
    renderer.render(t);
    if (clock.playing && t >= previousRenderTime && soundSchedule.some((e) => e.kind === 'comboBreak' && e.time > previousRenderTime && e.time <= t)
      && !skin?.providesSound('combobreak')) audio.playComboBreak();
    if (clock.playing && map && skin && t >= previousRenderTime) {
      for (const event of soundSchedule) {
        if (event.time <= previousRenderTime || event.time > t) continue;
        if (!renderer.gameplay.showSectionResult && (event.kind === 'sectionPass' || event.kind === 'sectionFail')) continue;
        const obj = event.object;
        const slider = obj.kind === 'slider' ? obj : null;
        const edgeIndex = event.edgeIndex ?? 0;
        if (event.kind === 'head' && slider) {
          const set = (slider.sampleSet === 1 || slider.sampleSet === 2 || slider.sampleSet === 3 ? slider.sampleSet : 0) as 0 | 1 | 2 | 3;
          void skin.ensureSliderLoop(event.objectIndex, 1, set, obj.sampleIndex, obj.sampleVolume / 100, sliderLoopSample(obj.hitSound));
        }
        if (event.kind === 'edge' && slider && edgeIndex === slider.slides) skin.stopSliderLoop(event.objectIndex);
        // La elección de muestras es la misma que usa el mezclador offline (src/audioPlan.ts).
        for (const cue of cuesForEvent(event, skin.config.layeredHitSounds)) {
          const ref = cue.sample;
          if (ref.type === 'skinSound') void skin.playSkinSound(ref.name);
          else if (ref.type === 'custom') void skin.playCustomSample(ref.filename, 1, cue.volume);
          else if (ref.sample === 'slidertick') void skin.playSliderSample('slidertick', 1, ref.set, ref.index, cue.volume);
          else void skin.playHitSound(ref.sample.slice(3) as 'normal' | 'whistle' | 'finish' | 'clap', 1, ref.set, ref.index, cue.volume);
        }
      }
      // Reconcile loop samples against the current playback position. A seek,
      // resume or dropped frame must not leave a slider loop silent or stuck.
      const activeLoops = new Set<number>();
      for (const event of soundSchedule) {
        if (event.kind === 'spinnerStart' && event.object.kind === 'spinner' && t >= event.object.time && t < event.object.endTime) {
          activeLoops.add(event.objectIndex);
          void skin.ensureSliderLoop(event.objectIndex, 1, 0, 0, 1, 'spinnerspin');
        }
        if (event.kind !== 'head' || event.object.kind !== 'slider') continue;
        const slider = event.object;
        if (t < slider.time || t >= slider.endTime) continue;
        activeLoops.add(event.objectIndex);
        const set = (slider.sampleSet === 1 || slider.sampleSet === 2 || slider.sampleSet === 3 ? slider.sampleSet : 0) as 0 | 1 | 2 | 3;
        void skin.ensureSliderLoop(event.objectIndex, 1, set, slider.sampleIndex, slider.sampleVolume / 100, sliderLoopSample(slider.hitSound));
      }
      skin.stopSliderLoopsExcept(activeLoops);
    }
    previousRenderTime = t;
    seek.value = String(Math.round(((t - startMs) / Math.max(1, endMs - startMs)) * Number(seek.max)));
    const text = `${(t / 1000).toFixed(1)} s · ${map.artist} - ${map.title} [${map.version}] · ${map.hitObjects.length} objetos${isDemo ? ' (demo)' : ''}`;
    if (info.textContent !== text) info.textContent = text; // sin tocar el DOM en cada fotograma
  });
}

void main();
