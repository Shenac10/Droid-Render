/** Vídeo de fondo del beatmap. Solo formatos que el navegador sepa decodificar. */
import { Texture } from 'pixi.js';

export class BackgroundVideo {
  private constructor(private readonly el: HTMLVideoElement, readonly texture: Texture, private readonly offset: number) {}

  static async load(bytes: Uint8Array, offset: number): Promise<BackgroundVideo | null> {
    const el = document.createElement('video');
    el.muted = true;
    el.playsInline = true;
    el.preload = 'auto';
    el.src = URL.createObjectURL(new Blob([bytes.slice().buffer as ArrayBuffer]));
    const ok = await new Promise<boolean>((resolve) => {
      el.onloadeddata = () => resolve(true);
      el.onerror = () => resolve(false);
      setTimeout(() => resolve(false), 8000);
    });
    return ok ? new BackgroundVideo(el, Texture.from(el), offset) : null;
  }

  /** Coloca el vídeo en el tiempo de beatmap `t`; se resuelve cuando el fotograma está listo. */
  async seek(t: number): Promise<void> {
    const time = Math.max(0, Math.min((t - this.offset) / 1000, this.el.duration || 0));
    if (Math.abs(this.el.currentTime - time) > 0.015 && !this.el.seeking) {
      await new Promise<void>((resolve) => {
        const done = (): void => { clearTimeout(timer); this.el.removeEventListener('seeked', done); resolve(); };
        const timer = setTimeout(done, 1000);
        this.el.addEventListener('seeked', done);
        this.el.currentTime = time;
      });
    }
    this.texture.source.update();
  }
}
