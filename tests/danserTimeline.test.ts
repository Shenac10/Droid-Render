import { describe, expect, it } from 'vitest';
import { backgroundAlpha, cursorAlpha, danserTimeline, hudAlpha, logoAlpha, parallaxOffset, warningAlpha } from '../src/engine/danserTimeline';

const tl = danserTimeline({ firstTime: 10_000, lastEndTime: 60_000, preempt: 600, hit50: 150, rate: 1, breaks: [{ start: 20_000, end: 30_000 }] });

describe('línea de tiempo de danser', () => {
  it('empieza sin negro, 2,5 s antes de −preempt y acaba 5 s después del último objeto + 50', () => {
    expect(tl.startMs).toBe(-3100);
    expect(tl.endMs).toBe(65_150);
  });
  it('atenúa como danser: negro, intro, juego, descanso y fundido', () => {
    expect(backgroundAlpha(tl, tl.startMs, 0.95)).toBe(0);
    expect(backgroundAlpha(tl, 0, 0.95)).toBe(1);
    expect(backgroundAlpha(tl, 15_000, 0.95)).toBeCloseTo(0.05);
    expect(backgroundAlpha(tl, 25_000, 0.95)).toBeCloseTo(0.5);
    expect(backgroundAlpha(tl, tl.endMs, 0.95)).toBeCloseTo(0);
  });
  it('funde HUD y cursor', () => {
    expect([hudAlpha(tl, tl.startMs), hudAlpha(tl, 0), hudAlpha(tl, tl.endMs)]).toEqual([0, 1, 0]);
    expect(cursorAlpha(tl, 25_000)).toBe(1); // ShowCursorsOnBreaks
    expect(cursorAlpha(tl, 40_000)).toBe(1);
  });
  it('el parallax converge al 10 % de la posición', () => {
    expect(parallaxOffset(5000, () => ({ x: 1, y: -0.5 })).x).toBeCloseTo(0.1, 3);
    expect(parallaxOffset(5000, () => ({ x: 1, y: -0.5 })).y).toBeCloseTo(-0.05, 3);
  });
});

describe('intro de danser', () => {
  const base = { firstTime: 1000, lastEndTime: 60_000, preempt: 600, hit50: 150, rate: 1, breaks: [] };
  const w = danserTimeline({ ...base, warning: true });
  it('pone el aviso antes de la intro aunque el primer objeto llegue pronto', () => {
    expect(w.warning).toEqual({ start: -7600, end: -2600 });
    expect(w.startMs).toBe(-7600);
    expect([-7600, -7350, -5000, -2600].map((t) => warningAlpha(w.warning!, t, 1))).toEqual([0, 0.5, 1, 0]);
  });
  it('sin aviso no alarga el vídeo', () => {
    expect(danserTimeline(base).warning).toBeNull();
    expect(danserTimeline(base).startMs).toBe(-3100);
  });
  it('dura lo mismo en tiempo real con DT', () => {
    const dt = danserTimeline({ ...base, rate: 1.5, warning: true });
    expect((dt.warning!.end - dt.warning!.start) / 1.5).toBe(5000);
  });
  it('muestra el logo en la intro y lo quita al empezar el juego', () => {
    expect([logoAlpha(w, w.startMs), logoAlpha(w, w.introAt), logoAlpha(w, w.beatmapStart + 1000)]).toEqual([0, 1, 0]);
  });
});
