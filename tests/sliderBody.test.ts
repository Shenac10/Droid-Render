import { describe, expect, it } from 'vitest';
import { parseSkinConfiguration } from '../src/engine/skin';
import { sliderBodyGeometry, sliderBodyLayers, sliderBorderColorFor } from '../src/engine/sliderBody';

const skinJson = JSON.stringify({
  Slider: {
    sliderFollowComboColor: false,
    sliderBorderColor: '#64C8C8',
    sliderBodyColor: '#000000',
    sliderBodyBaseAlpha: 0.6,
    sliderHintEnable: true,
    sliderHintColor: '#333367',
    sliderHintAlpha: 0.9,
    sliderHintWidth: 3,
    sliderHintShowMinLength: 200,
  },
});

describe('slider body (osu!droid GameplaySlider/SliderBody)', () => {
  it('draws border, body and hint with half-widths scaled by r/64', () => {
    const cfg = parseSkinConfiguration(null, skinJson);
    const r = 32; // escala 0,5
    const layers = sliderBodyLayers(cfg, r, 250, 0xff0000, 0x64c8c8);
    expect(layers).toHaveLength(3);
    expect(layers[0]).toEqual({ width: 61, color: 0x64c8c8, alpha: 1 }); // 2·61·0,5
    expect(layers[1]!.width).toBeCloseTo(2 * (61 - 5.2) * 0.5, 6);
    // Sin mezclar entre capas: cada una conserva su color y opacidad.
    expect(layers[1]).toMatchObject({ color: 0x000000, alpha: 0.6 });
    expect(layers[2]).toEqual({ width: 3, color: 0x333367, alpha: 0.9 });
  });

  it('follows the combo colour by default and only uses sliderBodyColor when told not to', () => {
    const base = { Slider: { sliderBodyColor: '#123456' } };
    const follow = parseSkinConfiguration(null, JSON.stringify(base));
    expect(sliderBodyLayers(follow, 64, 100, 0xaa0000, 0xffffff)[1]!.color).toBe(0xaa0000);
    const own = parseSkinConfiguration(null, JSON.stringify({ Slider: { ...base.Slider, sliderFollowComboColor: false } }));
    expect(sliderBodyLayers(own, 64, 100, 0xaa0000, 0xffffff)[1]!.color).toBe(0x123456);
    const noColor = parseSkinConfiguration(null, JSON.stringify({ Slider: { sliderFollowComboColor: false } }));
    expect(sliderBodyLayers(noColor, 64, 100, 0xaa0000, 0xffffff)[1]!.color).toBe(0xaa0000);
  });

  it('shows the hint only for slides strictly longer than sliderHintShowMinLength', () => {
    const cfg = parseSkinConfiguration(null, skinJson);
    expect(sliderBodyLayers(cfg, 32, 200, 1, 1)).toHaveLength(2);
    expect(sliderBodyLayers(cfg, 32, 200.1, 1, 1)).toHaveLength(3);
    const off = parseSkinConfiguration(null, JSON.stringify({ Slider: { sliderHintEnable: false } }));
    expect(sliderBodyLayers(off, 32, 900, 1, 1)).toHaveLength(2);
  });

  it('defaults the hint colour to white and clamps its width to the playable body', () => {
    const cfg = parseSkinConfiguration(null, JSON.stringify({ Slider: { sliderHintEnable: true, sliderHintShowMinLength: 0, sliderHintWidth: 500 } }));
    const layers = sliderBodyLayers(cfg, 64, 10, 0x112233, 0xffffff);
    expect(layers[2]).toMatchObject({ color: 0xffffff, alpha: 0.3 });
    expect(layers[2]!.width).toBeCloseTo(layers[1]!.width, 6);
  });

  it('drops the body when the border is at least as wide as the track', () => {
    const cfg = parseSkinConfiguration(null, JSON.stringify({ Slider: { sliderBodyWidth: 10, sliderBorderWidth: 20 } }));
    expect(sliderBodyLayers(cfg, 64, 100, 1, 2).map((l) => l.width)).toEqual([20]);
  });

  it('uses the official 0.7 body alpha unless the skin overrides it', () => {
    const defaults = parseSkinConfiguration(null, '{}');
    expect(sliderBodyLayers(defaults, 64, 100, 0x123456, 0xffffff)[1]).toMatchObject({ color: 0x123456, alpha: 0.7 });
  });

  it('picks the border colour: beatmap, then skin.json override, then white', () => {
    const none = parseSkinConfiguration(null, '{}');
    const forced = parseSkinConfiguration(null, skinJson);
    expect(sliderBorderColorFor(null, null)).toBe(0xffffff);
    expect(sliderBorderColorFor(none, 0x010203)).toBe(0x010203);
    expect(sliderBorderColorFor(forced, 0x010203)).toBe(0x64c8c8);
    expect(sliderBorderColorFor(forced, null)).toBe(0x64c8c8);
  });
});


describe('legacy skin.ini slider conversion', () => {
  const ini = `[General]\nName: Legacy test\nSliderBallFlip: 0\n[Colours]\nSliderTrackOverride: 0, 0, 0\nSliderBorder: 255, 255, 255\n`;

  it('converts SliderTrackOverride and SliderBorder like osu!droid SkinConversion', () => {
    const cfg = parseSkinConfiguration(ini, null);
    expect(cfg.sliderFollowComboColor).toBe(false);
    expect(cfg.sliderBodyColor).toBe(0x000000);
    expect(cfg.sliderBodyBaseAlpha).toBe(1);
    expect(cfg.sliderBorderColor).toBe(0xffffff);
    expect(cfg.sliderHintEnable).toBe(true);
    expect(cfg.sliderHintColor).toBe(0x0f0f0f);
    expect(cfg.sliderHintAlpha).toBe(1);
    expect(cfg.sliderHintWidth).toBe(25);
    expect(cfg.sliderHintShowMinLength).toBe(1);
    expect(cfg.sliderBallFlip).toBe(false);
  });

  it('lets skin.json override skin.ini and backfills the missing keys', () => {
    const json = JSON.stringify({ Slider: { sliderFollowComboColor: true, sliderBodyColor: '#123456', sliderBorderColor: '#ABCDEF' }, Utils: { sliderBallFlip: true } });
    const cfg = parseSkinConfiguration(ini, json);
    expect(cfg.sliderFollowComboColor).toBe(true);
    expect(cfg.sliderBodyColor).toBe(0x123456);
    expect(cfg.sliderBorderColor).toBe(0xabcdef);
    expect(cfg.sliderHintEnable).toBe(true);
    expect(cfg.sliderBallFlip).toBe(true);
  });
});

describe('official DrawLinePath slider body geometry', () => {
  it('builds four triangles per segment and 24-triangle caps/joins', () => {
    const straight = sliderBodyGeometry([{ x: 0, y: 0 }, { x: 10, y: 0 }], 8);
    expect(straight).toHaveLength(52); // 24 start cap + 4 segment + 24 end cap
    expect(straight.every((p) => p.kind === 'triangle' && p.points.length === 6)).toBe(true);

    const corner = sliderBodyGeometry([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], 8);
    expect(corner).toHaveLength(68); // +12 triangles for the 90° join
  });

  it('clamps the final join-cap wedge to the exact turn angle', () => {
    const turn = 0.1;
    const radius = 4;
    const geometry = sliderBodyGeometry(
      [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10 + Math.cos(turn) * 10, y: Math.sin(turn) * 10 }],
      radius * 2,
    );

    // 24 triángulos del cap inicial + 4 del primer segmento.
    // El siguiente triángulo es el primer y único wedge de esta unión.
    const join = geometry[28]!;
    const expectedAngle = -Math.PI / 2 + turn;

    expect(join.points[4]).toBeCloseTo(10 + Math.cos(expectedAngle) * radius, 10);
    expect(join.points[5]).toBeCloseTo(Math.sin(expectedAngle) * radius, 10);
  });

  it('merges near-duplicate anchors and forms a round one-point path from two semicircle fans', () => {
    const merged = sliderBodyGeometry([{ x: 0, y: 0 }, { x: 0.001, y: 0 }, { x: 10, y: 0 }], 6);
    expect(merged).toHaveLength(52);
    const dot = sliderBodyGeometry([{ x: 3, y: 4 }], 10);
    expect(dot).toHaveLength(48);
    expect(dot.every((p) => p.kind === 'triangle')).toBe(true);
    expect(sliderBodyGeometry([{ x: 0, y: 0 }], 0)).toEqual([]);
  });
});
