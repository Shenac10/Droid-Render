import { RollingSeries } from './rolling';
import { Container, Graphics, Text } from 'pixi.js';

/** `HUDPieSongProgress`: aro blanco, sector al 60 % y punto central. En la intro, sector verde que se vacía. */
export function drawPie(g: Graphics, t: number, first: number, last: number): void {
  const intro = t < first;
  const p = Math.max(0, Math.min(1, intro ? t / Math.max(1, first) : (t - first) / Math.max(1, last - first)));
  g.clear();
  g.circle(0, 0, 15.75).stroke({ color: 0xffffff, width: 1.5 });
  const from = -Math.PI / 2 + (intro ? p * Math.PI * 2 : 0);
  const to = -Math.PI / 2 + (intro ? Math.PI * 2 : p * Math.PI * 2);
  if (to - from > 0.001) g.moveTo(0, 0).arc(0, 0, 15, from, to).closePath().fill({ color: intro ? 0xc7ff2f : 0xffffff, alpha: 0.6 });
  g.circle(0, 0, 2).fill({ color: 0xffffff });
}

/** `HUDNotesPerSecondCounter`: objetos aparecidos en el último segundo (de juego). */
export function notesPerSecond(times: readonly number[], t: number, preempt: number, rate: number): number {
  let n = 0;
  for (const time of times) {
    const shown = time - preempt;
    if (shown <= t && shown + 1000 * rate >= t) n++;
  }
  return n;
}

/** `HUDBPMCounter`: BPM del punto de timing vigente × velocidad; rueda hasta cada valor nuevo en 0,375 s reales. */
export function bpmSeries(points: readonly { time: number; beatLength: number; uninherited: boolean }[], rate: number): RollingSeries {
  const changes = points.filter((p) => p.uninherited && p.beatLength > 0)
    .map((p) => ({ time: p.time, value: Math.round((60000 / p.beatLength) * rate) }))
    .sort((a, b) => a.time - b.time);
  return new RollingSeries(changes, changes[0]?.value ?? 0, 375 * rate);
}

/** Contador con etiqueta pequeña y valor debajo, alineado a la derecha (`HUDStatisticCounter`). */
export class StatCounter {
  readonly view = new Container();
  private readonly value = new Text({ text: '', style: { fill: 0xffffff, fontSize: 26, fontWeight: '700', fontFamily: 'sans-serif' } });

  constructor(label: string) {
    const title = new Text({ text: label, style: { fill: 0xffffff, fontSize: 14, fontFamily: 'sans-serif' } });
    title.anchor.set(1, 0);
    this.value.anchor.set(1, 0);
    this.value.y = 17;
    this.view.addChild(title, this.value);
    this.view.visible = false;
  }

  set(value: number, x: number, y: number): void {
    this.value.text = String(value);
    this.view.position.set(x, y);
    this.view.visible = true;
  }
}

/** `HUDTapsPerSecondCounter`: toques de todos los dedos en el último segundo (de juego). */
export function tapsPerSecond(fingers: { count: number; pressCount(id: number, t: number): number }, t: number, rate: number): number {
  let n = 0;
  for (let id = 0; id < fingers.count; id++) n += fingers.pressCount(id, t) - fingers.pressCount(id, t - 1000 * rate);
  return n;
}

/** `HUDColorHitErrorMeter`: 20 casillas de 30 px (separación 3); cada golpe nuevo atenúa las demás en 0,08. */
export const COLOR_METER_WIDTH = 20 * 30 + 22 * 3;
export function drawColorMeter(g: Graphics, errors: readonly number[], w: { h300: number; h100: number; h50: number }): void {
  g.clear();
  g.rect(0, 0, COLOR_METER_WIDTH, 30).fill({ color: 0x000000, alpha: 0.6 });
  for (let k = Math.max(0, errors.length - 20); k < errors.length; k++) {
    const abs = Math.abs(errors[k]!);
    const color = abs <= w.h300 ? 0x46b4dc : abs <= w.h100 ? 0x64dc28 : abs <= w.h50 ? 0xc8b46e : 0xff0909;
    const alpha = 1 - 0.08 * (errors.length - 1 - k);
    if (alpha > 0) g.rect(3 + (k % 20) * 33, 0, 30, 30).fill({ color, alpha });
  }
}
