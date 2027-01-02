import { unzipSync } from 'fflate';
import { Texture } from 'pixi.js';
import { parseLenientJson } from '../util/lenientJson';
import { sampleFileCandidates } from '../audioPlan';

export type SkinSound = 'normal' | 'whistle' | 'finish' | 'clap';
export type SkinSampleSet = 0 | 1 | 2 | 3;
export type DroidHudAnchor = 'TopLeft' | 'TopCenter' | 'TopRight' | 'CenterLeft' | 'Center' | 'CenterRight' | 'BottomLeft' | 'BottomCenter' | 'BottomRight';

export interface DroidHudLayout {
  type: string;
  x: number;
  y: number;
  anchor: DroidHudAnchor;
  origin: DroidHudAnchor;
  scale: number;
}

export interface DroidSkinConfig {
  name: string;
  author: string;
  version: string;
  animationFramerate: number;
  sliderStyle: number;
  sliderBallFrames: number;
  comboBurstRandom: boolean;
  cursorRotate: boolean;
  cursorExpand: boolean;
  cursorTrailRotate: boolean;
  cursorCentre: boolean;
  layeredHitSounds: boolean;
  sliderBallFlip: boolean;
  allowSliderBallTint: boolean;
  hitCircleOverlayAboveNumber: boolean;
  spinnerBackgroundColor: number | null;
  approachCircleColor: number | null;
  spinnerApproachCircleColor: number | null;
  hitCirclePrefix: string;
  hitCircleOverlap: number;
  comboPrefix: string;
  comboOverlap: number;
  scorePrefix: string;
  scoreOverlap: number;
  comboColors: number[];
  jsonComboColors: number[];
  forceComboColors: boolean;
  sliderFollowComboColor: boolean;
  sliderBodyColor: number | null;
  sliderBorderColor: number | null;
  sliderBodyBaseAlpha: number;
  sliderBodyWidth: number;
  sliderBorderWidth: number;
  sliderHintEnable: boolean;
  sliderHintAlpha: number;
  sliderHintColor: number | null;
  sliderHintWidth: number;
  sliderHintShowMinLength: number;
  sliderBallColor: number | null;
  limitComboTextLength: boolean;
  comboTextScale: number;
  disableKiai: boolean;
  hudLayout: DroidHudLayout[];
  menuLayout: Record<string, { scale?: number; scaleWhenHold?: boolean }>;
  uiColors: Record<string, number>;
}

const DEFAULT_CONFIG: DroidSkinConfig = {
  name: 'Default', author: '', version: '', animationFramerate: -1,
  sliderStyle: 2, sliderBallFrames: 1, comboBurstRandom: false,
  cursorRotate: true, cursorExpand: true, cursorTrailRotate: true, cursorCentre: true, layeredHitSounds: true, sliderBallFlip: true, allowSliderBallTint: false,
  hitCircleOverlayAboveNumber: false, spinnerBackgroundColor: 0x646464, approachCircleColor: null, spinnerApproachCircleColor: null, hitCirclePrefix: 'default', hitCircleOverlap: -2,
  comboPrefix: 'score', comboOverlap: 0, scorePrefix: 'score', scoreOverlap: 0,
  comboColors: [], jsonComboColors: [], forceComboColors: false, sliderFollowComboColor: true,
  sliderBodyColor: null, sliderBorderColor: null, sliderBodyBaseAlpha: 0.7,
  // Valores por defecto de OsuSkin.java: semianchos en unidades de pieza (radio del objeto = 64).
  sliderBodyWidth: 61, sliderBorderWidth: 5.2, sliderHintEnable: false, sliderHintAlpha: 0.3,
  sliderHintColor: 0xffffff, sliderHintWidth: 3, sliderHintShowMinLength: 300, sliderBallColor: null, limitComboTextLength: false,
  comboTextScale: 1, disableKiai: false, hudLayout: [], menuLayout: {}, uiColors: {},
};

const IMAGE_NAMES: Record<string, string[]> = {
  'section-pass': ['section-pass@2x.png', 'section-pass.png'],
  ...Object.fromEntries(['menu-button-background', 'scoreboard-explosion-1', 'scoreboard-explosion-2', 'arrow-warning', 'play-warningarrow']
    .map((n) => [n, [`${n}@2x.png`, `${n}.png`]])),
  'section-fail': ['section-fail@2x.png', 'section-fail.png'],
  hitcircle: ['hitcircle@2x.png', 'hitcircle.png'],
  hitcircleoverlay: ['hitcircleoverlay@2x.png', 'hitcircleoverlay.png'],
  sliderstartcircle: ['sliderstartcircle@2x.png', 'sliderstartcircle.png'],
  sliderstartcircleoverlay: ['sliderstartcircleoverlay@2x.png', 'sliderstartcircleoverlay.png'],
  sliderendcircle: ['sliderendcircle@2x.png', 'sliderendcircle.png'],
  sliderendcircleoverlay: ['sliderendcircleoverlay@2x.png', 'sliderendcircleoverlay.png'],
  approachcircle: ['approachcircle@2x.png', 'approachcircle.png'],
  sliderb: ['sliderb@2x.png', 'sliderb.png', 'sliderball@2x.png', 'sliderball.png'],
  sliderfollowcircle: ['sliderfollowcircle@2x.png', 'sliderfollowcircle.png'],
  reversearrow: ['reversearrow@2x.png', 'reversearrow.png'],
  cursor: ['cursor@2x.png', 'cursor.png'],
  cursortrail: ['cursortrail@2x.png', 'cursortrail.png'],
  cursormiddle: ['cursormiddle@2x.png', 'cursormiddle.png'],
  scorebarbg: ['scorebar-bg@2x.png', 'scorebar-bg.png'],
  scorebarcolour: ['scorebar-colour@2x.png', 'scorebar-colour.png'],
  scorebarmarker: ['scorebar-marker@2x.png', 'scorebar-marker.png'],
  scorebar: ['scorebar@2x.png', 'scorebar.png'],
  scorebarkidanger: ['scorebar-kidanger@2x.png', 'scorebar-kidanger.png'],
  scorebarkidanger2: ['scorebar-kidanger2@2x.png', 'scorebar-kidanger2.png'],
  scorebarki: ['scorebar-ki@2x.png', 'scorebar-ki.png'],
  followpoint: ['followpoint@2x.png', 'followpoint.png'],
  sliderpoint10: ['sliderpoint10@2x.png', 'sliderpoint10.png'],
  sliderpoint30: ['sliderpoint30@2x.png', 'sliderpoint30.png'],
  sliderscorepoint: ['sliderscorepoint@2x.png', 'sliderscorepoint.png'],
  spinnercircle: ['spinner-circle@2x.png', 'spinner-circle.png'],
  spinnerosu: ['spinner-osu@2x.png', 'spinner-osu.png'],
  spinnerclear: ['spinner-clear@2x.png', 'spinner-clear.png'],
  spinnerspin: ['spinner-spin@2x.png', 'spinner-spin.png'],
  spinnerrpm: ['spinner-rpm@2x.png', 'spinner-rpm.png'],
  spinnerglow: ['spinner-glow@2x.png', 'spinner-glow.png'],
  spinnerbottom: ['spinner-bottom@2x.png', 'spinner-bottom.png'],
  spinnermiddle: ['spinner-middle@2x.png', 'spinner-middle.png'],
  spinnermiddle2: ['spinner-middle2@2x.png', 'spinner-middle2.png'],
  spinnertop: ['spinner-top@2x.png', 'spinner-top.png'],
  spinnerapproachcircle: ['spinner-approachcircle@2x.png', 'spinner-approachcircle.png'],
  spinnerbackground: ['spinner-background@2x.png', 'spinner-background.png'],
  spinnermetre: ['spinner-metre@2x.png', 'spinner-metre.png'],
  hit300: ['hit300@2x.png', 'hit300.png', 'hit300-0@2x.png', 'hit300-0.png'],
  hit100: ['hit100@2x.png', 'hit100.png', 'hit100-0@2x.png', 'hit100-0.png'],
  hit50: ['hit50@2x.png', 'hit50.png', 'hit50-0@2x.png', 'hit50-0.png'],
  hit0: ['hit0@2x.png', 'hit0.png', 'hit0-0@2x.png', 'hit0-0.png'],
  hit300k: ['hit300k@2x.png', 'hit300k.png'],
  hit100k: ['hit100k@2x.png', 'hit100k.png'],
  hit300g: ['hit300g@2x.png', 'hit300g.png'],
  // Pantalla de resultados (`ScoringScene`) e iconos de mods (`Mod.iconTextureName`).
  ...Object.fromEntries([
    ...['panel', 'title', 'maxcombo', 'accuracy', 'graph', 'perfect', 'XH', 'X', 'SH', 'S', 'A', 'B', 'C', 'D'].map((n) => `ranking-${n}`),
    ...['autoplay', 'doubletime', 'easy', 'flashlight', 'halftime', 'hardrock', 'hidden', 'nightcore', 'nofail', 'perfect', 'precise',
      'relax', 'relax2', 'reallyeasy', 'scorev2', 'suddendeath', 'smallcircle', 'mirror', 'traceable'].map((n) => `selection-mod-${n}`),
  ].map((n) => [n, [`${n}.png`, `${n}@2x.png`]])),
};

type ArchiveEntry = { path: string; name: string; bytes: Uint8Array };
async function decodeSkinBitmap(bytes: Uint8Array, halfSize = false): Promise<ImageBitmap> {
  const bitmap = await createImageBitmap(new Blob([bytes.slice().buffer as ArrayBuffer]));
  if (!halfSize) return bitmap;
  const scaled = await createImageBitmap(bitmap, { resizeWidth: Math.max(1, Math.round(bitmap.width / 2)), resizeHeight: Math.max(1, Math.round(bitmap.height / 2)) });
  bitmap.close();
  return scaled;
}
function readArchive(data: Uint8Array): ArchiveEntry[] {
  if (data.length < 4 || data[0] !== 0x50 || data[1] !== 0x4b) throw new Error('El archivo no parece ser un ZIP/.osk válido.');
  let files: Record<string, Uint8Array>;
  try { files = unzipSync(data); } catch { throw new Error('No se pudo abrir el ZIP/.osk. Comprueba que no esté dañado o protegido con contraseña.'); }
  return Object.entries(files).filter(([path]) => !path.endsWith('/'))
    .map(([path, bytes]) => ({ path, name: path.split('/').pop()?.toLowerCase() ?? '', bytes }));
}
function parseIni(text: string): Map<string, Map<string, string>> {
  const sections = new Map<string, Map<string, string>>();
  let section = '';
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('//') || line.startsWith(';')) continue;
    const head = /^\[([^\]]+)\]$/.exec(line);
    if (head) { section = head[1]!.toLowerCase(); if (!sections.has(section)) sections.set(section, new Map()); continue; }
    const i = line.indexOf(':');
    if (i > 0) { const values = sections.get(section) ?? new Map<string, string>(); const value = line.slice(i + 1).split('//', 1)[0]!.trim(); values.set(line.slice(0, i).trim().toLowerCase(), value); sections.set(section, values); }
  }
  return sections;
}
function color(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const s = value.trim();
  if (/^#[\da-f]{6}$/i.test(s)) return parseInt(s.slice(1), 16);
  const m = /^(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(s);
  if (m) return ((+m[1]! & 255) << 16) | ((+m[2]! & 255) << 8) | (+m[3]! & 255);
  return null;
}
function bool(v: unknown, fallback: boolean): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string') return v === '1' || v.toLowerCase() === 'true';
  return fallback;
}
function number(v: unknown, fallback: number): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

function pngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 24 || bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

function chooseResolutionVariant(entries: ArchiveEntry[], names: string[], normalizePath: (value: string) => string): ArchiveEntry | undefined {
  const candidates = names.map((name) => {
    const normalized = normalizePath(name);
    const exact = entries.find((entry) => normalizePath(entry.path) === normalized);
    if (exact) return exact;
    const suffix = entries.find((entry) => normalizePath(entry.path).endsWith(`/${normalized}`));
    if (suffix) return suffix;
    const basename = normalized.split('/').pop();
    return entries.filter((entry) => entry.name === basename).sort((a, b) => a.path.split('/').length - b.path.split('/').length)[0];
  }).filter((entry): entry is ArchiveEntry => !!entry);
  if (candidates.length < 2) return candidates[0];
  const high = candidates.find((entry) => entry.name.includes('@2x'));
  const standard = candidates.find((entry) => !entry.name.includes('@2x'));
  if (!high || !standard) return high ?? standard ?? candidates[0];
  const hd = pngDimensions(high.bytes);
  const sd = pngDimensions(standard.bytes);
  if (!hd || !sd) return standard;
  const isTrue2x = Math.abs(hd.width - sd.width * 2) <= 2 && Math.abs(hd.height - sd.height * 2) <= 2;
  // Prefer @2x only when it is genuinely the same artwork at double resolution.
  // Some legacy skins ship unrelated/cropped alternate artwork under that suffix.
  return isTrue2x ? high : standard;
}

const HUD_ANCHORS = new Set<DroidHudAnchor>([
  'TopLeft', 'TopCenter', 'TopRight', 'CenterLeft', 'Center', 'CenterRight',
  'BottomLeft', 'BottomCenter', 'BottomRight',
]);

function parseHudLayout(value: unknown): DroidHudLayout[] {
  if (!Array.isArray(value)) return [];
  const layouts: DroidHudLayout[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    if (typeof item.type !== 'string' || !item.type.trim()) continue;
    const anchor = typeof item.anchor === 'string' && HUD_ANCHORS.has(item.anchor as DroidHudAnchor) ? item.anchor as DroidHudAnchor : 'TopLeft';
    const origin = typeof item.origin === 'string' && HUD_ANCHORS.has(item.origin as DroidHudAnchor) ? item.origin as DroidHudAnchor : anchor;
    layouts.push({
      type: item.type.trim().toLowerCase(),
      x: number(item.x, 0),
      y: number(item.y, 0),
      anchor,
      origin,
      scale: Math.max(0, number(item.scale, 1)),
    });
  }
  return layouts;
}

type Json = Record<string, any>;
/** `SkinConverter.convertToJson` de osu!droid: equivalente en JSON de un skin.ini. */
function iniToJson(ini: Map<string, Map<string, string>>): Json {
  const get = (s: string, k: string): string | undefined => ini.get(s)?.get(k);
  const rgb = (k: string): number | null => color(get('colours', k) ?? get('colors', k));
  const hex = (v: number): string => `#${v.toString(16).padStart(6, '0').toUpperCase()}`;
  const flag = (k: string): boolean => get('general', k) !== '0';
  const slider: Json = {};
  const track = rgb('slidertrackoverride');
  if (track !== null) {
    const lighter = [16, 8, 0].reduce((v, shift) => (v << 8) | Math.min(255, ((track >> shift) & 255) + 15), 0);
    Object.assign(slider, { sliderHintColor: hex(lighter), sliderHintAlpha: 1, sliderHintWidth: 25, sliderHintEnable: true, sliderHintShowMinLength: 1,
      sliderBodyColor: hex(track), sliderBodyBaseAlpha: 1, sliderFollowComboColor: false });
  }
  const border = rgb('sliderborder');
  if (border !== null) slider.sliderBorderColor = hex(border);
  const combo = Array.from({ length: 8 }, (_, i) => rgb(`combo${i + 1}`)).filter((v): v is number => v !== null).map(hex);
  return {
    Cursor: { rotateCursor: flag('cursorrotate'), rotateCursorTrail: flag('cursortrailrotate') },
    ComboColor: combo.length ? { colors: combo, forceOverride: true } : {},
    Slider: slider,
    Fonts: {
      hitCirclePrefix: get('fonts', 'hitcircleprefix') ?? 'default', hitCircleOverlap: get('fonts', 'hitcircleoverlap') ?? -2,
      scorePrefix: get('fonts', 'scoreprefix') ?? 'score', scoreOverlap: get('fonts', 'scoreoverlap') ?? 0,
      comboPrefix: get('fonts', 'comboprefix') ?? 'score', comboOverlap: get('fonts', 'combooverlap') ?? 0,
    },
    Utils: { comboTextScale: 0.8, animationFramerate: get('general', 'animationframerate') ?? -1,
      layeredHitSounds: flag('layeredhitsounds'), sliderBallFlip: flag('sliderballflip') },
  };
}

/** `mergeMissing` de osu!droid: skin.json manda y skin.ini solo rellena lo que falte. */
function mergeMissing(target: Json, source: Json): Json {
  for (const [key, value] of Object.entries(source)) {
    if (!(key in target)) target[key] = value;
    else if (value && typeof value === 'object' && !Array.isArray(value) && target[key] && typeof target[key] === 'object') mergeMissing(target[key], value);
  }
  return target;
}

let cachedDefaultConfig: DroidSkinConfig | null = null;
/** Configuración por defecto de osu!droid (la que se usa cuando no hay skin). */
export function defaultSkinConfig(): DroidSkinConfig {
  return (cachedDefaultConfig ??= parseSkinConfiguration(null, null));
}

/** Parser puro de la configuración; permite verificar skin.ini/skin.json sin crear texturas WebGL. */
export function parseSkinConfiguration(iniText: string | null, jsonText: string | null): DroidSkinConfig {
  const ini = iniText ? parseIni(iniText) : new Map<string, Map<string, string>>();
  const general = ini.get('general') ?? new Map();
  const colours = ini.get('colours') ?? ini.get('colors') ?? new Map();
  const cfg: DroidSkinConfig = {
    ...DEFAULT_CONFIG,
    comboColors: [],
    jsonComboColors: [],
    hudLayout: [],
    menuLayout: {},
    uiColors: {},
  };
  cfg.name = general.get('name') ?? (iniText ? 'Unknown' : 'osu!droid skin');
  cfg.author = general.get('author') ?? '';
  cfg.version = general.get('version') ?? (iniText ? '1.0' : 'latest');
  cfg.sliderStyle = number(general.get('sliderstyle'), 2);
  cfg.sliderBallFrames = Math.max(1, number(general.get('sliderballframes'), 1));
  cfg.comboBurstRandom = bool(general.get('comboburstrandom'), false);
  cfg.cursorExpand = bool(general.get('cursorexpand'), true);
  cfg.cursorCentre = bool(general.get('cursorcentre'), true);
  cfg.allowSliderBallTint = bool(general.get('allowsliderballtint'), false);
  cfg.spinnerBackgroundColor = color(colours.get('spinnerbackground'));
  cfg.spinnerApproachCircleColor = color(colours.get('spinnerapproachcircle'));
  // Preserve other Colours entries (e.g. MenuGlow and song-select colors)
  // even when the current renderer has no menu screen that consumes them yet.
  for (const [key, value] of colours) {
    const parsed = color(value);
    if (parsed !== null) cfg.uiColors[key] = parsed;
  }

  let j: Json = {};
  if (jsonText) {
    try { j = parseLenientJson(jsonText) as Json; }
    catch { throw new Error('skin.json no contiene JSON válido.'); }
  }
  if (iniText) j = mergeMissing(j, iniToJson(ini));
  {
    const fonts = j.Fonts ?? {};
    const prefix = (v: unknown, fallback: string): string => (typeof v === 'string' && v.trim() ? v.trim() : fallback);
    cfg.hitCirclePrefix = prefix(fonts.hitCirclePrefix, 'default');
    cfg.hitCircleOverlap = number(fonts.hitCircleOverlap, -2);
    cfg.scorePrefix = prefix(fonts.scorePrefix, 'score');
    cfg.scoreOverlap = number(fonts.scoreOverlap, 0);
    cfg.comboPrefix = prefix(fonts.comboPrefix, 'score');
    cfg.comboOverlap = number(fonts.comboOverlap, 0);
    const combo = j?.ComboColor ?? {};
    cfg.forceComboColors = bool(combo.forceOverride, false);
    if (Array.isArray(combo.colors)) {
      cfg.jsonComboColors = combo.colors.map(color).filter((v: number | null): v is number => v !== null);
    }
    // `forceOverride` sin colores válidos equivale a blanco; sin forzar mandan los colores del mapa.
    if (cfg.forceComboColors) cfg.comboColors = cfg.jsonComboColors.length ? [...cfg.jsonComboColors] : [0xffffff];
    const slider = j?.Slider ?? {};
    cfg.sliderFollowComboColor = bool(slider.sliderFollowComboColor, true);
    cfg.sliderBodyColor = color(slider.sliderBodyColor);
    cfg.sliderBorderColor = color(slider.sliderBorderColor);
    cfg.sliderBodyBaseAlpha = Math.max(0, Math.min(1, number(slider.sliderBodyBaseAlpha, cfg.sliderBodyBaseAlpha)));
    cfg.sliderBodyWidth = Math.max(0, number(slider.sliderBodyWidth, cfg.sliderBodyWidth));
    cfg.sliderBorderWidth = Math.max(0, number(slider.sliderBorderWidth, cfg.sliderBorderWidth));
    cfg.sliderHintEnable = bool(slider.sliderHintEnable, false);
    cfg.sliderHintAlpha = Math.max(0, Math.min(1, number(slider.sliderHintAlpha, cfg.sliderHintAlpha)));
    cfg.sliderHintColor = color(slider.sliderHintColor) ?? cfg.sliderHintColor;
    cfg.sliderHintWidth = Math.max(0, number(slider.sliderHintWidth, cfg.sliderHintWidth));
    cfg.sliderHintShowMinLength = Math.max(0, number(slider.sliderHintShowMinLength, cfg.sliderHintShowMinLength));

    const cursor = j?.Cursor ?? {};
    cfg.cursorRotate = bool(cursor.rotateCursor, true);
    cfg.cursorTrailRotate = bool(cursor.rotateCursorTrail, true);

    const utils = j?.Utils ?? {};
    cfg.sliderBallFlip = bool(utils.sliderBallFlip, true);
    cfg.layeredHitSounds = bool(utils.layeredHitSounds, true);
    cfg.limitComboTextLength = bool(utils.limitComboTextLength, false);
    cfg.comboTextScale = Math.max(0, number(utils.comboTextScale, 1));
    cfg.disableKiai = bool(utils.disableKiai, false);
    cfg.animationFramerate = number(utils.animationFramerate, cfg.animationFramerate);
    cfg.hudLayout = parseHudLayout(j?.HUD);

    const layout = j?.Layout;
    if (layout && typeof layout === 'object' && !Array.isArray(layout)) {
      for (const [key, raw] of Object.entries(layout as Record<string, unknown>)) {
        if (!raw || typeof raw !== 'object') continue;
        const value = raw as Record<string, unknown>;
        const parsed: { scale?: number; scaleWhenHold?: boolean } = {};
        if (value.scale !== undefined) parsed.scale = Math.max(0, number(value.scale, 1));
        if (value.scaleWhenHold !== undefined) parsed.scaleWhenHold = bool(value.scaleWhenHold, true);
        cfg.menuLayout[key] = parsed;
      }
    }
    const colors = j?.Color;
    if (colors && typeof colors === 'object' && !Array.isArray(colors)) {
      for (const [key, value] of Object.entries(colors as Record<string, unknown>)) {
        const parsed = color(value);
        if (parsed !== null) cfg.uiColors[key] = parsed;
      }
    }
  }
  return cfg;
}

/**
 * Fotograma de una animación de skin. Con `AnimationFramerate` -1 se ven todos en 1 s (wiki de skin.ini);
 * overlays, bola y golpes van a 60 fps. Los golpes y follow points se reproducen una vez; el resto en bucle.
 */
export function animationFrame(name: string, timeMs: number, count: number, framerate: number): number {
  const burst = /^hit\d/.test(name);
  const fps = burst || name === 'hitcircleoverlay' || name === 'sliderb' ? 60 : framerate > 0 ? framerate : count;
  const frame = Math.floor((timeMs * fps) / 1000);
  if (burst || name === 'followpoint') return Math.max(0, Math.min(count - 1, frame));
  return ((frame % count) + count) % count;
}

export class DroidSkin {
  readonly textures = new Map<string, Texture>();
  private readonly animations = new Map<string, Texture[]>();
  private readonly sounds = new Map<string, AudioBuffer>();
  private readonly mapSamples = new Map<string, AudioBuffer>();
  private readonly sliderLoops = new Map<number, AudioBufferSourceNode>();
  private readonly sliderLoopGains = new Map<number, GainNode>();
  private readonly sliderLoopGeneration = new Map<number, number>();
  private readonly pendingSliderLoops = new Set<number>();
  private readonly unavailableSliderLoops = new Set<number>();
  private readonly fontTextures = new Map<string, Texture>();
  private context: AudioContext | null = null;
  config: DroidSkinConfig = { ...DEFAULT_CONFIG };
  name = 'Default';
  version = '';
  private entries: ArchiveEntry[] = [];
  private constructor() {}

  static async load(data: Uint8Array): Promise<DroidSkin> {
    const skin = new DroidSkin();
    const entries = readArchive(data);
    skin.entries = entries;
    const normalizePath = (value: string): string => value.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+/g, '/').toLowerCase();
    // Prefer a path-exact match, then a root/shortest-path basename match. This matters
    // for Fonts/score-0.png and for .osk files wrapped in a containing directory.
    const findEntry = (names: string[]): ArchiveEntry | undefined => {
      for (const wanted of names) {
        const normalized = normalizePath(wanted);
        const exact = entries.find((e) => normalizePath(e.path) === normalized);
        if (exact) return exact;
        const suffix = entries.find((e) => normalizePath(e.path).endsWith(`/${normalized}`));
        if (suffix) return suffix;
        const basename = normalized.split('/').pop();
        const matches = entries.filter((e) => e.name === basename);
        if (matches.length) return matches.sort((a, b) => a.path.split('/').length - b.path.split('/').length)[0];
      }
      return undefined;
    };
    const fontAssetCandidates = (prefix: string, glyph: string): string[] => {
      const clean = normalizePath(prefix.trim()).replace(/\.(png|webp)$/i, '').replace(/^\//, '');
      const stem = clean.endsWith('-') || clean.endsWith('_') ? clean : `${clean}-`;
      const plainStem = clean;
      return [`${stem}${glyph}@2x.png`, `${stem}${glyph}.png`, `${plainStem}${glyph}@2x.png`, `${plainStem}${glyph}.png`];
    };
    const pickImage = (names: string[]): ArchiveEntry | undefined => chooseResolutionVariant(entries, names, normalizePath);
    const get = (names: string[]): Uint8Array | undefined => findEntry(names)?.bytes;
    const iniBytes = get(['skin.ini']);
    const jsonBytes = get(['skin.json']);
    const cfg = parseSkinConfiguration(
      iniBytes ? new TextDecoder().decode(iniBytes) : null,
      jsonBytes ? new TextDecoder().decode(jsonBytes) : null,
    );
    skin.config = cfg;
    skin.name = cfg.name;
    skin.version = cfg.version;
    for (const [key, names] of Object.entries(IMAGE_NAMES)) {
      const entry = pickImage(names); if (!entry) continue;
      try {
        const bitmap = await decodeSkinBitmap(entry.bytes, entry.name.includes('@2x'));
        skin.textures.set(key, Texture.from(bitmap));
      } catch { /* fallback individual */ }
    }
    // Fuentes numéricas: se cargan únicamente los dígitos que realmente existan.
    const prefixes = new Set([cfg.hitCirclePrefix, cfg.comboPrefix, cfg.scorePrefix, 'default', 'score', 'scoreentry']);
    for (const prefix of prefixes) {
      // `SpriteFont` de osu!droid: dígitos, `.`→«comma», `%`→«percent», `x`, `d` y `p` (contador de dpp).
      const glyphs = new Map<string, string>(['0','1','2','3','4','5','6','7','8','9'].map((d) => [d, d] as const));
      if (prefix === 'scoreentry') for (const [c, n] of [['x', 'x'], [',', 'comma'], ['.', 'dot']] as const) glyphs.set(c, n);
      else if (prefix === cfg.comboPrefix || prefix === cfg.scorePrefix) for (const [c, n] of [['x', 'x'], ['.', 'comma'], ['%', 'percent'], ['d', 'd'], ['p', 'p']] as const) glyphs.set(c, n);
      for (const [glyph, assetName] of glyphs) {
        const entry = pickImage(fontAssetCandidates(prefix, assetName));
        if (!entry) continue;
        try { const bitmap = await decodeSkinBitmap(entry.bytes, entry.name.includes('@2x')); skin.fontTextures.set(`${prefix}\0${glyph}`, Texture.from(bitmap)); } catch { /* missing glyph */ }
      }
    }
    const animatedPatterns: { key: string; pattern: RegExp; index: (name: string) => number }[] = [
      { key: 'scorebarcolour', pattern: /^scorebar-colour-(\d+)(?:@2x)?\.png$/i, index: (n) => Number(/^scorebar-colour-(\d+)/i.exec(n)?.[1]) },
      { key: 'cursor', pattern: /^cursor-(\d+)(?:@2x)?\.png$/i, index: (n) => Number(/^cursor-(\d+)/i.exec(n)?.[1]) },
      { key: 'hitcircleoverlay', pattern: /^hitcircleoverlay-(\d+)(?:@2x)?\.png$/i, index: (n) => Number(/^hitcircleoverlay-(\d+)/i.exec(n)?.[1]) },
      { key: 'sliderfollowcircle', pattern: /^sliderfollowcircle-(\d+)(?:@2x)?\.png$/i, index: (n) => Number(/^sliderfollowcircle-(\d+)/i.exec(n)?.[1]) },
      { key: 'sliderb', pattern: /^sliderb(\d+)(?:@2x)?\.png$/i, index: (n) => Number(/^sliderb(\d+)/i.exec(n)?.[1]) },
      { key: 'followpoint', pattern: /^followpoint-(\d+)(?:@2x)?\.png$/i, index: (n) => Number(/^followpoint-(\d+)/i.exec(n)?.[1]) },
      ...['sliderstartcircle', 'sliderstartcircleoverlay', 'sliderendcircle', 'sliderendcircleoverlay'].map((key) => ({
        key, pattern: new RegExp(`^${key}-(\\d+)(?:@2x)?\\.png$`, 'i'), index: (n: string) => Number(/-(\d+)/.exec(n)?.[1]),
      })),
      { key: 'hitcircle', pattern: /^hitcircle-(\d+)(?:@2x)?\.png$/i, index: (n) => Number(/^hitcircle-(\d+)/i.exec(n)?.[1]) },
      { key: 'approachcircle', pattern: /^approachcircle-(\d+)(?:@2x)?\.png$/i, index: (n) => Number(/^approachcircle-(\d+)/i.exec(n)?.[1]) },
      { key: 'hit300', pattern: /^hit300-(\d+)(?:@2x)?\.png$/i, index: (n) => Number(/^hit300-(\d+)/i.exec(n)?.[1]) },
      { key: 'hit100', pattern: /^hit100-(\d+)(?:@2x)?\.png$/i, index: (n) => Number(/^hit100-(\d+)/i.exec(n)?.[1]) },
      { key: 'hit50', pattern: /^hit50-(\d+)(?:@2x)?\.png$/i, index: (n) => Number(/^hit50-(\d+)/i.exec(n)?.[1]) },
      { key: 'hit100k', pattern: /^hit100k-(\d+)(?:@2x)?\.png$/i, index: (n) => Number(/^hit100k-(\d+)/i.exec(n)?.[1]) },
      { key: 'hit300k', pattern: /^hit300k-(\d+)(?:@2x)?\.png$/i, index: (n) => Number(/^hit300k-(\d+)/i.exec(n)?.[1]) },
      { key: 'hit300g', pattern: /^hit300g-(\d+)(?:@2x)?\.png$/i, index: (n) => Number(/^hit300g-(\d+)/i.exec(n)?.[1]) },
      { key: 'hit0', pattern: /^hit0-(\d+)(?:@2x)?\.png$/i, index: (n) => Number(/^hit0-(\d+)/i.exec(n)?.[1]) },
    ];
    for (const spec of animatedPatterns) {
      const byIndex = new Map<number, ArchiveEntry>();
      // Las carpetas extra de una skin no deben pisar las de la raíz.
      const depth = (e: ArchiveEntry): number => e.path.split('/').length;
      const matching = entries.filter((e) => spec.pattern.test(e.name));
      const shallowest = Math.min(...matching.map(depth));
      for (const entry of matching.filter((e) => depth(e) === shallowest)) {
        const index = spec.index(entry.name);
        const current = byIndex.get(index);
        if (!current) byIndex.set(index, entry);
        else {
          const currentHigh = current.name.includes('@2x');
          const entryHigh = entry.name.includes('@2x');
          if (currentHigh !== entryHigh) {
            const high = entryHigh ? entry : current;
            const standard = entryHigh ? current : entry;
            const hd = pngDimensions(high.bytes);
            const sd = pngDimensions(standard.bytes);
            const true2x = !!hd && !!sd && Math.abs(hd.width - sd.width * 2) <= 2 && Math.abs(hd.height - sd.height * 2) <= 2;
            byIndex.set(index, true2x ? high : standard);
          }
        }
      }
      if (!byIndex.has(0)) continue; // animated skin names must start at frame zero
      const frames: ArchiveEntry[] = [];
      for (let index = 0; byIndex.has(index); index++) frames.push(byIndex.get(index)!);
      // Como osu!, la secuencia termina en el primer hueco.
      const textures: Texture[] = [];
      for (const entry of frames) {
        try {
          const bitmap = await decodeSkinBitmap(entry.bytes, entry.name.includes('@2x'));
          textures.push(Texture.from(bitmap));
        } catch { /* skip damaged frame */ }
      }
      if (textures.length === frames.length) skin.animations.set(spec.key, textures);
    }
    // Un PNG de 1x1 oculta el elemento, como en osu!droid. Pero si hay animación (sliderb0,
    // scorebar-colour-0…), mandan sus fotogramas.
    for (const [key, texture] of skin.textures) {
      if ((texture.width <= 2 || texture.height <= 2) && skin.animations.has(key) && !/^hit\d/.test(key)) skin.textures.delete(key);
    }
    return skin;
  }

  texture(name: string): Texture | undefined { return this.textures.get(name) ?? this.animations.get(name)?.[0]; }
  textureAt(name: string, timeMs: number): Texture | undefined {
    const frames = this.animations.get(name);
    if (!frames?.length) return this.texture(name);
    return frames[animationFrame(name, timeMs, frames.length, this.config.animationFramerate)];
  }
  digitTexture(prefix: string, digit: string): Texture | undefined { return this.fontTextures.get(`${prefix}\0${digit}`); }
  hasDigitSet(prefix: string, value = '0123456789'): boolean { return [...value].every((digit) => this.digitTexture(prefix, digit) !== undefined); }
  comboColor(index: number): number | null { return this.config.comboColors.length ? this.config.comboColors[index % this.config.comboColors.length]! : null; }
  hudItem(type: string): DroidHudLayout | undefined { return this.config.hudLayout.find((item) => item.type === type.toLowerCase()); }
  uiColor(name: string): number | null {
    const target = name.toLowerCase();
    const entry = Object.entries(this.config.uiColors).find(([key]) => key.toLowerCase() === target);
    return entry?.[1] ?? null;
  }

  /** true si la skin o el mapa traen ese sonido (aunque esté vacío para silenciarlo). */
  providesSound(name: string): boolean {
    return [...this.entries.map((e) => e.name), ...this.mapSamples.keys()].some((k) => k.split('/').pop()!.startsWith(`${name}.`));
  }

  async playHitSound(type: SkinSound = 'normal', rate = 1, sampleSet: SkinSampleSet = 0, sampleIndex = 0, volume = 1): Promise<void> {
    await this.playSample(`hit${type}`, rate, sampleSet, sampleIndex, volume);
  }

  async playSkinSound(name: 'spinnerspin' | 'spinnerbonus' | 'sectionpass' | 'sectionfail' | 'combobreak', rate = 1, volume = 1): Promise<void> {
    const mapKey = [...this.mapSamples.keys()].find((candidate) => candidate.split('/').pop()?.startsWith(`${name}.`));
    const skinKey = [...this.sounds.keys()].find((candidate) => candidate.startsWith(`${name}.`));
    const buffer = mapKey ? this.mapSamples.get(mapKey) : skinKey ? this.sounds.get(skinKey) : undefined;
    if (!buffer) return;
    this.context ??= new AudioContext();
    await this.context.resume();
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const gain = this.context.createGain();
    gain.gain.value = Math.max(0, Math.min(1, volume));
    source.connect(gain);
    gain.connect(this.context.destination);
    source.start();
  }

  async playCustomSample(filename: string, rate = 1, volume = 1): Promise<void> {
    const key = filename.replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
    const buffer = this.mapSamples.get(key) ?? this.mapSamples.get(key.split('/').pop() ?? '');
    if (!buffer) return;
    this.context ??= new AudioContext(); await this.context.resume();
    const source = this.context.createBufferSource(); source.buffer = buffer; source.playbackRate.value = rate;
    const gain = this.context.createGain(); gain.gain.value = Math.max(0, Math.min(1, volume));
    source.connect(gain); gain.connect(this.context.destination); source.start();
  }

  async playSliderSample(kind: 'sliderslide' | 'slidertick' | 'sliderwhistle', rate = 1, sampleSet: SkinSampleSet = 0, sampleIndex = 0, volume = 1): Promise<void> {
    await this.playSample(kind, rate, sampleSet, sampleIndex, volume);
  }

  private async playSample(sample: string, rate: number, sampleSet: SkinSampleSet, sampleIndex: number, volume = 1): Promise<void> {
    const candidates = sampleFileCandidates(sample, sampleSet, sampleIndex);
    let buffer: AudioBuffer | undefined;
    for (const candidate of candidates) {
      buffer = this.mapSamples.get(candidate) ?? this.sounds.get(candidate);
      if (buffer) break;
    }
    if (!buffer) return;
    this.context ??= new AudioContext(); await this.context.resume();
    const src = this.context.createBufferSource(); src.buffer = buffer; src.playbackRate.value = rate;
    const gain = this.context.createGain(); gain.gain.value = Math.max(0, Math.min(1, volume));
    src.connect(gain); gain.connect(this.context.destination); src.start();
  }

  async startSliderLoop(id: number, rate = 1, sampleSet: SkinSampleSet = 0, sampleIndex = 0, volume = 1, sample: 'sliderslide' | 'sliderwhistle' | 'spinnerspin' = 'sliderslide'): Promise<void> {
    this.unavailableSliderLoops.delete(id);
    const previous = this.sliderLoops.get(id);
    if (previous) { try { previous.stop(); } catch { /* already stopped */ } previous.disconnect(); this.sliderLoops.delete(id); }
    const generation = (this.sliderLoopGeneration.get(id) ?? 0) + 1;
    this.sliderLoopGeneration.set(id, generation);
    const candidates = sampleFileCandidates(sample, sampleSet, sampleIndex);
    let buffer: AudioBuffer | undefined;
    for (const candidate of candidates) {
      buffer = this.mapSamples.get(candidate) ?? this.sounds.get(candidate);
      if (buffer) break;
    }
    if (!buffer) { this.unavailableSliderLoops.add(id); return; }
    this.context ??= new AudioContext();
    await this.context.resume();
    if (this.sliderLoopGeneration.get(id) !== generation) return;
    const source = this.context.createBufferSource();
    const gain = this.context.createGain(); gain.gain.value = Math.max(0, Math.min(1, volume));
    source.buffer = buffer; source.loop = true; source.playbackRate.value = rate;
    source.connect(gain); gain.connect(this.context.destination); source.start();
    this.sliderLoops.set(id, source); this.sliderLoopGains.set(id, gain);
  }
  isSliderLooping(id: number): boolean { return this.sliderLoops.has(id) || this.pendingSliderLoops.has(id) || this.unavailableSliderLoops.has(id); }

  async ensureSliderLoop(id: number, rate = 1, sampleSet: SkinSampleSet = 0, sampleIndex = 0, volume = 1, sample: 'sliderslide' | 'sliderwhistle' | 'spinnerspin' = 'sliderslide'): Promise<void> {
    if (this.isSliderLooping(id)) return;
    this.pendingSliderLoops.add(id);
    try { await this.startSliderLoop(id, rate, sampleSet, sampleIndex, volume, sample); }
    finally { this.pendingSliderLoops.delete(id); }
  }

  stopSliderLoopsExcept(activeIds: ReadonlySet<number>): void {
    const ids = new Set([...this.sliderLoops.keys(), ...this.pendingSliderLoops, ...this.unavailableSliderLoops]);
    for (const id of ids) if (!activeIds.has(id)) this.stopSliderLoop(id);
  }

  stopSliderLoop(id: number): void {
    const source = this.sliderLoops.get(id);
    const hadPending = this.pendingSliderLoops.has(id);
    const wasUnavailable = this.unavailableSliderLoops.has(id);
    if (!source && !hadPending && !wasUnavailable) return;
    this.pendingSliderLoops.delete(id);
    this.unavailableSliderLoops.delete(id);
    this.sliderLoopGeneration.set(id, (this.sliderLoopGeneration.get(id) ?? 0) + 1);
    if (!source) return;
    try { source.stop(); } catch { /* already stopped */ }
    source.disconnect(); this.sliderLoops.delete(id);
    this.sliderLoopGains.get(id)?.disconnect(); this.sliderLoopGains.delete(id);
  }
  stopAllSliderLoops(): void { for (const id of new Set([...this.sliderLoops.keys(), ...this.pendingSliderLoops, ...this.unavailableSliderLoops])) this.stopSliderLoop(id); }

  async preloadSounds(_data: Uint8Array): Promise<void> {
    this.context ??= new AudioContext();
    for (const { name, bytes } of this.entries) {
      if (!/^(?:(?:(?:normal|soft|drum)-)?(?:hit(?:normal|whistle|finish|clap)|sliderslide|slidertick|sliderwhistle)\d*|spinnerspin|spinnerbonus|sectionpass|sectionfail|combobreak)\.(wav|ogg|mp3)$/.test(name)) continue;
      try { this.sounds.set(name, await this.context.decodeAudioData(bytes.slice().buffer as ArrayBuffer)); } catch { /* unsupported */ }
    }
  }

  clearMapSamples(): void { this.mapSamples.clear(); }

  async preloadMapSamples(files: ReadonlyMap<string, Uint8Array>, filenames: readonly string[]): Promise<void> {
    this.mapSamples.clear();
    this.context ??= new AudioContext();
    const wanted = new Set(filenames.map((name) => name.replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase()).filter(Boolean));
    const bankSound = /^(?:(?:(?:normal|soft|drum)-)?(?:hit(?:normal|whistle|finish|clap)|sliderslide|slidertick|sliderwhistle)\d*|spinnerspin|spinnerbonus|sectionpass|sectionfail|combobreak)\.(wav|ogg|mp3)$/;
    for (const [path, bytes] of files) {
      const normalized = path.replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
      const basename = normalized.split('/').pop() ?? normalized;
      if (!bankSound.test(basename) && !wanted.has(normalized) && !wanted.has(basename)) continue;
      try {
        const buffer = await this.context.decodeAudioData(bytes.slice().buffer as ArrayBuffer);
        this.mapSamples.set(normalized, buffer);
        this.mapSamples.set(basename, buffer);
      } catch { /* not an audio sample */ }
    }
  }

  get soundCount(): number { return this.sounds.size + this.mapSamples.size; }
}
