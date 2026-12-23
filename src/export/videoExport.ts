/**
 * Exportación de vídeo en el navegador, al estilo danser: el replay se dibuja fotograma a fotograma (no en tiempo real),
 * así que el resultado no depende de la potencia del equipo ni de cuántos fps pida el usuario. Cada fotograma `i`
 * corresponde al instante de beatmap `startMs + i·(1000/fps)·velocidad` (mismo `frameTimeMs` que el worker).
 *
 * Vídeo: WebCodecs (H.264 si el navegador lo codifica; si no VP9/AV1) → MP4 con `mediabunny`.
 * Audio: canción + hitsounds mezclados con el mismo núcleo que el worker (`mixScene`) y codificados en AAC/Opus.
 */
import {
  AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output,
  getFirstEncodableAudioCodec, getFirstEncodableVideoCodec,
  type AudioCodec, type VideoCodec,
} from 'mediabunny';
import { mixScene, type AudioMixStats } from '../audio/mixCore';
import { limitPeaks } from '../audio/dsp';
import { CHANNELS, SAMPLE_RATE } from '../audio/pcm';
import { OfflineSession, type OfflineInfo, type SceneSources } from '../offline';
import { webDecoder } from './webDecoder';

export const MIN_FPS = 1;
export const MAX_FPS = 240;
export const FPS_PRESETS = [30, 60, 120, 144, 240] as const;

export interface ResolutionPreset { label: string; scale: number; width: number; height: number }
export const RESOLUTIONS: ResolutionPreset[] = [
  // El primero es el predeterminado: 1080p, como la grabación de danser.
  { label: '1080p (1920×1080)', scale: 1.5, width: 1920, height: 1080 },
  { label: '720p (1280×720)', scale: 1, width: 1280, height: 720 },
];

/** Valida y normaliza los fps pedidos: entero (o decimal, p. ej. 59,94) dentro de [MIN_FPS, MAX_FPS]. */
export function parseFps(raw: unknown): { fps: number; error?: string } {
  const n = typeof raw === 'string' ? Number(raw.replace(',', '.')) : typeof raw === 'number' ? raw : NaN;
  if (!Number.isFinite(n)) return { fps: 60, error: 'Los fps deben ser un número.' };
  if (n < MIN_FPS || n > MAX_FPS) return { fps: Math.min(MAX_FPS, Math.max(MIN_FPS, n)), error: `Los fps deben estar entre ${MIN_FPS} y ${MAX_FPS}.` };
  return { fps: Math.round(n * 100) / 100 };
}

/**
 * Bitrate de vídeo (bps): 0,06 bits por píxel y fotograma. Una escena de replay (fondo oscurecido y casi quieto)
 * comprime bien: 1080p60 ≈ 7,5 Mbps y 1080p120 ≈ 15 Mbps. Si se ven bloques, subir BITS_PER_PIXEL.
 */
const BITS_PER_PIXEL = 0.06;
export function videoBitrate(width: number, height: number, fps: number): number {
  const bps = width * height * fps * BITS_PER_PIXEL;
  return Math.round(Math.min(20_000_000, Math.max(1_200_000, bps)));
}

export type ExportPhase = 'loading' | 'audio' | 'video' | 'finalizing' | 'done';

export interface ExportProgress {
  phase: ExportPhase;
  /** 0..1 dentro de la fase. */
  fraction: number;
  /** 0..1 total aproximado. */
  overall: number;
  frame?: number;
  frames?: number;
  message: string;
}

export interface ExportRequest {
  sources: SceneSources;
  fps: number;
  resolution: ResolutionPreset;
  /** Subfotogramas por fotograma para el motion blur (1 = sin desenfoque). */
  blurSamples?: number;
  /** Solo exporta los primeros N segundos de vídeo (vista previa rápida). */
  maxSeconds?: number;
  signal?: AbortSignal;
  onProgress?: (p: ExportProgress) => void;
}

export interface ExportResult {
  blob: Blob;
  filename: string;
  info: OfflineInfo;
  videoCodec: VideoCodec;
  audioCodec: AudioCodec | null;
  audio: AudioMixStats;
  seconds: number;
}

const safeName = (s: string): string => s.replace(/[^\p{L}\p{N} ._-]+/gu, '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'render';

export function exportFilename(info: Pick<OfflineInfo, 'artist' | 'title' | 'version' | 'player' | 'mods'>, fps: number, height: number): string {
  const base = `${info.player ? `${info.player} - ` : ''}${info.artist} - ${info.title} [${info.version}] ${info.mods} ${height}p${fps}`;
  return `${safeName(base)}.mp4`;
}

const abortError = (): DOMException => new DOMException('Exportación cancelada', 'AbortError');

/** Cede el hilo para que la página responda. `MessageChannel` no se frena en segundo plano como `setTimeout`. */
const yieldToUi = (): Promise<void> => new Promise((resolve) => {
  const channel = new MessageChannel();
  channel.port1.onmessage = () => { channel.port1.close(); resolve(); };
  channel.port2.postMessage(null);
});

export async function exportVideo(req: ExportRequest): Promise<ExportResult> {
  const t0 = performance.now();
  const { fps, resolution, signal } = req;
  const check = (): void => { if (signal?.aborted) throw abortError(); };
  const report = (phase: ExportPhase, fraction: number, message: string, extra: Partial<ExportProgress> = {}): void => {
    const weight = { loading: [0, 0.05], audio: [0.05, 0.2], video: [0.2, 0.98], finalizing: [0.98, 1], done: [1, 1] }[phase];
    req.onProgress?.({ phase, fraction, overall: weight[0]! + (weight[1]! - weight[0]!) * fraction, message, ...extra });
  };

  if (typeof VideoEncoder === 'undefined') throw new Error('Este navegador no tiene WebCodecs (VideoEncoder). Usa Chrome, Edge o Opera actualizados.');
  const parsed = parseFps(fps);
  if (parsed.error) throw new Error(parsed.error);

  report('loading', 0, 'Preparando escena…');
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-99999px;top:0;width:1px;height:1px;overflow:hidden;pointer-events:none';
  document.body.appendChild(host);
  const session = new OfflineSession();
  // En el móvil, si la pantalla se apaga el navegador frena o mata la exportación.
  let wakeLock: WakeLockSentinel | null = null;
  try {
    wakeLock = (await navigator.wakeLock?.request('screen').catch(() => null)) ?? null;
    await session.init({ scale: resolution.scale, host });
    const info = await session.loadSources(req.sources, fps);
    check();
    const bundle = session.bundleRef ?? { files: new Map(), difficulties: [] };
    const scene = session.sceneRef;
    if (!scene) throw new Error('No se pudo construir la escena.');

    // Códecs: el primero que este navegador sepa codificar a esta resolución y fps.
    const width = resolution.width, height = resolution.height;
    const bitrate = videoBitrate(width, height, fps);
    // Primero H.264 por hardware (mucho más rápido); si no existe, lo que el navegador sepa codificar.
    const config = { width, height, bitrate, frameRate: fps };
    const hardware = await VideoEncoder.isConfigSupported({ codec: 'avc1.640034', width, height, bitrate, framerate: fps, hardwareAcceleration: 'prefer-hardware' })
      .then((r) => r.supported === true, () => false);
    const videoCodec = hardware ? 'avc' : await getFirstEncodableVideoCodec(['avc', 'vp9', 'av1'], config);
    if (!videoCodec) throw new Error(`Este navegador no puede codificar vídeo a ${width}×${height} y ${fps} fps. Prueba una resolución o unos fps menores.`);
    const audioCodec = await getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: CHANNELS, sampleRate: SAMPLE_RATE, bitrate: 192_000 });

    // Audio.
    report('audio', 0, 'Mezclando audio…');
    const mix = await mixScene({
      scene, bundle, replay: req.sources.replay, options: req.sources.options, skinBytes: req.sources.skinBytes, decoder: webDecoder, signal,
      onProgress: (f) => report('audio', f, 'Mezclando audio…'),
    });
    check();
    const limit = limitPeaks(mix.track.data);
    if (limit.limited) mix.stats.notes.push(`limitador aplicado (pico ${limit.peak.toFixed(2)})`);

    const sink = (globalThis as { __droidSink?: string }).__droidSink;
    if (sink) {
      const blur = Math.max(1, Math.floor(req.blurSamples ?? 1));
      const total = req.maxSeconds && req.maxSeconds > 0 ? Math.min(info.frameCount, Math.floor(req.maxSeconds * fps) + 1) : info.frameCount;
      const socket = new WebSocket(sink);
      socket.binaryType = 'arraybuffer';
      await new Promise((ok, no) => { socket.onopen = ok; socket.onerror = no; });
      const send = async (command: string, body: string | BufferSource): Promise<void> => {
        const reply = new Promise<string>((ok, no) => {
          socket.onmessage = (e) => ok(String(e.data));
          socket.onclose = () => no(new Error('ffmpeg: se cerró la conexión'));
        });
        socket.send(command);
        socket.send(body);
        const answer = await reply;
        if (answer !== 'ok') throw new Error(`ffmpeg: ${answer}`);
      };
      const audioFrames = req.maxSeconds && req.maxSeconds > 0 ? Math.min(mix.track.frames, Math.ceil(req.maxSeconds * SAMPLE_RATE)) : mix.track.frames;
      await send('audio', new Float32Array(mix.track.data.subarray(0, audioFrames * CHANNELS)));
      let pixels: Uint8Array<ArrayBuffer> | null = null;
      for (let i = 0; i < total; i++) {
        check();
        await session.prepareFrame(i);
        const canvas = blur > 1 ? session.drawBlendedFrame(i, blur) : session.drawFrame(i);
        const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps) });
        pixels ??= new Uint8Array(frame.allocationSize());
        const format = frame.format;
        await frame.copyTo(pixels);
        frame.close();
        if (i === 0) await send('start', JSON.stringify({ width, height, fps, format, sampleRate: SAMPLE_RATE, channels: CHANNELS }));
        await send('frame', pixels);
        if (i % 5 === 0 || i === total - 1) report('video', (i + 1) / total, `Renderizando fotograma ${i + 1} de ${total}`, { frame: i + 1, frames: total });
      }
      await send('end', '');
      report('done', 1, 'Listo');
      return { blob: new Blob([]), filename: exportFilename(info, fps, height), info: { ...info, frameCount: total }, videoCodec: 'avc', audioCodec: 'aac', audio: mix.stats, seconds: (performance.now() - t0) / 1000 };
    }

    // Salida.
    const target = new BufferTarget();
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
    const blur = Math.max(1, Math.floor(req.blurSamples ?? 1));
    const draw = (i: number): HTMLCanvasElement => (blur > 1 ? session.drawBlendedFrame(i, blur) : session.drawFrame(i));
    const canvas = draw(0);
    const videoSource = new CanvasSource(canvas, { codec: videoCodec, bitrate, bitrateMode: 'variable', latencyMode: 'quality', keyFrameInterval: 4, ...(hardware ? { hardwareAcceleration: 'prefer-hardware' as const } : {}) });
    output.addVideoTrack(videoSource, { frameRate: fps });
    let audioSource: AudioBufferSource | null = null;
    if (audioCodec) {
      audioSource = new AudioBufferSource({ codec: audioCodec, bitrate: 192_000 });
      output.addAudioTrack(audioSource);
    } else mix.stats.notes.push('⚠ el navegador no puede codificar AAC ni Opus: vídeo sin audio');
    await output.start();

    const total = req.maxSeconds && req.maxSeconds > 0 ? Math.min(info.frameCount, Math.floor(req.maxSeconds * fps) + 1) : info.frameCount;
    if (audioSource) {
      const frames = req.maxSeconds && req.maxSeconds > 0 ? Math.min(mix.track.frames, Math.ceil(req.maxSeconds * SAMPLE_RATE)) : mix.track.frames;
      const buffer = new AudioBuffer({ numberOfChannels: CHANNELS, length: frames, sampleRate: SAMPLE_RATE });
      const l = buffer.getChannelData(0), r = buffer.getChannelData(1), d = mix.track.data;
      for (let i = 0; i < frames; i++) { l[i] = d[i * 2]!; r[i] = d[i * 2 + 1]!; }
      await audioSource.add(buffer);
    }
    audioSource?.close();

    // Fotogramas: i/fps segundos de vídeo (el instante de beatmap lo fija `frameTimeMs` dentro de la sesión).
    const frameDur = 1 / fps;
    let lastYield = performance.now();
    for (let i = 0; i < total; i++) {
      check();
      await session.prepareFrame(i);
      draw(i);
      await videoSource.add(i * frameDur, frameDur);
      if (i % 5 === 0 || i === total - 1) report('video', (i + 1) / total, `Renderizando fotograma ${i + 1} de ${total}`, { frame: i + 1, frames: total });
      if (performance.now() - lastYield > 50) { await yieldToUi(); lastYield = performance.now(); }
    }
    videoSource.close();
    report('finalizing', 0, 'Finalizando MP4…');
    await output.finalize();
    if (!target.buffer) throw new Error('El MP4 no se generó.');
    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    report('done', 1, 'Listo');
    return { blob, filename: exportFilename(info, fps, height), info: { ...info, frameCount: total }, videoCodec, audioCodec, audio: mix.stats, seconds: (performance.now() - t0) / 1000 };
  } finally {
    await wakeLock?.release().catch(() => undefined);
    session.destroy();
    host.remove();
  }
}

/** Dispara la descarga de un Blob con el nombre indicado. */
export function downloadBlob(blob: Blob, filename: string): string {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  return url; // el llamador la revoca cuando ya no la necesite (p. ej. al volver a exportar)
}
