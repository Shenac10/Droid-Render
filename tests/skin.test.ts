import { describe, expect, it } from 'vitest';
import { parseSkinConfiguration } from '../src/engine/skin';

const ini = `
[General]
Name: Rafis HDDT (vaxei ver.)
Author: DDK RPK
Version: 2.2
SliderBallFlip: 0
CursorRotate: 0
CursorExpand: 1
CursorCentre: 1
SliderBallFrames: 1
HitCircleOverlayAboveNumer: 0
ComboBurstRandom: 0
SliderStyle: 2

[Colours]
Combo1: 255,255,255
Combo2: 255,255,255
Combo3: 255,255,255
Combo4: 255,255,255
SliderBorder: 255,255,255
SliderTrackOverride: 0,0,0
ApproachCircle: 255,255,255
SpinnerApproachCircle: 255,255,255
MenuGlow: 0,0,190

[Fonts]
HitCirclePrefix: default
HitCircleOverlap: 12
ScorePrefix: score
ScoreOverlap: 2
`;

const json = JSON.stringify({
  ComboColor: { forceOverride: true, colors: ['#FFFFFF'] },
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
  Utils: { limitComboTextLength: true, disableKiai: true, animationFramerate: -1, comboTextScale: 0.8 },
  Layout: { ModsButton: { scale: 0.5 }, OptionsButton: { scale: 0.5 }, RandomButton: { scale: 0.5 } },
  Color: { MenuItemDefaultColor: '#D97600', MenuItemDefaultTextColor: '#DDDDDD' },
  HUD: [
    { type: 'hit_error_meter', x: 0, y: 0, anchor: 'BottomCenter', origin: 'BottomCenter', scale: 0.71571094 },
    { type: 'ur_counter', x: -1.7316284, y: -16.986328, anchor: 'BottomCenter', origin: 'BottomCenter', scale: 0.77057374 },
    { type: 'accuracy_counter', x: -9.195068, y: -28.302338, anchor: 'BottomRight', origin: 'BottomRight', scale: 0.57600003 },
    { type: 'pp_counter', x: -15.268188, y: -53.664673, anchor: 'BottomRight', origin: 'BottomRight', scale: 0.57830477 },
    { type: 'leaderboard', x: 0, y: 83, anchor: 'TopLeft', origin: 'TopLeft', scale: 0.66104895 },
    { type: 'back_button', x: -20, y: 0, anchor: 'CenterRight', origin: 'CenterRight', scale: 1.2147824 },
    { type: 'linear_song_progress', x: -8.585449, y: -1.4061089, anchor: 'TopRight', origin: 'TopRight', scale: 1 },
    { type: 'combo_counter', x: 18.950405, y: -18.888306, anchor: 'BottomLeft', origin: 'BottomLeft', scale: 0.6447987 },
  ],
});

describe('skin configuration', () => {
  it('applies this skin.ini General, Fonts and Colours values', () => {
    const cfg = parseSkinConfiguration(ini, json);
    expect([cfg.name, cfg.author, cfg.version]).toEqual(['Rafis HDDT (vaxei ver.)', 'DDK RPK', '2.2']);
    expect([cfg.cursorRotate, cfg.cursorExpand, cfg.cursorTrailRotate, cfg.cursorCentre, cfg.sliderBallFlip]).toEqual([false, true, true, true, false]);
    expect(cfg.hitCircleOverlayAboveNumber).toBe(false);
    expect([cfg.hitCirclePrefix, cfg.hitCircleOverlap, cfg.scorePrefix, cfg.scoreOverlap]).toEqual(['default', 12, 'score', 2]);
    expect(cfg.approachCircleColor).toBeNull();
    expect(cfg.uiColors.menuglow).toBe(0x0000be);
    expect(cfg.forceComboColors).toBe(true);
    expect(cfg.comboColors).toEqual([0xffffff]);
  });

  it('applies Slider, Utils, Layout, Color and all eight HUD placements', () => {
    const cfg = parseSkinConfiguration(ini, json);
    expect([cfg.sliderBodyColor, cfg.sliderBorderColor, cfg.sliderBodyBaseAlpha]).toEqual([0x000000, 0x64c8c8, 0.6]);
    expect([cfg.sliderHintEnable, cfg.sliderHintColor, cfg.sliderHintAlpha, cfg.sliderHintWidth, cfg.sliderHintShowMinLength]).toEqual([true, 0x333367, 0.9, 3, 200]);
    expect([cfg.limitComboTextLength, cfg.disableKiai, cfg.animationFramerate, cfg.comboTextScale]).toEqual([true, true, -1, 0.8]);
    expect(cfg.hudLayout).toHaveLength(8);
    expect(cfg.hudLayout.find((item) => item.type === 'combo_counter')).toMatchObject({ x: 18.950405, y: -18.888306, anchor: 'BottomLeft', origin: 'BottomLeft', scale: 0.6447987 });
    expect(cfg.menuLayout.ModsButton?.scale).toBe(0.5);
    expect(cfg.uiColors.MenuItemDefaultColor).toBe(0xd97600);
  });

  it('reads cursor rotation flags from skin.json and legacy cursor options from skin.ini only without JSON', () => {
    const legacy = parseSkinConfiguration(ini, null);
    expect([legacy.cursorRotate, legacy.cursorTrailRotate, legacy.cursorExpand, legacy.cursorCentre]).toEqual([false, true, true, true]);
    const jsonCursor = parseSkinConfiguration(ini, JSON.stringify({ Cursor: { rotateCursor: false, rotateCursorTrail: false } }));
    expect([jsonCursor.cursorRotate, jsonCursor.cursorTrailRotate, jsonCursor.cursorExpand, jsonCursor.cursorCentre]).toEqual([false, false, true, true]);
    const jsonDefaults = parseSkinConfiguration(ini, '{}');
    expect([jsonDefaults.cursorRotate, jsonDefaults.cursorTrailRotate]).toEqual([false, true]);
  });

  it('uses official slider defaults without skin.ini', () => {
    const d = parseSkinConfiguration(null, '{}');
    expect([d.sliderBodyWidth, d.sliderBorderWidth, d.sliderBodyBaseAlpha]).toEqual([61, 5.2, 0.7]);
  });

  it('converts SliderBorder/SliderTrackOverride from skin.ini when skin.json is absent', () => {
    const cfg = parseSkinConfiguration(ini, null);
    expect(cfg.sliderBorderColor).not.toBeNull();
    expect(cfg.sliderBodyColor).not.toBeNull();
    expect(cfg.sliderFollowComboColor).toBe(false);
  });

  it('backfills keys missing from skin.json with skin.ini, like the client', () => {
    const cfg = parseSkinConfiguration(ini, JSON.stringify({ Slider: { sliderBorderColor: '#112233' } }));
    expect([cfg.sliderBorderColor, cfg.sliderBodyColor, cfg.sliderFollowComboColor]).toEqual([0x112233, 0x000000, false]);
  });

  it('does not invent HUD placements when skin.json omits HUD', () => {
    expect(parseSkinConfiguration(ini, '{}').hudLayout).toEqual([]);
  });
});
