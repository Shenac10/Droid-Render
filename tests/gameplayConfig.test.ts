import { describe, expect, it } from 'vitest';
import {
  HIT_OBJECT_DIM,
  OFFICIAL_GAMEPLAY_DEFAULTS,
  backgroundBrightnessAt,
  backgroundLayout,
  cursorPulseScale,
  gameplayConfig,
  grayTint,
  hitObjectDimFactor,
} from '../src/engine/gameplayConfig';
import { CursorTrack, FingerTrack } from '../src/replay/types';

describe('valores por defecto del cliente oficial (Config.java + settings_*.xml)', () => {
  it('coinciden con los de osu!droid', () => {
    const d = OFFICIAL_GAMEPLAY_DEFAULTS;
    expect(d.backgroundBrightness).toBe(0.25); // bgbrightness = 25
    expect(d.useParticles).toBe(false); // particles = false
    expect(d.cursorSize).toBe(0.5); // cursorSize = 50
    expect(d.dimHitObjects).toBe(true);
    expect(d.snakingInSliders && d.snakingOutSliders).toBe(true);
    expect(d.showFirstApproachCircle).toBe(false);
    expect(d.hitLighting).toBe(false);
    expect(d.burstEffects).toBe(true);
    expect(d.comboBurst).toBe(false);
    expect(d.enableStoryboard).toBe(false);
    expect(d.enableVideo).toBe(false);
    expect(d.keepBackgroundAspectRatio).toBe(false);
    expect(d.noChangeDimInBreaks).toBe(false);
    expect(d.playfieldSize).toBe(1);
    expect(d.spinnerStyle).toBe(-1);
  });

  it('es inmutable y gameplayConfig() devuelve copias con sobrescrituras', () => {
    expect(Object.isFrozen(OFFICIAL_GAMEPLAY_DEFAULTS)).toBe(true);
    const c = gameplayConfig({ useParticles: true });
    expect(c.useParticles).toBe(true);
    expect(OFFICIAL_GAMEPLAY_DEFAULTS.useParticles).toBe(false);
  });
});

describe('dimHitObjects (GameplayHitCircle / GameplaySlider.applyDim)', () => {
  const hit = 10_000;
  it('195/255 hasta 400 ms antes del hit y 1 cien milisegundos después', () => {
    expect(hitObjectDimFactor(hit - 1000, hit)).toBeCloseTo(195 / 255, 10);
    expect(hitObjectDimFactor(hit - 400, hit)).toBeCloseTo(HIT_OBJECT_DIM, 10);
    expect(hitObjectDimFactor(hit - 350, hit)).toBeCloseTo(HIT_OBJECT_DIM + (1 - HIT_OBJECT_DIM) * 0.5, 10);
    expect(hitObjectDimFactor(hit - 300, hit)).toBe(1);
    expect(hitObjectDimFactor(hit, hit)).toBe(1);
  });
  it('sin dimHitObjects no cambia el color', () => {
    expect(hitObjectDimFactor(hit - 2000, hit, gameplayConfig({ dimHitObjects: false }))).toBe(1);
  });
  it('grayTint produce un gris RGB', () => {
    expect(grayTint(1)).toBe(0xffffff);
    expect(grayTint(0)).toBe(0x000000);
    expect(grayTint(195 / 255)).toBe(0xc3c3c3);
  });
});

describe('fondo (GameScene.applyBackground y BreakAnimator)', () => {
  it('escala por el ancho de pantalla y centra, sin recortar', () => {
    expect(backgroundLayout(1920, 1080, 1280, 720)).toEqual({ scale: 1280 / 1920, x: 0, y: 0 });
    const tall = backgroundLayout(1024, 768, 1280, 720); // 4:3: sobra por arriba y abajo
    expect(tall.scale).toBeCloseTo(1.25, 10);
    expect(tall.y).toBeCloseTo((720 - 768 * 1.25) / 2, 10);
    const wide = backgroundLayout(2560, 1080, 1280, 720); // 21:9: bandas arriba y abajo
    expect(wide.scale).toBe(0.5);
    expect(wide.y).toBe((720 - 540) / 2);
  });
  it('keepBackgroundAspectRatio escala por el alto', () => {
    const l = backgroundLayout(1024, 768, 1280, 720, gameplayConfig({ keepBackgroundAspectRatio: true }));
    expect(l.scale).toBeCloseTo(720 / 768, 10);
    expect(l.x).toBeCloseTo((1280 - 1024 * (720 / 768)) / 2, 10);
  });

  const breaks = [{ start: 10_000, end: 14_000 }]; // 4 s
  it('brillo 25 % fuera de los descansos', () => {
    expect(backgroundBrightnessAt(0, breaks)).toBe(0.25);
    expect(backgroundBrightnessAt(9_999, breaks)).toBe(0.25);
    expect(backgroundBrightnessAt(14_000, breaks)).toBe(0.25);
  });
  it('en un descanso se aclara en 0,5 s, se mantiene y vuelve a oscurecer en los últimos 0,5 s', () => {
    expect(backgroundBrightnessAt(10_000, breaks)).toBeCloseTo(0.25, 10);
    expect(backgroundBrightnessAt(10_250, breaks)).toBeCloseTo(1 - 0.75 * 0.5, 10);
    expect(backgroundBrightnessAt(10_500, breaks)).toBeCloseTo(1, 10);
    expect(backgroundBrightnessAt(12_000, breaks)).toBeCloseTo(1, 10);
    expect(backgroundBrightnessAt(13_750, breaks)).toBeCloseTo(1 - 0.75 * 0.5, 10);
  });
  it('un descanso de 1 s o menos no cambia el brillo', () => {
    expect(backgroundBrightnessAt(10_500, [{ start: 10_000, end: 11_000 }])).toBe(0.25);
  });
  it('noChangeDimInBreaks mantiene el brillo', () => {
    expect(backgroundBrightnessAt(12_000, breaks, gameplayConfig({ noChangeDimInBreaks: true }))).toBe(0.25);
  });
});

describe('cursor (CursorSprite.handleClick)', () => {
  it('pulso 1 → 1,25 → 1 en 0,25 s + 0,25 s', () => {
    expect(cursorPulseScale(null)).toBe(1);
    expect(cursorPulseScale(0)).toBe(1);
    expect(cursorPulseScale(125)).toBeCloseTo(1.125, 10);
    expect(cursorPulseScale(250)).toBeCloseTo(1.25, 10);
    expect(cursorPulseScale(375)).toBeCloseTo(1.125, 10);
    expect(cursorPulseScale(500)).toBe(1);
    expect(cursorPulseScale(5000)).toBe(1);
  });
  it('lastPressAt de CursorTrack: solo el paso de sin tecla a con tecla', () => {
    const track = new CursorTrack([
      { time: 0, x: 0, y: 0, keys: 0 },
      { time: 100, x: 0, y: 0, keys: 1 },
      { time: 200, x: 0, y: 0, keys: 1 },
      { time: 300, x: 0, y: 0, keys: 0 },
      { time: 400, x: 0, y: 0, keys: 2 },
    ]);
    expect(track.lastPressAt(50)).toBeNull();
    expect(track.lastPressAt(250)).toBe(100);
    expect(track.lastPressAt(399)).toBe(100);
    expect(track.lastPressAt(400)).toBe(400);
  });
  it('lastPressAt de FingerTrack: último down del dedo', () => {
    const fingers = new FingerTrack([
      [
        { time: 10, type: 'down', x: 1, y: 1 },
        { time: 20, type: 'move', x: 2, y: 2 },
        { time: 30, type: 'up', x: 2, y: 2 },
        { time: 100, type: 'down', x: 3, y: 3 },
      ],
      [],
    ]);
    expect(fingers.lastPressAt(0, 5)).toBeNull();
    expect(fingers.lastPressAt(0, 50)).toBe(10);
    expect(fingers.lastPressAt(0, 100)).toBe(100);
    expect(fingers.lastPressAt(1, 100)).toBeNull();
    expect(fingers.lastPressAt(7, 100)).toBeNull();
  });
});
