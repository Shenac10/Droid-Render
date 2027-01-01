import { defaultComboBreak } from '../audio/comboBreakDefault';
import StretchWorker from './stretch.worker?worker&inline';

/** Reproduce la pista del mapa siguiendo el reloj. Si no hay audio cargado no hace nada. */
export class AudioPlayer {
  private ctx: AudioContext | null = null;
  private buffer: AudioBuffer | null = null;
  private source: AudioBufferSourceNode | null = null;
  /** Última versión estirada (misma canción, otra velocidad, mismo tono). */
  private stretched: { rate: number; buffer: AudioBuffer } | null = null;
  private pending: { rate: number; worker: Worker } | null = null;
  /** Solo Nightcore sube o baja el tono junto con la velocidad. */
  nightcore = false;
  /** Se llama cuando termina de prepararse el audio estirado: hay que volver a sincronizar. */
  onReady: () => void = () => {};

  async load(data: ArrayBuffer): Promise<void> {
    this.clear();
    this.ctx ??= new AudioContext();
    this.buffer = await this.ctx.decodeAudioData(data.slice(0));
  }

  /** Olvida la canción actual (al cambiar a un mapa sin audio o antes de cargar otro). */
  clear(): void {
    this.stop();
    this.pending?.worker.terminate();
    this.pending = null;
    this.stretched = null;
    this.buffer = null;
  }

  get loaded(): boolean {
    return this.buffer !== null;
  }

  /** Deja lista la versión estirada para `rate` antes de que se pulse reproducir. */
  prepare(rate: number): void {
    if (!this.ctx || !this.buffer || this.nightcore || Math.abs(rate - 1) < 1e-6) return;
    if (this.stretched?.rate === rate || this.pending?.rate === rate) return;
    this.pending?.worker.terminate();
    const worker = new StretchWorker();
    this.pending = { rate, worker };
    const { buffer, ctx } = this;
    const left = buffer.getChannelData(0).slice();
    const right = buffer.getChannelData(buffer.numberOfChannels > 1 ? 1 : 0).slice();
    worker.onmessage = (e: MessageEvent<{ left: Float32Array<ArrayBuffer>; right: Float32Array<ArrayBuffer> }>) => {
      const out = ctx.createBuffer(2, Math.max(1, e.data.left.length), buffer.sampleRate);
      out.copyToChannel(e.data.left, 0);
      out.copyToChannel(e.data.right, 1);
      this.stretched = { rate, buffer: out };
      this.pending = null;
      worker.terminate();
      this.onReady();
    };
    worker.postMessage({ left, right, speed: rate }, [left.buffer, right.buffer]);
  }

  /** Arranca desde offsetMs (puede ser negativo: se retrasa el inicio). */
  start(offsetMs: number, rate: number): void {
    this.stop();
    if (!this.ctx || !this.buffer) return;
    void this.ctx.resume();
    let buffer = this.buffer;
    let playbackRate = rate;
    /** ms de canción que avanza cada segundo del buffer que se reproduce. */
    let scale = 1;
    if (!this.nightcore && Math.abs(rate - 1) >= 1e-6) {
      if (this.stretched?.rate !== rate) { this.prepare(rate); return; } // onReady vuelve a arrancar
      buffer = this.stretched.buffer;
      playbackRate = 1;
      scale = rate;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = playbackRate;
    src.connect(this.ctx.destination);
    if (offsetMs >= 0) {
      const at = offsetMs / 1000 / scale;
      if (at >= buffer.duration) return;
      src.start(0, at);
    } else {
      src.start(this.ctx.currentTime + -offsetMs / 1000 / rate, 0);
    }
    this.source = src;
  }

  /** Combobreak por defecto, para cuando ni la skin ni el mapa traen uno. */
  playComboBreak(): void {
    this.ctx ??= new AudioContext();
    void this.ctx.resume();
    const samples = defaultComboBreak(this.ctx.sampleRate);
    const buffer = this.ctx.createBuffer(1, samples.length, this.ctx.sampleRate);
    buffer.copyToChannel(samples, 0);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.ctx.destination);
    src.start();
  }

  stop(): void {
    if (this.source) {
      try {
        this.source.stop();
      } catch {
        /* ya detenido */
      }
      this.source.disconnect();
      this.source = null;
    }
  }
}
