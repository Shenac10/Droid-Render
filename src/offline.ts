/**
 * Sesión de render determinista para el worker de vídeo.
 *
 * El reproductor interactivo avanza con un reloj de pared; aquí no hay reloj: cada fotograma `i` se dibuja en el
 * instante de beatmap `startMs + i · (1000/fps) · velocidad`, sin depender del ticker de PixiJS ni de `requestAnimationFrame`.
 * El worker (Node + Chromium) llama a `droidOffline.load()` una vez y luego a `renderFrame(i)` para cada fotograma.
 */
import { Texture } from 'pixi.js';
import { adaptiveSamples, blurSamples } from './export/motionBlur';
import { findFile, readOsz, type OszContents } from './beatmap/osz';
import type { OnlineBoard } from './replay/onlineLeaderboard';
import type { RenderOptions } from './settings';
import { resultsSecondsOf } from './engine/gameplayConfig';
import { storyboardSetup } from './engine/storyboard';
import { PlayfieldRenderer, VIEW_H, VIEW_W } from './engine/renderer';
import { DroidSkin } from './engine/skin';
import { parseReplayFile, type Mod, type OdrReplay } from './replay/odr';
import { CursorTrack } from './replay/types';
import { buildScene, frameCountFor, frameTimeMs, pickDifficulty, sceneBounds, sceneTimeline, type SessionScene } from './session';

export interface OfflineInfo {
  title: string;
  artist: string;
  version: string;
  player: string | null;
  mods: string;
  /** Velocidad de la música respecto al tiempo de beatmap (DT/NC 1,5; HT 0,75…). */
  rate: number;
  startMs: number;
  endMs: number;
  fps: number;
  frameCount: number;
  /** Duración del vídeo final en ms (ya dividida por la velocidad). */
  durationMs: number;
  objectCount: number;
  width: number;
  height: number;
  hasSkin: boolean;
  notes: string[];
}

export type FrameFormat = 'jpeg' | 'png';

const bytesFrom = async (url: string): Promise<Uint8Array> => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`No se pudo cargar ${url} (${res.status})`);
  return new Uint8Array(await res.arrayBuffer());
};

/** Fuentes ya en memoria: lo que tiene la interfaz web (el worker pasa URLs y usa `load`). */
export interface SceneSources {
  /** `.osz` cargado; null si solo hay un `.osu` suelto. */
  bundle: OszContents | null;
  looseOsu: Uint8Array | null;
  replay: OdrReplay | null;
  /** Marcador del mapa descargado, si el replay figura en él. */
  online?: OnlineBoard | null;
  /** Bytes de la skin (.zip/.osk); null = sin skin. */
  skinBytes: Uint8Array | null;
  /** Opciones del panel; sin ellas se usan las predeterminadas. */
  options?: RenderOptions;
  /** Fuerza mods (previsualizar sin replay); por defecto, los del replay. */
  mods?: Mod[];
}

export class OfflineSession {
  private renderer: PlayfieldRenderer | null = null;
  private scene: SessionScene | null = null;
  private replay: OdrReplay | null = null;
  private skin: DroidSkin | null = null;
  private info: OfflineInfo | null = null;
  private scale = 1;
  private bundle: OszContents | null = null;
  private blend: HTMLCanvasElement | null = null;

  async init(opts: { scale?: number; host?: HTMLElement } = {}): Promise<void> {
    this.scale = opts.scale ?? 1;
    const host = opts.host ?? document.getElementById('stage');
    if (!host) throw new Error('Falta #stage');
    this.renderer = await PlayfieldRenderer.create(host, { resolution: this.scale, preserveDrawingBuffer: true, autoStart: false });
    this.renderer.app.ticker.stop();
  }

  /** Carga beatmap (.osz), replay y skin opcional desde URLs locales servidas por el worker. */
  async load(urls: { osz: string; replay: string | null; skin: string | null; options?: RenderOptions }, fps: number): Promise<OfflineInfo> {
    const bundle = readOsz(await bytesFrom(urls.osz));
    const replay = urls.replay ? parseReplayFile(await bytesFrom(urls.replay)).replay : null;
    const skinBytes = urls.skin ? await bytesFrom(urls.skin) : null;
    return this.loadSources({ bundle, looseOsu: null, replay, skinBytes, options: urls.options }, fps);
  }

  /** Igual que `load`, con las fuentes ya en memoria (interfaz web). */
  async loadSources(src: SceneSources, fps: number): Promise<OfflineInfo> {
    const renderer = this.renderer;
    if (!renderer) throw new Error('Llama a init() primero');
    const bundle: OszContents = src.bundle ?? { files: new Map(), difficulties: [] };
    this.bundle = bundle;
    this.replay = src.replay;
    let osuBytes: Uint8Array;
    let pickNotes: string[] = [];
    if (src.bundle) {
      const picked = pickDifficulty(src.bundle, this.replay);
      if (!picked) throw new Error('El .osz no contiene dificultades (.osu)');
      osuBytes = picked.bytes;
      pickNotes = picked.notes;
    } else if (src.looseOsu) osuBytes = src.looseOsu;
    else throw new Error('Falta el beatmap (.osz o .osu)');

    const mods = src.mods ?? this.replay?.mods ?? [];
    const scene = buildScene(osuBytes, this.replay, mods);
    this.scene = scene;
    const notes = [...pickNotes, ...scene.notes];

    this.skin?.stopAllSliderLoops();
    this.skin = null;
    if (src.skinBytes) {
      const skinBytes = src.skinBytes;
      const skin = await DroidSkin.load(skinBytes);
      await skin.preloadSounds(skinBytes);
      const filenames = [...new Set(scene.map.hitObjects.map((o) => o.customSampleFilename).filter(Boolean))];
      await skin.preloadMapSamples(bundle.files, filenames);
      this.skin = skin;
    }
    renderer.setOptions(src.options ?? {});
    renderer.setSkin(this.skin);
    renderer.setScene(scene.map, new CursorTrack(scene.frames), scene.fingers, scene.fx);
    renderer.setJudgments(scene.judgments);
    renderer.setStats(scene.stats);
    renderer.setStrainGraph(scene.strain);
    renderer.setPp(scene.pp);
    renderer.setSections(scene.sections);

    const resultsSeconds = scene.results ? resultsSecondsOf(renderer.gameplay) : 0;
    renderer.setResults(scene.results);
    await renderer.setOnlineBoard(src.online ?? null);
    renderer.setTimeline(sceneTimeline(scene.map, scene.fx, resultsSeconds, renderer.gameplay));
    renderer.setBackground(null);
    if (scene.map.background) {
      const bg = findFile(bundle, scene.map.background);
      if (bg) {
        try {
          renderer.setBackground(Texture.from(await createImageBitmap(new Blob([bg.slice().buffer as ArrayBuffer]))));
        } catch {
          notes.push('⚠ no se pudo decodificar el fondo del mapa');
        }
      }
    }
    const board = storyboardSetup(scene, bundle.files);
    if (renderer.gameplay.storyboard) scene.soundSchedule = [...scene.soundSchedule, ...board.sounds].sort((a, b) => a.time - b.time);
    await renderer.loadStoryboard(scene.map.events ?? '', bundle.files, board);
    const video = scene.map.video;
    if (video && renderer.gameplay.backgroundVideo && !(await renderer.loadVideo(findFile(bundle, video.file), video.offset))) {
      notes.push('⚠ no se pudo decodificar el vídeo del mapa');
    }

    const { startMs, endMs } = sceneBounds(scene.map, scene.fx, renderer.gameplay.sceneStyle, resultsSeconds, renderer.gameplay);
    const rate = scene.fx.rate;
    const durationMs = (endMs - startMs) / rate;
    const info: OfflineInfo = {
      title: scene.map.title,
      artist: scene.map.artist,
      version: scene.map.version,
      player: this.replay?.playerName ?? null,
      mods: mods.map((m) => m.acronym).join('') || 'NM',
      rate,
      startMs,
      endMs,
      fps,
      frameCount: frameCountFor(startMs, endMs, fps, rate),
      durationMs,
      objectCount: scene.map.hitObjects.length,
      width: Math.round(VIEW_W * this.scale),
      height: Math.round(VIEW_H * this.scale),
      hasSkin: this.skin !== null,
      notes,
    };
    this.info = info;
    return info;
  }

  /** Instante de beatmap (ms) que corresponde al fotograma `i`. */
  timeOfFrame(i: number): number {
    if (!this.info) throw new Error('Llama a load() primero');
    return frameTimeMs(i, this.info.fps, this.info.startMs, this.info.rate);
  }

  /** Dibuja el fotograma `i` y devuelve la imagen en base64 (sin el prefijo `data:`). */
  renderFrame(i: number, format: FrameFormat = 'jpeg', quality = 0.95): string {
    const renderer = this.renderer;
    if (!renderer || !this.info) throw new Error('Llama a init() y load() primero');
    renderer.render(Math.min(this.timeOfFrame(i), this.info.endMs));
    renderer.app.render();
    const url = renderer.app.canvas.toDataURL(format === 'png' ? 'image/png' : 'image/jpeg', quality);
    return url.slice(url.indexOf(',') + 1);
  }

  /** Dibuja el fotograma `i` en el canvas de la sesión (para codificar sin pasar por base64). */
  async prepareFrame(i: number): Promise<void> {
    await this.renderer?.seekVideo(this.timeOfFrame(i));
  }

  drawFrame(i: number): HTMLCanvasElement {
    const renderer = this.renderer;
    if (!renderer || !this.info) throw new Error('Llama a init() y load() primero');
    renderer.render(Math.min(this.timeOfFrame(i), this.info.endMs));
    renderer.app.render();
    return renderer.app.canvas as HTMLCanvasElement;
  }

  /**
   * Fotograma `i` con motion blur: dibuja `samples` subfotogramas y los mezcla en un canvas 2D. Con 1 muestra
   * copia el fotograma normal. Devuelve siempre el mismo canvas, así que el codificador puede quedarse con él.
   */
  drawBlendedFrame(i: number, samples: number): HTMLCanvasElement {
    const renderer = this.renderer;
    if (!renderer || !this.info) throw new Error('Llama a init() y load() primero');
    const source = renderer.app.canvas as HTMLCanvasElement;
    this.blend ??= document.createElement('canvas');
    if (this.blend.width !== source.width || this.blend.height !== source.height) {
      this.blend.width = source.width;
      this.blend.height = source.height;
    }
    const g = this.blend.getContext('2d', { alpha: false })!;
    for (const s of blurSamples(adaptiveSamples(samples, this.cursorMovement(i)))) {
      const t = Math.max(this.info.startMs, Math.min(this.timeOfFrame(i + s.offset), this.info.endMs));
      renderer.render(t);
      renderer.app.render();
      g.globalAlpha = s.alpha;
      g.drawImage(source, 0, 0);
    }
    return this.blend;
  }

  /** Mayor recorrido de un cursor durante el fotograma `i`, en píxeles de salida. */
  private cursorMovement(i: number): number {
    const scene = this.scene!;
    const times = [-0.5, -0.25, 0, 0.25, 0.5].map((d) => this.timeOfFrame(i + d));
    const track = new CursorTrack(scene.frames);
    const paths = scene.fingers
      ? Array.from({ length: scene.fingers.count }, (_, id) => times.map((t) => scene.fingers!.fingerAt(id, t)))
      : [times.map((t) => track.cursorAt(t))];
    let max = 0;
    for (const path of paths) {
      let length = 0;
      for (let k = 1; k < path.length; k++) {
        const a = path[k - 1], b = path[k];
        if (a && b) length += Math.hypot(b.x - a.x, b.y - a.y);
      }
      max = Math.max(max, length);
    }
    // osu!píxeles → píxeles de salida (el campo de 480 de alto ocupa toda la pantalla).
    return max * ((VIEW_H * this.scale) / 480);
  }

  /** Libera el contexto WebGL y el canvas. */
  destroy(): void {
    this.skin?.stopAllSliderLoops();
    this.renderer?.app.destroy(true, { children: true });
    this.renderer = null;
  }

  get frames(): number { return this.info?.frameCount ?? 0; }
  get bundleRef(): OszContents | null { return this.bundle; }
  get replayRef(): OdrReplay | null { return this.replay; }
  get infoRef(): OfflineInfo | null { return this.info; }
  get sceneRef(): SessionScene | null { return this.scene; }
  get skinRef(): DroidSkin | null { return this.skin; }
}

// Solo la página `offline.html` (worker de vídeo) publica la sesión global; el exportador web crea la suya.
if (document.getElementById('stage') && location.pathname.endsWith('offline.html')) {
  const droidOffline = new OfflineSession();
  (window as unknown as { droidOffline: OfflineSession }).droidOffline = droidOffline;
  (window as unknown as { droidOfflineReady: boolean }).droidOfflineReady = true;
}
