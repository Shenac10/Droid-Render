/**
 * Barra de error como la de osu! (medidas de `HitErrorMeter` de danser-go, en una pantalla de 768 de alto):
 * fondo negro, bandas 300/100/50, línea central, una marca por golpe que se apaga en 10 s, flecha con la media
 * móvil y el UR encima. Todo sale del tiempo de beatmap, así que vista previa y video coinciden.
 */
import { Container, Graphics } from 'pixi.js';
import { transition } from './rollingDigits';
import { RollingText } from './videoHud';

export interface TimingHit { time: number; error: number }
export interface Windows { h300: number; h100: number; h50: number }

/** 768 → 720 px de alto. */
export const METER_SCALE = 720 / 768;
export const METER_HEIGHT = 19.2;
const UNIT = 0.8; // unidades de barra por ms
const BAR = 4.8;
const POINT_MS = 10_000;
const ARROW_MS = 800;
const COLORS = [0x33ccff, 0x70fa2e, 0xd9ad45] as const;

export const meterWidth = (w: Windows): number => w.h50 * UNIT * 2;

export interface MeterState {
  /** Posición de la flecha respecto al centro, en unidades de barra. */
  arrow: number;
  alpha: number;
  unstableRate: number;
  points: { x: number; color: number; alpha: number }[];
}

export function meterState(hits: readonly TimingHit[], t: number, w: Windows, rate = 1): MeterState {
  const outQuad = (p: number): number => 1 - (1 - p) ** 2;
  let average = 0, from = 0, to = 0, start = -Infinity, sum = 0, squares = 0, n = 0;
  const points: MeterState['points'] = [];
  for (const hit of hits) {
    if (hit.time > t) break;
    const abs = Math.abs(hit.error);
    const x = Math.max(-w.h50, Math.min(w.h50, hit.error)) * UNIT;
    const shown = from + (to - from) * outQuad(Math.min(1, (hit.time - start) / ARROW_MS));
    average = average * 0.8 + x * 0.2;
    from = shown; to = average; start = hit.time;
    sum += hit.error; squares += hit.error ** 2; n++;
    const alpha = 0.4 * (1 - (t - hit.time) / (POINT_MS * rate));
    if (alpha > 0) points.push({ x, alpha, color: COLORS[abs <= w.h300 ? 0 : abs <= w.h100 ? 1 : 2] });
  }
  const arrow = from + (to - from) * outQuad(Math.min(1, Math.max(0, t - start) / ARROW_MS));
  // La barra entera se apaga entre 4 y 5 s después del último golpe.
  const idle = (t - start) / rate;
  const alpha = n === 0 ? 1 : idle <= 4000 ? 1 : 1 - Math.min(1, (idle - 4000) / 1000) ** 2;
  const unstableRate = n ? (Math.sqrt(Math.max(0, squares / n - (sum / n) ** 2)) * 10) / rate : 0;
  return { arrow, alpha, unstableRate, points };
}

export class HitErrorMeter {
  readonly view = new Container();
  private readonly base = new Graphics();
  private readonly ticks = new Graphics();
  private readonly top = new Graphics();
  private readonly ur = new RollingText(15, '700');

  constructor() {
    this.ticks.blendMode = 'add';
    this.view.addChild(this.base, this.ticks, this.top, this.ur);
  }

  /** Dibuja en coordenadas locales (0,0)-(`meterWidth`, `METER_HEIGHT`). `hold` la mantiene visible al editar. */
  update(hits: readonly TimingHit[], t: number, w: Windows, rate: number, showUr: boolean, hold = false, breaks: readonly { start: number; end: number }[] = []): void {
    const s = meterState(hits, t, w, rate);
    const fadeMs = 180 * rate;
    let breakAlpha = 1;
    for (const b of breaks) {
      if (t >= b.start && t < b.end) {
        breakAlpha = t < b.start + fadeMs ? 1 - (t - b.start) / fadeMs : 0;
        break;
      }
      if (t >= b.end && t < b.end + fadeMs) {
        breakAlpha = Math.min(breakAlpha, (t - b.end) / fadeMs);
      }
    }
    const width = meterWidth(w), mid = width / 2, y = METER_HEIGHT / 2;
    const lastHit = hits.length ? hits[hits.length - 1]!.time : -Infinity;
    const lastBreakEnd = breaks.reduce((latest, b) => b.end <= t ? Math.max(latest, b.end) : latest, -Infinity);
    const afterBreakIdle = (t - lastBreakEnd) / rate;
    const afterBreakAlpha = afterBreakIdle <= 4000 ? 1 : 1 - Math.min(1, (afterBreakIdle - 4000) / 1000) ** 2;
    const idleAlpha = lastBreakEnd > lastHit ? afterBreakAlpha : s.alpha;
    this.view.alpha = hold ? 1 : idleAlpha * breakAlpha;
    this.base.clear();
    [w.h50, w.h100, w.h300].forEach((ms, i) => {
      this.base.rect(mid - ms * UNIT, y - BAR / 2, ms * UNIT * 2, BAR).fill(COLORS[2 - i]!);
    });
    this.ticks.clear();
    for (const p of s.points) this.ticks.rect(mid + p.x - 1.5, 0, 3, METER_HEIGHT).fill({ color: p.color, alpha: p.alpha });
    const ax = mid + s.arrow, ay = y - 2.4;
    this.top.clear().rect(mid - 1, 0, 2, METER_HEIGHT).fill(0xffffff)
      .poly([ax - 4.2, ay - 7.2, ax + 4.2, ay - 7.2, ax, ay]).fill(0xffffff);
    this.ur.visible = showUr;
    if (!showUr) return;
    const tr = transition((time) => `${Math.round(meterState(hits, time, w, rate).unstableRate)}UR`, t);
    const urWidth = this.ur.set(tr.value, tr.prev, tr.p, parseInt(tr.value) < parseInt(tr.prev));
    this.ur.position.set(mid - urWidth / 2, -24);
  }
}
