/** Reproduce la pista del mapa siguiendo el reloj. Si no hay audio cargado no hace nada. */
export class AudioPlayer {
  private ctx: AudioContext | null = null;
  private buffer: AudioBuffer | null = null;
  private source: AudioBufferSourceNode | null = null;

  async load(data: ArrayBuffer): Promise<void> {
    this.ctx ??= new AudioContext();
    this.buffer = await this.ctx.decodeAudioData(data.slice(0));
  }

  get loaded(): boolean {
    return this.buffer !== null;
  }

  /** Arranca desde offsetMs (puede ser negativo: se retrasa el inicio). */
  start(offsetMs: number, rate: number): void {
    this.stop();
    if (!this.ctx || !this.buffer) return;
    void this.ctx.resume();
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffer;
    src.playbackRate.value = rate;
    src.connect(this.ctx.destination);
    if (offsetMs >= 0) {
      if (offsetMs / 1000 >= this.buffer.duration) return;
      src.start(0, offsetMs / 1000);
    } else {
      src.start(this.ctx.currentTime + -offsetMs / 1000 / rate, 0);
    }
    this.source = src;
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
