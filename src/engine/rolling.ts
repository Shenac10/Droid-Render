/**
 * Contador «rodante» de osu!droid (`com.rian.framework.RollingCounter`): cada vez que cambia el valor objetivo, el
 * contador parte del valor actual y llega al nuevo con `OutQuad` en `rollingDuration` segundos (1 s en el HUD).
 * Aquí se calcula como función pura del tiempo a partir de la lista de cambios, para que el render offline sea determinista.
 */
const outQuad = (p: number): number => p * (2 - p);

export class RollingSeries {
  private readonly times: number[] = [];
  private readonly targets: number[] = [];
  private readonly starts: number[] = [];

  /** @param durationMs duración del efecto (ms de beatmap). */
  constructor(changes: { time: number; value: number }[], private readonly initial: number, private readonly durationMs = 1000) {
    let target = initial;
    let current = initial;
    for (const c of changes) {
      if (c.value === target) continue;
      // Valor actual en el instante del cambio (según el tramo anterior).
      if (this.times.length > 0) {
        const k = this.times.length - 1;
        const p = Math.min(1, Math.max(0, (c.time - this.times[k]!) / durationMs));
        current = this.starts[k]! + (this.targets[k]! - this.starts[k]!) * outQuad(p);
      }
      this.times.push(c.time);
      this.targets.push(c.value);
      this.starts.push(current);
      target = c.value;
    }
  }

  at(t: number): number {
    let lo = 0;
    let hi = this.times.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (this.times[mid]! <= t) lo = mid + 1; else hi = mid; }
    if (lo === 0) return this.initial;
    const k = lo - 1;
    const p = Math.min(1, Math.max(0, (t - this.times[k]!) / this.durationMs));
    return this.starts[k]! + (this.targets[k]! - this.starts[k]!) * outQuad(p);
  }
}
