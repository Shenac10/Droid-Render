/** Reloj de reproducción en ms de beatmap, con pausa, seek y velocidad. */
export class PlaybackClock {
  private baseMs = 0;
  private wallStart = 0;
  private _playing = false;
  private _rate = 1;

  get playing(): boolean {
    return this._playing;
  }

  get rate(): number {
    return this._rate;
  }

  now(): number {
    if (!this._playing) return this.baseMs;
    return this.baseMs + (performance.now() - this.wallStart) * this._rate;
  }

  play(): void {
    if (this._playing) return;
    this.wallStart = performance.now();
    this._playing = true;
  }

  pause(): void {
    if (!this._playing) return;
    this.baseMs = this.now();
    this._playing = false;
  }

  seek(ms: number): void {
    this.baseMs = ms;
    this.wallStart = performance.now();
  }

  setRate(rate: number): void {
    this.baseMs = this.now();
    this.wallStart = performance.now();
    this._rate = rate;
  }
}
