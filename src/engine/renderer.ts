import { skinColor } from './skinColor';
import { VideoOverlay, type MapStats } from './videoOverlay';
import { accentFrom } from './accent';
import type { StrainGraph } from '../replay/strain';
import { applyMove, keepInside, parseMoves, type HudElement, type HudMoves } from './hudPositions';
import { HitErrorMeter, METER_HEIGHT, METER_SCALE, meterWidth } from './hitErrorMeter';
import { bpmAt, COLOR_METER_WIDTH, drawColorMeter, drawPie, notesPerSecond, StatCounter, tapsPerSecond } from './droidHud';
import { AlphaFilter } from 'pixi.js';
import { Extras } from './extras';
import type { OnlineBoard } from '../replay/onlineLeaderboard';
import { BackgroundVideo } from './video';
import { parseStoryboard, Storyboard, type storyboardSetup } from './storyboard';
import { sectionAlpha, type SectionResult } from './sectionResult';
import { ExtraHud } from './extraHud';
import { Application, Container, Graphics, RenderTexture, Sprite, Text, Texture } from 'pixi.js';
import type { Beatmap, Circle, HitObject, Slider, Spinner } from '../beatmap/types';
import { fieldZoom } from './fieldZoom';
import { neededRotations, sampleSteps, spinnerProgress, spinnerTurns, SPINNER_STEP_MS } from './spinnerProgress';
import type { CursorTrack, FingerTrack } from '../replay/types';
import { judgementNames, recentEvents, stateAt, type JudgmentEvent } from '../replay/judgments';
import { flashlightPath, flashlightScale } from './flashlight';
import { computeModEffects, hiddenAlpha, type ModEffects } from '../replay/mods';
import { defaultSkinConfig } from './skin';
import { sliderBodyGeometry, danserSliderLayers, sliderBodyLayers, sliderBorderColorFor } from './sliderBody';
import { sliderTickPosition } from './sliderTicks';
import { videoSliderLayers } from './videoStyle';
import { loadModIcons } from './modIcons';
import type { DroidHudAnchor, DroidHudLayout, DroidSkin } from './skin';
import { statsAt, type StatTimeline } from '../replay/gameplayStats';
import type { PpTimeline } from '../replay/ppTimeline';
import { RollingSeries } from './rolling';
import { LEFT_SHIFT, VideoHud, type Live } from './videoHud';
import { DanserBoard } from './danserBoard';
import { arrowsOn, warningBlinks, WarningArrows } from './warningArrows';
import { ease, transition } from './rollingDigits';
import { parseRivals } from './extras';
import { healthBarState } from './healthBar';
import { HudFont, digitCellWidths } from './hudFont';
import { applyPieceScale, comboNumberText, layoutComboNumber, pieceScale } from './comboNumber';
import { danserCircle, danserFollowPoints, danserFollowState, danserJudgement, danserReverse, danserTick } from './danserStyle';
import { Intro, beatAt } from './intro';
import { backgroundAlpha, cursorAlpha, gameAlpha, hudAlpha, logoAlpha, parallaxOffset, resultsAlpha, warningAlpha, warningWindow, PARALLAX_AMOUNT, type Timeline } from './danserTimeline';
import { ResultsScreen } from './resultsScreen';
import { tr } from '../i18n';
import type { ResultsData } from '../replay/results';
import { DanserCursor, hsv, type PositionAt } from './danserCursor';
import { BURST_MS, JUDGEMENT_LIFETIME_MS, burstTransform, judgementTransform } from './judgementEffects';
import { backgroundBrightnessAt, backgroundLayout, gameplayConfig, grayTint, hitObjectDimFactor, type GameplayConfig } from './gameplayConfig';

const JUDGMENT_STYLE: Record<string, { label: string; color: number }> = {
  h300: { label: '300', color: 0x66ccff },
  h100: { label: '100', color: 0x88e070 },
  h50: { label: '50', color: 0xf0c040 },
  miss: { label: '✕', color: 0xff4455 },
};

export const VIEW_W = 1280;
export const VIEW_H = 720;
/**
 * Escala osu!pixel -> pantalla del campo de juego (512x384). osu!droid dibuja el campo con alto `MAP_ACTUAL_HEIGHT =
 * RES_HEIGHT · 0,8` centrado en pantalla (`Constants`, `Utils.trackToRealCoords`), es decir `RES_HEIGHT / 480` por
 * osu!pixel (`HitObject.screenSpaceGameplayScale`). Con playfieldSize = 100 % (por defecto) no hay zoom adicional.
 */
const FIELD_SCALE = VIEW_H / 480;

// Avoid artificial streaks when replay frames are sparse or contain teleports.
const HIT_FADE_MS = 240;
const MISS_FADE_MS = 100;
type Judge = { time: number; hit: boolean; missFadeFrom?: number };
const SLIDER_FADE_OUT_MS = 220;
const OBJECT_LINGER_MS = 600; // un golpe tardío + 240 ms de salida
/** `spinner-clear`: aparece en 250 ms al completar, como en osu!droid. */
const SPINNER_CLEAR_MS = 250;
const SNAKE_STEP_PX = 2;

interface View {
  container: Container;
  update(t: number): void;
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const rgb = (c: [number, number, number]): number => (c[0] << 16) | (c[1] << 8) | c[2];

function anchorFractions(anchor: DroidHudAnchor): { x: number; y: number } {
  const x = anchor.endsWith('Left') ? 0 : anchor.endsWith('Right') ? 1 : 0.5;
  const y = anchor.startsWith('Top') ? 0 : anchor.startsWith('Bottom') ? 1 : 0.5;
  return { x, y };
}

function hudAnchorPoint(anchor: DroidHudAnchor): { x: number; y: number } {
  const f = anchorFractions(anchor);
  return { x: f.x * VIEW_W, y: f.y * VIEW_H };
}

function placeHudContainer(container: Container, layout: DroidHudLayout, width?: number, height?: number): void {
  const bounds = container.getLocalBounds();
  const origin = anchorFractions(layout.origin);
  const anchor = hudAnchorPoint(layout.anchor);
  container.pivot.set(
    bounds.x + (width ?? bounds.width) * origin.x,
    bounds.y + (height ?? bounds.height) * origin.y,
  );
  container.position.set(anchor.x + layout.x, anchor.y + layout.y);
  container.scale.set(layout.scale);
}

function placeHudText(text: Text, layout: DroidHudLayout): void {
  const origin = anchorFractions(layout.origin);
  const anchor = hudAnchorPoint(layout.anchor);
  text.anchor.set(origin.x, origin.y);
  text.position.set(anchor.x + layout.x, anchor.y + layout.y);
  text.scale.set(layout.scale);
}

/** Posiciones por defecto en píxeles de pantalla (1280×720) cuando la skin no define el elemento en `HUD`. */
const HUD_DEFAULTS: Record<string, DroidHudLayout> = {
  // Valores de `HUDSkinData.Default` de osu!droid (1.8.2.1).
  health_bar: { type: 'health_bar', x: 0, y: 0, anchor: 'TopLeft', origin: 'TopLeft', scale: 1 },
  combo_counter: { type: 'combo_counter', x: 10, y: -10, anchor: 'BottomLeft', origin: 'BottomLeft', scale: 1.28 },
  accuracy_counter: { type: 'accuracy_counter', x: -17, y: 9, anchor: 'TopRight', origin: 'TopRight', scale: 0.6 * 0.96 },
  score_counter: { type: 'score_counter', x: -10, y: 0, anchor: 'TopRight', origin: 'TopRight', scale: 0.96 },
  hit_error_meter: { type: 'hit_error_meter', x: 0, y: 0, anchor: 'BottomCenter', origin: 'BottomCenter', scale: 1 },
  avg_offset_counter: { type: 'avg_offset_counter', x: -10, y: -32, anchor: 'BottomRight', origin: 'BottomRight', scale: 1 },
  linear_song_progress: { type: 'linear_song_progress', x: -14, y: 86, anchor: 'TopRight', origin: 'TopRight', scale: 1 },
};
function fitSprite(sprite: Sprite, texture: Texture, diameter: number): void {
  const w = Math.max(1, texture.width);
  const h = Math.max(1, texture.height);
  sprite.scale.set(diameter / Math.max(w, h));
}

function fadeInAlpha(t: number, o: HitObject, preempt: number, fadeIn: number): number {
  return clamp01((t - (o.time - preempt)) / fadeIn);
}

function makeNumber(n: number, r: number, skin: DroidSkin | null = null): Container | Text {
  const text = comboNumberText(n, skin);
  const layout = skin ? layoutComboNumber(text, r, skin) : null;
  if (skin && layout) {
    const root = new Container();
    const glyphScale = pieceScale(r) * skin.config.comboTextScale;
    for (const g of layout.glyphs) {
      const sprite = new Sprite(g.texture);
      sprite.scale.set(glyphScale);
      sprite.position.set(g.x, 0);
      root.addChild(sprite);
    }
    root.pivot.set(layout.width / 2, layout.height / 2);
    root.label = 'comboNumber';
    return root;
  }
  const txt = new Text({
    text,
    style: { fill: 0xffffff, fontSize: Math.round(r * 1.4), fontWeight: 'bold', fontFamily: 'sans-serif' },
    resolution: 3,
  });
  txt.anchor.set(0.5);
  txt.label = 'comboNumber';
  return txt;
}

function makeDisc(color: number, r: number): Graphics {
  const g = new Graphics();
  g.circle(0, 0, r).fill({ color, alpha: 1 });
  g.circle(0, 0, r * 0.78).fill({ color: 0x000000, alpha: 0.22 });
  g.circle(0, 0, r * 0.94).stroke({ width: r * 0.12, color: 0xffffff, alpha: 1 });
  return g;
}

function makeApproach(color: number, r: number): Graphics {
  const g = new Graphics();
  g.circle(0, 0, r).stroke({ width: r * 0.07, color, alpha: 1 });
  return g;
}

/** Grado en vivo: reglas de osu!standard como `calculateGrade` de tosu (github.com/tosuapp/tosu, LGPL-3.0). */
function liveGrade(s: { n300: number; n100: number; n50: number; misses: number }, silver: boolean): string {
  const total = s.n300 + s.n100 + s.n50 + s.misses;
  const r = total ? s.n300 / total : 1;
  const clean = s.misses === 0;
  const grade = r === 1 ? 'X' : r > 0.9 && s.n50 / total < 0.01 && clean ? 'S'
    : (r > 0.8 && clean) || r > 0.9 ? 'A' : (r > 0.7 && clean) || r > 0.8 ? 'B' : r > 0.6 ? 'C' : 'D';
  return silver && (grade === 'X' || grade === 'S') ? `${grade}H` : grade;
}

/** Arcoíris de danser (8°/s), en pasos de 0,5 s para no redibujar cada slider en cada fotograma. */
const rainbowAt = (t: number): number => hsv(4 * Math.floor(t / 500));
const dimmed = (color: number, gray: number): number =>
  [16, 8, 0].reduce((v, shift) => (v << 8) | Math.round((((color >> shift) & 255) * (gray & 255)) / 255), 0);

/** `skin.GetInfo().Version < 2` de danser. */
const isLegacySkin = (skin: DroidSkin | null): boolean => Number(skin?.config.version) < 2;

class CircleView implements View {
  readonly container = new Container();
  /** Ajustes del cliente (`dimHitObjects`); los fija `createView`. */
  gameplay: GameplayConfig = gameplayConfig();
  private readonly approach: Graphics | Sprite;
  private readonly body = new Container();
  private readonly skin: DroidSkin | null;
  private circleSprite: Sprite | null = null;
  private overlaySprite: Sprite | null = null;
  private approachBaseScale = 1;
  get approachView(): Graphics | Sprite { return this.approach; }
  /** Juicio del replay: al producirse, la pieza se retira (GameplayHitCircle.removeFromScene). */
  judge: Judge | null = null;
  private numberView: Container | null = null;

  constructor(
    private readonly o: Circle,
    r: number,
    color: number,
    private readonly preempt: number,
    private readonly fadeIn: number,
    private readonly approachScaleRatio: number,
    private readonly hidden = false,
    skin: DroidSkin | null = null,
  ) {
    this.skin = skin;
    this.container.position.set(o.pos.x, o.pos.y);
    const circleTexture = skin?.texture('hitcircle');
    const overlayTexture = skin?.texture('hitcircleoverlay');
    if (circleTexture) {
      const sprite = new Sprite(circleTexture); sprite.anchor.set(0.5); applyPieceScale(sprite, r); sprite.tint = color;
      this.circleSprite = sprite; this.body.addChild(sprite);
      if (overlayTexture && skin?.config.hitCircleOverlayAboveNumber === false) { const overlay = new Sprite(overlayTexture); overlay.anchor.set(0.5); applyPieceScale(overlay, r); this.overlaySprite = overlay; this.body.addChild(overlay); }
    } else this.body.addChild(makeDisc(color, r));
    this.numberView = makeNumber(o.comboNumber, r, skin);
    this.body.addChild(this.numberView);
    if (circleTexture && overlayTexture && skin?.config.hitCircleOverlayAboveNumber !== false) { const overlay = new Sprite(overlayTexture); overlay.anchor.set(0.5); applyPieceScale(overlay, r); this.overlaySprite = overlay; this.body.addChild(overlay); }
    const approachTexture = skin?.texture('approachcircle');
    if (approachTexture) { const sp = new Sprite(approachTexture); sp.anchor.set(0.5); fitSprite(sp, approachTexture, r * 2); sp.tint = color; this.approachBaseScale = sp.scale.x; this.approach = sp; }
    else this.approach = makeApproach(color, r);
    this.container.addChild(this.body, this.approach);
  }

  update(t: number): void {
    const o = this.o;
    // GameplayHitCircle: `circlePiece` (círculo, número y overlay, no el approach circle) con dim hasta 400 ms antes del hit.
    this.body.tint = grayTint(hitObjectDimFactor(t, o.time, this.gameplay));
    if (this.circleSprite) this.circleSprite.texture = this.skin?.textureAt('hitcircle', t - (o.time - this.preempt)) ?? this.circleSprite.texture;
    if (this.overlaySprite) this.overlaySprite.texture = this.skin?.textureAt('hitcircleoverlay', t - o.time) ?? this.overlaySprite.texture;
    if (this.approach instanceof Sprite) this.approach.texture = this.skin?.textureAt('approachcircle', t - (o.time - this.preempt)) ?? this.approach.texture;
    if (this.gameplay.colorStyle === 'rainbow') {
      const color = rainbowAt(t);
      if (this.circleSprite) this.circleSprite.tint = color;
      if (this.approach instanceof Sprite) this.approach.tint = color;
    }
    const judge = this.judge;
    if (this.gameplay.animationStyle === 'danser') {
      const s = danserCircle(t, { time: o.time, preempt: this.preempt, fadeIn: this.fadeIn, hidden: this.hidden, judge, legacy: isLegacySkin(this.skin) });
      this.body.tint = 0xffffff;
      this.container.alpha = 1;
      this.body.alpha = s.alpha;
      this.body.scale.set(s.scale);
      if (this.numberView) { this.numberView.alpha = s.numberAlpha; this.numberView.scale.set(isLegacySkin(this.skin) ? 1 : 1 / s.scale); }
      this.approach.visible = s.approachAlpha > 0;
      this.approach.alpha = s.approachAlpha;
      this.approach.scale.set(this.approachBaseScale * (1 + (s.approachScale - 1) * this.approachScaleRatio));
      return;
    }
    if (judge && t >= judge.time) {
      this.approach.visible = false;
      this.body.scale.set(1);
      this.container.alpha = judge.hit ? 0 : 1 - clamp01((t - judge.time) / MISS_FADE_MS);
      return;
    }
    if (this.hidden) {
      // HD: sin círculo de aproximación; se desvanece antes del hit
      this.approach.visible = false;
      this.body.scale.set(1);
      this.container.alpha = t < o.time ? hiddenAlpha(t, o.time, this.preempt) : 0;
      return;
    }
    if (t < o.time || judge) {
      const a = fadeInAlpha(t, o, this.preempt, this.fadeIn);
      this.container.alpha = a;
      this.body.scale.set(1);
      this.approach.visible = true;
      const remaining = clamp01((o.time - t) / this.preempt);
      this.approach.scale.set(this.approachBaseScale * (1 + (3 * this.approachScaleRatio - 1) * remaining));
    } else {
      const p = clamp01((t - o.time) / HIT_FADE_MS);
      this.approach.visible = false;
      this.container.alpha = 1 - p;
      this.body.scale.set(1 + 0.4 * p);
    }
  }
}

/**
 * Dibuja las capas sin que se mezclen entre sí ni consigo mismas (equivale al búfer de profundidad
 * del cliente): se vacía el hueco de cada capa («erase») y se rellena con «max», que no acumula alfa.
 */
function drawSliderBody(target: Container, points: Parameters<typeof sliderBodyGeometry>[0], layers: ReturnType<typeof sliderBodyLayers>): void {
  layers.forEach((layer, index) => {
    const triangles = sliderBodyGeometry(points, layer.width);
    const pass = (blendMode: 'erase' | 'max', color: number, alpha: number): void => {
      const g = new Graphics();
      g.blendMode = blendMode;
      for (const triangle of triangles) g.poly(triangle.points).fill({ color, alpha });
      target.addChild(g);
    };
    if (index > 0) pass('erase', 0xffffff, 1);
    pass('max', layer.color, layer.alpha);
  });
}

class SliderView implements View {
  judge: Judge | null = null;
  readonly container = new Container();
  /** Ajustes del cliente (`dimHitObjects`); los fija `createView`. */
  gameplay: GameplayConfig = gameplayConfig();
  private readonly head = new Container();
  private readonly approach: Graphics | Sprite;
  private readonly ball = new Container();
  private readonly followRing: Graphics;
  private readonly arrowEnd: Graphics | Sprite | null;
  private readonly arrowStart: Graphics | Sprite | null;
  private readonly bodyG: Sprite;
  private bodyTexture: RenderTexture | null = null;
  private readonly renderer: Application['renderer'];
  private bodyShape: Container | null = null;
  private bodyRasterRoot: Container | null = null;
  private bodyLayers: ReturnType<typeof sliderBodyLayers> = [];
  private bodyLastRange = '';
  private baseColor = 0;
  private layerKey = '';
  private layersFor: ((style: GameplayConfig['sliderStyle'], color: number) => ReturnType<typeof sliderBodyLayers>) | null = null;
  private readonly endBase: { x: number; y: number };
  private readonly tickLayer = new Container();
  private readonly tickViews: { sprite: Sprite | Graphics; time: number; scale: number }[] = [];
  private headNumber: Container | null = null;
  private arrowEndRotation = 0;
  private readonly skin: DroidSkin | null;
  private headSprite: Sprite | null = null;
  private headOverlaySprite: Sprite | null = null;
  private ballSprite: Sprite | null = null;
  private ballView: Container | null = null;
  private followSprite: Sprite | null = null;
  private endCap: Container | null = null;
  private endCapSprite: Sprite | null = null;
  private endCapOverlay: Sprite | null = null;
  private followBaseScale = 1;
  private approachBaseScale = 1;
  private ballBaseScaleX = 1;
  private readonly followRadius: number;
  private arrowEndBaseScale = 1;
  private arrowStartBaseScale = 1;

  constructor(
    app: Application,
    private readonly o: Slider,
    r: number,
    color: number,
    private readonly preempt: number,
    private readonly fadeIn: number,
    private readonly approachScaleRatio: number,
    private readonly hidden = false,
    skin: DroidSkin | null = null,
    private readonly cursorIsFollowing: (t: number, x: number, y: number, radius: number) => boolean = () => false,
    borderColor = 0xffffff,
    bodyOnlyStdPc = false,
  ) {
    this.skin = skin;
    this.followRadius = r * 2.4;
    this.renderer = app.renderer;
    const pts = o.path.points;
    let body = new Sprite(Texture.EMPTY);

    if (pts.length) {
      const bodyShape = new Container();
      const cfg = skin?.config ?? defaultSkinConfig();
      this.baseColor = color;
      this.layersFor = (style, bodyColor) => (style === 'video' ? videoSliderLayers(r, bodyColor, cfg)
        : style === 'danser' ? danserSliderLayers(r, bodyColor) : sliderBodyLayers(cfg, r, o.pixelLength, bodyColor, borderColor));
      const bodyLayers = this.layersFor(bodyOnlyStdPc ? 'video' : 'skin', color);

      drawSliderBody(bodyShape, pts, bodyLayers);

      const bounds = bodyShape.getLocalBounds();
      if (bounds.width > 0 && bounds.height > 0) {
        const padding = 2;
        const texture = RenderTexture.create({
          width: Math.max(1, Math.ceil(bounds.width + padding * 2)),
          height: Math.max(1, Math.ceil(bounds.height + padding * 2)),
          resolution: Math.max(1, app.renderer.resolution * FIELD_SCALE),
        });

        const rasterRoot = new Container();
        bodyShape.position.set(padding - bounds.x, padding - bounds.y);
        rasterRoot.addChild(bodyShape);

        app.renderer.render({
          container: rasterRoot,
          target: texture,
          clear: true,
          clearColor: [0, 0, 0, 0],
        });

        // Se conservan para actualizar la geometría durante el snaking.
        this.bodyShape = bodyShape;
        this.bodyRasterRoot = rasterRoot;
        this.bodyLayers = bodyLayers;
        this.bodyTexture = texture;

        body = new Sprite(texture);
        body.position.set(bounds.x - padding, bounds.y - padding);
      } else {
        bodyShape.destroy({ children: true });
      }
    }

    this.bodyG = body;
    skin = this.skin;

    // osu!droid crea un SliderTickSprite por cada nodo interior y usa
    // `sliderscorepoint` de la skin (no sliderpoint10/30).
    const tickTexture = skin?.texture('sliderscorepoint');
    for (const tickTime of o.tickTimes) {
      const tick = sliderTickPosition(o, tickTime);
      if (!tick) continue;
      const point = o.path.positionAt(tick.progress);
      let sprite: Sprite | Graphics;
      if (tickTexture) {
        sprite = new Sprite(tickTexture);
        sprite.anchor.set(0.5);
        // osu!droid renders slider score points in gameplay-piece scale,
        // rather than as a fixed half-size texture. This keeps their size
        // proportional to Circle Size just like the head and tail pieces.
        applyPieceScale(sprite, r);
      } else {
        const dot = new Graphics();
        dot.circle(0, 0, 4).fill({ color: 0xffffff, alpha: 1 });
        sprite = dot;
        sprite.scale.set(pieceScale(r));
      }
      sprite.position.set(point.x, point.y);
      sprite.alpha = 0;
      this.tickLayer.addChild(sprite);
      this.tickViews.push({ sprite, time: tickTime, scale: sprite.scale.x });
    }

    this.head.position.set(o.pos.x, o.pos.y);
    const circleTexture = skin?.texture('sliderstartcircle') ?? skin?.texture('hitcircle');
    const overlayTexture = skin?.texture('sliderstartcircleoverlay') ?? skin?.texture('hitcircleoverlay');
    if (circleTexture) { const sp = new Sprite(circleTexture); sp.anchor.set(0.5); applyPieceScale(sp, r); sp.tint = color; this.headSprite = sp; this.head.addChild(sp); if (overlayTexture && skin?.config.hitCircleOverlayAboveNumber === false) { const overlay = new Sprite(overlayTexture); overlay.anchor.set(0.5); applyPieceScale(overlay, r); this.headOverlaySprite = overlay; this.head.addChild(overlay); } }
    else this.head.addChild(makeDisc(color, r));
    this.headNumber = makeNumber(o.comboNumber, r, skin);
    this.head.addChild(this.headNumber);
    if (circleTexture && overlayTexture && skin?.config.hitCircleOverlayAboveNumber !== false) { const overlay = new Sprite(overlayTexture); overlay.anchor.set(0.5); applyPieceScale(overlay, r); this.headOverlaySprite = overlay; this.head.addChild(overlay); }
    const approachTexture = skin?.texture('approachcircle');
    if (approachTexture) { const sp = new Sprite(approachTexture); sp.anchor.set(0.5); fitSprite(sp, approachTexture, r * 2); sp.tint = color; this.approachBaseScale = sp.scale.x; this.approach = sp; }
    else this.approach = makeApproach(color, r);
    this.approach.position.set(o.pos.x, o.pos.y);

    // The end circle belongs to the slider tail (the initial endpoint for an
    // even number of spans), not to every repeat arrow.
    const endTexture = skin?.texture('sliderendcircle');
    const endOverlayTexture = skin?.texture('sliderendcircleoverlay');
    if (endTexture) {
      const end = new Container();
      const endPos = o.path.positionAt(o.slides % 2 === 0 ? 0 : 1);
      end.position.set(endPos.x, endPos.y);
      const endSprite = new Sprite(endTexture); endSprite.anchor.set(0.5); applyPieceScale(endSprite, r); endSprite.tint = color;
      this.endCapSprite = endSprite; end.addChild(endSprite);
      if (endOverlayTexture) { const overlay = new Sprite(endOverlayTexture); overlay.anchor.set(0.5); applyPieceScale(overlay, r); this.endCapOverlay = overlay; end.addChild(overlay); }
      this.endCap = end;
    }

    const ballTexture = skin?.texture('sliderb');
    const ballG = ballTexture ? new Sprite(ballTexture) : new Graphics();
    if (ballG instanceof Sprite) { ballG.anchor.set(0.5); applyPieceScale(ballG, r); this.ballBaseScaleX = ballG.scale.x; this.ballSprite = ballG; }
    else { ballG.circle(0, 0, r * 0.9).fill({ color: 0xffffff, alpha: 0.9 }); ballG.circle(0, 0, r * 0.9).stroke({ width: r * 0.1, color, alpha: 1 }); }
    this.followRing = new Graphics();
    const followTexture = skin?.texture('sliderfollowcircle');
    if (followTexture) {
      const follow = new Sprite(followTexture);
      follow.anchor.set(0.5);
      // Droid skin sprites use the same osu!pixel -> screen scale as other
      // gameplay pieces. Do not force every skin's follow-circle art into a
      // synthetic 4.8r square; preserve its authored dimensions/aspect ratio.
      applyPieceScale(follow, r);
      this.followBaseScale = follow.scale.x;
      this.followSprite = follow;
      this.ball.addChild(follow);
    }
    else { this.followRing.circle(0, 0, r * 2.4).stroke({ width: r * 0.12, color: 0xffffff, alpha: 0.55 }); this.ball.addChild(this.followRing); }
    this.ball.addChild(ballG);
    this.ballView = ballG;
    // The follow ring is a contact indicator, not a permanent slider decoration.
    if (this.followSprite) this.followSprite.visible = false;
    else this.followRing.visible = false;
    this.ball.visible = false;

    this.arrowEnd = o.slides > 1 ? this.makeArrow(1, r, skin) : null;
    this.arrowStart = o.slides > 2 ? this.makeArrow(0, r, skin) : null;
    if (this.arrowEnd) { this.arrowEndBaseScale = this.arrowEnd.scale.x; this.arrowEndRotation = this.arrowEnd.rotation; }
    if (this.arrowStart) this.arrowStartBaseScale = this.arrowStart.scale.x;

    this.endBase = { x: this.endCap?.position.x ?? 0, y: this.endCap?.position.y ?? 0 };

    this.container.addChild(body, this.tickLayer);
    if (this.arrowEnd) this.container.addChild(this.arrowEnd);
    if (this.arrowStart) this.container.addChild(this.arrowStart);
    if (this.endCap) this.container.addChild(this.endCap);
    this.container.addChild(this.head, this.ball, this.approach);
  }

  /** Dibuja el tramo [from, to] del camino (fracciones de su longitud). */
  /** Puntos y capas del cuerpo visible, para el slider merge. */
  mergePoints: Parameters<typeof sliderBodyGeometry>[0] | null = null;
  get mergeBody() {
    this.bodyG.renderable = false;
    return this.mergePoints && this.bodyG.visible ? { points: this.mergePoints, layers: this.bodyLayers, alpha: this.container.alpha * this.bodyG.alpha } : null;
  }

  private updateBody(from: number, to: number): void {
    const shape = this.bodyShape;
    const root = this.bodyRasterRoot;
    const texture = this.bodyTexture;
    const path = this.o.path;

    if (!shape || !root || !texture) return;

    // El snaking se redibuja cada ~2 osu!px: con 120 fps y desenfoque, hacerlo en cada subfotograma no se ve y cuesta mucho.
    const step = SNAKE_STEP_PX / Math.max(SNAKE_STEP_PX, path.length);
    const snap = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : Math.min(1, Math.round(v / step) * step));
    const a = snap(from);
    const b = Math.max(a, snap(to));
    const key = `${a.toFixed(4)}:${b.toFixed(4)}`;
    if (key === this.bodyLastRange) return;
    this.bodyLastRange = key;

    for (const child of shape.removeChildren()) child.destroy();
    this.bodyG.visible = b > a && path.points.length >= 2;
    if (this.bodyG.visible) {
      const inner = path.points.filter((_, i) => path.cum[i]! > a * path.length && path.cum[i]! < b * path.length);
      this.mergePoints = [path.positionAt(a), ...inner, path.positionAt(b)];
      drawSliderBody(shape, this.mergePoints, this.bodyLayers);
    }

    // El Graphics conserva su posición dentro del rasterRoot.
    this.renderer.render({
      container: root,
      target: texture,
      clear: true,
      clearColor: [0, 0, 0, 0],
    });
  }

  get approachView(): Graphics | Sprite { return this.approach; }

  destroy(): void {
    if (!this.approach.destroyed) this.approach.destroy();
    this.container.destroy({ children: true });
    this.bodyRasterRoot?.destroy({ children: true });
    this.bodyRasterRoot = null;
    this.bodyShape = null;
    this.bodyLayers = [];
    this.bodyTexture?.destroy(true);
    this.bodyTexture = null;
  }

  /** Flecha de reversa en un extremo del camino apuntando hacia el interior. */
  private makeArrow(atProgress: 0 | 1, r: number, skin: DroidSkin | null): Graphics | Sprite {
    const path = this.o.path;
    const p = path.positionAt(atProgress);
    const q = path.positionAt(atProgress === 1 ? Math.max(0, 1 - 12 / Math.max(1, path.length)) : Math.min(1, 12 / Math.max(1, path.length)));
    const texture = skin?.texture('reversearrow');
    const g: Graphics | Sprite = texture ? new Sprite(texture) : new Graphics();
    if (g instanceof Sprite) {
      g.anchor.set(0.5);
      applyPieceScale(g, r);
    } else {
      const s = r * 0.5;
      g.poly([-s, -s * 0.8, s, 0, -s, s * 0.8]).fill({ color: 0xffffff, alpha: 0.95 });
    }
    g.position.set(p.x, p.y);
    g.rotation = Math.atan2(q.y - p.y, q.x - p.x);
    return g;
  }

  update(t: number): void {
    const o = this.o;
    // GameplaySlider.applyDim: cabeza, cola, flecha final y cuerpo (no la bola, el follow circle ni los ticks).
    const dim = grayTint(hitObjectDimFactor(t, o.time, this.gameplay));
    this.head.tint = dim;
    if (this.endCap) this.endCap.tint = dim;
    if (this.arrowEnd) this.arrowEnd.tint = dim;
    this.bodyG.tint = dim;
    // Snake-in (GameplaySlider): el camino se completa en el primer tercio del preempt.
    const snakeIn = this.gameplay.snakingInSliders ? clamp01((t - (o.time - this.preempt)) / (this.preempt / 3)) : 1;
    let from = 0;
    let to = snakeIn;
    // Snake-out: solo en el último recorrido y si la cabeza se golpeó; la cola sigue a la bola.
    // En el video el cuerpo no se recoge: solo se desvanece.
    const snakeOut = this.gameplay.snakingOutSliders && (this.judge?.hit ?? false) && t >= this.judge!.time;
    const lastSpanStart = o.time + (o.slides - 1) * o.slideDuration;
    if (snakeOut && t >= lastSpanStart) {
      const frac = clamp01((t - lastSpanStart) / o.slideDuration);
      if (o.slides % 2 === 1) from = frac;
      else to = 1 - frac;
    }
    this.updateBody(from, to);
    this.bodyG.alpha = snakeOut && t > o.endTime ? 1 - clamp01((t - o.endTime) / 40) : 1;
    // La cola y la flecha final acompañan al extremo mientras el cuerpo entra.
    const tip = o.path.positionAt(snakeIn);
    if (this.endCap) this.endCap.position.set(this.endBase.x + tip.x - o.path.positionAt(1).x, this.endBase.y + tip.y - o.path.positionAt(1).y);
    this.arrowEnd?.position.set(tip.x, tip.y);
    if (this.headSprite) this.headSprite.texture = this.skin?.textureAt('sliderstartcircle', t - (o.time - this.preempt)) ?? this.skin?.textureAt('hitcircle', t - (o.time - this.preempt)) ?? this.headSprite.texture;
    if (this.headOverlaySprite) this.headOverlaySprite.texture = this.skin?.textureAt('sliderstartcircleoverlay', t - o.time) ?? this.skin?.textureAt('hitcircleoverlay', t - o.time) ?? this.headOverlaySprite.texture;
    if (this.endCapSprite) this.endCapSprite.texture = this.skin?.textureAt('sliderendcircle', t - (o.time - this.preempt)) ?? this.endCapSprite.texture;
    if (this.endCapOverlay) this.endCapOverlay.texture = this.skin?.textureAt('sliderendcircleoverlay', t - (o.time - this.preempt)) ?? this.endCapOverlay.texture;
    if (this.ballSprite) this.ballSprite.texture = this.skin?.textureAt('sliderb', t) ?? this.ballSprite.texture;
    if (this.followSprite) this.followSprite.texture = this.skin?.textureAt('sliderfollowcircle', t) ?? this.followSprite.texture;
    if (this.approach instanceof Sprite) this.approach.texture = this.skin?.textureAt('approachcircle', t - (o.time - this.preempt)) ?? this.approach.texture;
    const a = fadeInAlpha(t, o, this.preempt, this.fadeIn);
    let alpha = a;
    if (t > o.endTime) alpha = 1 - clamp01((t - o.endTime) / SLIDER_FADE_OUT_MS);
    this.container.alpha = alpha;

    // En el cliente oficial el tick entra desde 0.5x con un pequeño rebote,
    // permanece visible hasta su instante y se desvanece durante 150 ms.
    for (const tick of this.tickViews) {
      const elapsed = t - (tick.time - this.preempt);
      const appear = clamp01(elapsed / 150);
      const fadeOutDuration = Math.min(Math.max(0, this.preempt - 150), 1000);
      const fadeOutStart = tick.time - fadeOutDuration;
      const fadeOut = this.hidden && fadeOutDuration > 0
        ? clamp01((t - fadeOutStart) / fadeOutDuration)
        : clamp01((t - tick.time) / 150);
      const eased = 1 - Math.pow(1 - appear, 3);
      tick.sprite.alpha = appear * (1 - fadeOut);
      tick.sprite.scale.set(tick.scale * (0.5 + 0.5 * eased));
    }

    if (this.hidden) {
      // HD: el cuerpo aparece y se desvanece a lo largo del slider; la cabeza como un círculo HD; sin aproximación
      const fadeIn = clamp01((t - (o.time - this.preempt)) / (0.4 * this.preempt));
      this.container.alpha = t > o.endTime ? 0 : 1;
      const bodyAlpha = t < o.time ? fadeIn : 1 - clamp01((t - o.time) / Math.max(1, o.endTime - o.time));
      this.bodyG.alpha = bodyAlpha;
      if (this.arrowEnd) this.arrowEnd.alpha = bodyAlpha;
      if (this.arrowStart) this.arrowStart.alpha = bodyAlpha;
      this.head.alpha = t < o.time ? hiddenAlpha(t, o.time, this.preempt) : 0;
      this.head.scale.set(1);
      this.approach.visible = false;
    } else
    // cabeza: desaparece al llegar el hit
    if (t < o.time) {
      this.head.alpha = 1;
      this.head.scale.set(1);
      this.approach.visible = true;
      const remaining = clamp01((o.time - t) / this.preempt);
      this.approach.scale.set(this.approachBaseScale * (1 + (3 * this.approachScaleRatio - 1) * remaining));
    } else {
      const p = clamp01((t - o.time) / HIT_FADE_MS);
      this.approach.visible = false;
      this.head.alpha = 1 - p;
      this.head.scale.set(1 + 0.4 * p);
    }

    if (this.judge) {
      if (t >= this.judge.time) {
        this.approach.visible = false;
        this.head.scale.set(1);
        this.head.alpha = this.judge.hit ? 0 : 1 - clamp01((t - this.judge.time) / MISS_FADE_MS);
      } else if (t >= o.time) {
        this.head.alpha = 1;
        this.head.scale.set(1);
      }
    }

    const rainbow = this.gameplay.colorStyle === 'rainbow';
    const bodyColor = rainbow ? rainbowAt(t) : this.baseColor;
    if (rainbow) {
      if (this.headSprite) this.headSprite.tint = dimmed(bodyColor, this.head.tint);
      if (this.endCapSprite) this.endCapSprite.tint = bodyColor;
      if (this.approach instanceof Sprite) this.approach.tint = bodyColor;
    }
    const layerKey = `${this.gameplay.sliderStyle}:${bodyColor}`;
    if (layerKey !== this.layerKey && this.layersFor) {
      this.layerKey = layerKey;
      this.bodyLayers = this.layersFor(this.gameplay.sliderStyle, bodyColor);
      this.bodyLastRange = '';
      this.updateBody(from, to);
    }

    const danser = this.gameplay.animationStyle === 'danser';
    if (danser) {
      const s = danserCircle(t, { time: o.time, preempt: this.preempt, fadeIn: this.fadeIn, hidden: this.hidden, judge: this.judge, legacy: isLegacySkin(this.skin) });
      for (const view of [this.head, this.bodyG, this.endCap, this.arrowEnd]) if (view) view.tint = 0xffffff;
      this.head.alpha = s.alpha;
      this.head.scale.set(s.scale);
      if (this.headNumber) { this.headNumber.alpha = s.numberAlpha; this.headNumber.scale.set(isLegacySkin(this.skin) ? 1 : 1 / s.scale); }
      this.approach.visible = s.approachAlpha > 0;
      this.approach.alpha = s.approachAlpha;
      this.approach.scale.set(this.approachBaseScale * (1 + (s.approachScale - 1) * this.approachScaleRatio));
    }

    const sliding = t >= o.time && t <= o.endTime;
    this.ball.visible = sliding;
    const u = (t - o.time) / o.slideDuration;
    const idx = Math.min(o.slides - 1, Math.max(0, Math.floor(u)));
    if (sliding) {
      const frac = clamp01(u - idx);
      const pos = o.path.positionAt(idx % 2 === 0 ? frac : 1 - frac);
      this.ball.position.set(pos.x, pos.y);
      if (this.ballSprite && this.skin?.config.sliderBallFlip !== false) this.ballSprite.scale.x = this.ballBaseScaleX * (idx % 2 === 0 ? 1 : -1);
      const followed = this.cursorIsFollowing(t, pos.x, pos.y, this.followRadius);
      // El follow circle da un pequeño rebote al recoger un tick, como en osu! PC.
      // La envolvente usa el reloj del beatmap, así que no depende del FPS de render.
      let tickPulse = 0;
      if (followed) {
        for (const tick of this.tickViews) {
          const elapsed = t - tick.time;
          if (elapsed < 0 || elapsed > 190) continue;
          if (!this.cursorIsFollowing(tick.time, tick.sprite.x, tick.sprite.y, this.followRadius)) continue;
          const phase = elapsed / 190;
          tickPulse = Math.max(tickPulse, Math.sin(Math.PI * phase) * (1 - phase));
        }
      }
      if (this.followSprite) {
        this.followSprite.scale.set(this.followBaseScale * (1 + 0.22 * tickPulse));
        this.followSprite.alpha = 1;
        this.followSprite.visible = followed;
      } else {
        this.followRing.scale.set(1 + 0.22 * tickPulse);
        this.followRing.visible = followed;
      }
    } else {
      if (this.followSprite) this.followSprite.visible = false;
      else this.followRing.visible = false;
    }

    // Only the next repeat endpoint is marked. Future reversals must not
    // show both arrows at once on long sliders.
    const current = sliding ? idx : 0;
    const hasRepeatAhead = t <= o.endTime && current < o.slides - 1;
    if (this.arrowEnd) {
      this.arrowEnd.visible = hasRepeatAhead && current % 2 === 0;
      const untilReverse = o.time + (current + 1) * o.slideDuration - t;
      const pulse = this.arrowEnd.visible && untilReverse >= 0 && untilReverse < 220
        ? Math.sin(Math.PI * (1 - untilReverse / 220)) : 0;
      this.arrowEnd.scale.set(this.arrowEndBaseScale * (1 + 0.12 * pulse));
    }
    if (this.arrowStart) {
      this.arrowStart.visible = hasRepeatAhead && current % 2 === 1;
      const untilReverse = o.time + (current + 1) * o.slideDuration - t;
      const pulse = this.arrowStart.visible && untilReverse >= 0 && untilReverse < 220
        ? Math.sin(Math.PI * (1 - untilReverse / 220)) : 0;
      this.arrowStart.scale.set(this.arrowStartBaseScale * (1 + 0.12 * pulse));
    }
    if (danser) this.animateDanser(t, snakeIn, snakeOut);
    else {
      if (this.ballView) this.ballView.visible = true;
      if (this.ballSprite) this.ballSprite.rotation = 0;
    }
  }

  /** Posición de la bola en `t`, limitada a la duración del slider. */
  private ballAt(t: number): { x: number; y: number; progress: number; reversed: boolean } {
    const o = this.o;
    const u = clamp01((t - o.time) / Math.max(1, o.endTime - o.time)) * o.slides;
    const index = Math.min(o.slides - 1, Math.floor(u));
    const reversed = index % 2 === 1;
    const progress = reversed ? 1 - (u - index) : u - index;
    return { ...o.path.positionAt(progress), progress, reversed };
  }

  /** Cuerpo, extremos, flechas, ticks, bola y follow circle como danser (cada pieza con su propio fundido). */
  private animateDanser(t: number, snakeIn: number, snakeOut: boolean): void {
    const o = this.o;
    const start = o.time - this.preempt;
    const fadeIn = clamp01((t - start) / Math.max(1, this.fadeIn));
    const out = clamp01((t - o.endTime) / HIT_FADE_MS);
    const hit = this.judge?.hit ?? true;
    this.container.alpha = 1;
    if (!this.hidden) this.bodyG.alpha = fadeIn * (snakeOut && t > o.endTime ? 0 : 1 - out);
    this.tickLayer.alpha = 1;

    if (this.endCap) {
      const popping = hit && !this.hidden && t >= o.endTime;
      this.endCap.alpha = this.hidden ? this.bodyG.alpha : fadeIn * (1 - out);
      this.endCap.scale.set(popping ? 1 + 0.4 * (1 - (1 - out) ** 2) : 1);
    }

    for (const [arrow, atEnd, base] of [[this.arrowEnd, true, this.arrowEndBaseScale], [this.arrowStart, false, this.arrowStartBaseScale]] as const) {
      if (!arrow) continue;
      const state = danserReverse(t, { time: o.time, span: o.slideDuration, slides: o.slides, preempt: this.preempt, atEnd, hit });
      arrow.visible = !!state;
      if (!state) continue;
      arrow.alpha = state.alpha * (this.hidden ? this.bodyG.alpha : 1);
      arrow.scale.set(base * state.scale);
    }
    // Durante el snaking la flecha mira según la tangente del extremo visible.
    if (this.arrowEnd) {
      this.arrowEnd.rotation = this.arrowEndRotation;
      if (snakeIn < 1) {
        const tip = o.path.positionAt(snakeIn);
        const back = o.path.positionAt(Math.max(0, snakeIn - 12 / Math.max(1, o.path.length)));
        if (tip.x !== back.x || tip.y !== back.y) this.arrowEnd.rotation = Math.atan2(back.y - tip.y, back.x - tip.x);
      }
    }

    for (const tick of this.tickViews) {
      const state = danserTick(t, { tick: tick.time, time: o.time, span: o.slideDuration, preempt: this.preempt, hidden: this.hidden });
      tick.sprite.alpha = state.alpha;
      tick.sprite.scale.set(tick.scale * state.scale);
    }

    const sliding = t >= o.time && t <= o.endTime;
    const ball = this.ballAt(t);
    const view = this.followSprite ?? this.followRing;
    const follow = danserFollowState(t, o.time, o.endTime, this.tickViews.map((tick) => tick.time), (time) => {
      const p = this.ballAt(time);
      return this.cursorIsFollowing(time, p.x, p.y, this.followRadius);
    });
    view.visible = follow.alpha > 0;
    view.alpha = follow.alpha;
    view.scale.set((this.followSprite ? this.followBaseScale : 1) * follow.scale);
    // El follow circle cuelga de la bola: en la salida, la bola sigue «visible» sin su sprite.
    this.ball.visible = sliding || view.visible;
    this.ball.position.set(ball.x, ball.y);
    if (this.ballView) this.ballView.visible = sliding;
    if (this.ballSprite) {
      const e = 2 / Math.max(1, o.path.length);
      const a = o.path.positionAt(Math.max(0, ball.progress - e)), b = o.path.positionAt(Math.min(1, ball.progress + e));
      const flip = ball.reversed && this.skin?.config.sliderBallFlip !== false;
      this.ballSprite.rotation = Math.atan2(b.y - a.y, b.x - a.x) + (ball.reversed && !flip ? Math.PI : 0);
      this.ballSprite.scale.x = this.ballBaseScaleX * (flip ? -1 : 1);
    }
  }
}

class SpinnerView implements View {
  readonly container = new Container();
  gameplay: GameplayConfig = gameplayConfig();
  hidden = false;
  private turns: number[] | null = null;
  private readonly effectLayer = new Container();
  private readonly rotatingLayers: { sprite: Sprite; speed: readonly [number, number]; role: 'glow' | 'middle' | 'rotating' }[] = [];
  private readonly ring: Graphics | Sprite;
  private readonly approach: Graphics | Sprite;
  private readonly background: Sprite | null;
  private readonly metre: Sprite | null;
  private readonly clear: Sprite | null;
  private readonly spin: Sprite | null;
  private readonly rpmLabel: Sprite | null;
  private readonly rpmValue: Text;
  private readonly approachBaseScale: number;
  private readonly modern: boolean;
  private readonly metreMask = new Graphics();
  private progressSteps: number[] | null = null;
  private core: Graphics | null = null;

  constructor(
    private readonly o: Spinner,
    private readonly preempt: number,
    private readonly skin: DroidSkin | null = null,
    private readonly cursorAngleAt: (t: number) => number | null = () => null,
    private readonly fulfilled = false,
    private readonly od = 5,
    style = -1,
    zoom = 1,
    private readonly fadeInTime = 400,
  ) {
    this.container.position.set(256, 192);
    this.container.addChild(this.effectLayer);
    const bgTexture = skin?.texture('spinnerbackground');
    this.background = bgTexture ? new Sprite(bgTexture) : null;
    if (this.background && bgTexture) {
      this.background.anchor.set(0.5);
      // spinner-background is screen artwork (often 16:9), not a 512x384
      // playfield sprite. Scale in field coordinates so it covers the full stage.
      const fit = Math.max(VIEW_W / Math.max(1, bgTexture.width), VIEW_H / Math.max(1, bgTexture.height)) / (FIELD_SCALE * zoom);
      this.background.scale.set(fit);
      if (skin?.config.spinnerBackgroundColor !== null && skin?.config.spinnerBackgroundColor !== undefined) this.background.tint = skin.config.spinnerBackgroundColor;
    }
    const metreTexture = skin?.texture('spinnermetre');
    this.metre = metreTexture ? new Sprite(metreTexture) : null;
    if (this.metre) {
      this.metre.anchor.set(0.5);
      // spinner-metre shares the full-screen coordinate space of the legacy
      // background artwork and must stay aligned with it.
      const fit = Math.max(VIEW_W / Math.max(1, metreTexture!.width), VIEW_H / Math.max(1, metreTexture!.height)) / (FIELD_SCALE * zoom);
      this.metre.scale.set(fit);
    }

    const ringTexture = skin?.texture('spinnercircle');
    this.ring = ringTexture ? new Sprite(ringTexture) : new Graphics();
    if (this.ring instanceof Graphics) {
      this.ring.circle(0, 0, 166.5).stroke({ width: 6, color: 0xffffff, alpha: 0.5 });
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        this.ring.moveTo(Math.cos(a) * 110, Math.sin(a) * 110).lineTo(Math.cos(a) * 158, Math.sin(a) * 158);
      }
      this.ring.stroke({ width: 10, color: 0xffffff, alpha: 0.8, cap: 'round' });
    }
    else { this.ring.anchor.set(0.5); this.ring.scale.set(1); }

    const approachTexture = skin?.texture('spinnerapproachcircle');
    this.approach = approachTexture ? new Sprite(approachTexture) : new Graphics();
    if (this.approach instanceof Graphics) this.approach.circle(0, 0, 192).stroke({ width: 4, color: skin?.config.spinnerApproachCircleColor ?? 0xffffff, alpha: 0.9 });
    else { this.approach.anchor.set(0.5); this.approach.scale.set(1); this.approach.tint = skin?.config.spinnerApproachCircleColor ?? 0xffffff; }
    this.approachBaseScale = this.approach instanceof Sprite ? this.approach.scale.x : 1;
    this.ring.position.set(0, 6.5);
    this.approach.position.set(0, 6.5);

    const dot = new Graphics();
    dot.circle(0, 0, 5).fill({ color: 0xffffff, alpha: 0.8 });
    const clearTexture = skin?.texture('spinnerclear') ?? (skin?.config.version === '1.0' ? skin?.texture('spinnerosu') : undefined);
    const spinTexture = skin?.texture('spinnerspin');
    this.spin = spinTexture ? new Sprite(spinTexture) : null;
    if (this.spin) { this.spin.anchor.set(0.5); this.spin.scale.set(1); this.spin.position.set(0, 92.5); this.spin.visible = false; }
    this.clear = clearTexture ? new Sprite(clearTexture) : null;
    if (this.clear) { this.clear.anchor.set(0.5); this.clear.scale.set(1); this.clear.position.set(0, -83.5); this.clear.visible = false; }
    const rpmTexture = skin?.texture('spinnerrpm');
    this.rpmLabel = rpmTexture ? new Sprite(rpmTexture) : null;
    if (this.rpmLabel) { this.rpmLabel.anchor.set(0.5); this.rpmLabel.position.set(0, -176); }
    this.rpmValue = new Text({ text: '0', style: { fill: 0xffffff, fontSize: 20, fontWeight: '700', fontFamily: 'sans-serif' } });
    this.rpmValue.anchor.set(0.5);
    this.rpmValue.position.set(0, -148);

    // A skin with spinner-background uses the legacy spinner. Otherwise use
    // the modern layers in the same back-to-front order as osu!'s skin system.
    const hasOldAssets = !!this.background || !!skin?.texture('spinnercircle') || !!this.metre;
    const hasModernAssets = ['spinnerglow', 'spinnerbottom', 'spinnertop', 'spinnermiddle2', 'spinnermiddle']
      .some((name) => !!skin?.texture(name));
    // Con un estilo elegido se respeta, salvo que la skin no tenga sus texturas.
    this.modern = hasModernAssets && (style === 1 || !hasOldAssets);
    // El fondo pertenece al spinner clásico.
    if (this.background && !this.modern) this.effectLayer.addChild(this.background);
    if (this.modern) {
      const layers: { name: string; speed: readonly [number, number]; role: 'glow' | 'middle' | 'rotating' }[] = [
        { name: 'spinnerglow', speed: [0, 0], role: 'glow' },
        { name: 'spinnerbottom', speed: [1 / 3, 0.5], role: 'rotating' },
        { name: 'spinnertop', speed: [0.5, 1], role: 'rotating' },
        { name: 'spinnermiddle', speed: [0, 0], role: 'middle' },
        { name: 'spinnermiddle2', speed: [1, 0], role: 'rotating' },
      ];
      for (const layer of layers) {
        const texture = skin?.texture(layer.name);
        if (!texture) continue;
        const sprite = new Sprite(texture);
        sprite.anchor.set(0.5);
        sprite.scale.set(0.5);
        sprite.position.set(0, 6.5);
        this.rotatingLayers.push({ sprite, speed: layer.speed, role: layer.role });
        this.effectLayer.addChild(sprite);
      }
    } else {
      if (this.metre) {
        this.metre.mask = this.metreMask;
        this.effectLayer.addChild(this.metre, this.metreMask);
      }
      if (this.ring instanceof Graphics) {
        this.core = new Graphics().circle(0, 0, 100).fill({ color: 0x66ccff, alpha: 0.35 });
        this.core.position.set(0, 6.5);
        this.effectLayer.addChild(this.core);
      }
      this.effectLayer.addChild(this.ring);
    }
    this.effectLayer.addChild(this.approach);
    if (this.spin) this.container.addChild(this.spin);
    if (this.clear) this.container.addChild(this.clear);
    if (this.rpmLabel) this.container.addChild(this.rpmLabel);
    this.container.addChild(this.rpmValue);
    this.effectLayer.addChild(dot);
  }

  update(t: number): void {
    const o = this.o;
    const danser = this.gameplay.animationStyle === 'danser';
    if (this.ring instanceof Sprite) this.ring.texture = this.skin?.textureAt('spinnercircle', t - o.time) ?? this.ring.texture;
    if (this.approach instanceof Sprite) this.approach.texture = this.skin?.textureAt('spinnerapproachcircle', t - (o.time - this.preempt)) ?? this.approach.texture;

    this.progressSteps ??= spinnerProgress(o.time, o.endTime, neededRotations(this.od, o.endTime - o.time), this.cursorAngleAt);
    this.turns ??= spinnerTurns(o.time, o.endTime, this.cursorAngleAt);
    const completion = sampleSteps(this.progressSteps, t - o.time);
    const filled = Math.min(1, completion);
    const spun = sampleSteps(this.turns, t - o.time);

    // Entrada y salida de cada cliente: danser usa TimeFadeIn y HitFadeOut; osu!droid, 0,25·preempt (moderno: preempt).
    const fadeLength = Math.max(1, danser ? this.fadeInTime : this.modern ? this.preempt : this.preempt * 0.25);
    this.container.alpha = clamp01((t - (o.time - fadeLength)) / fadeLength);
    this.container.alpha *= 1 - clamp01((t - o.endTime) / (danser ? HIT_FADE_MS : 200));

    if (this.spin) {
      const quarter = this.preempt * 0.25;
      this.spin.alpha = danser
        ? 1 - clamp01((t - o.time) / 300)
        : clamp01((t - (o.time - quarter)) / quarter) * (1 - clamp01((t - (o.time + this.preempt / 2)) / quarter));
      this.spin.visible = this.spin.alpha > 0;
    }

    // Aro de aproximación: danser 1,9 → 0,1; osu!droid 2 → 0 con alfa 0,75 → 1. No existe con HD.
    const progress = clamp01((t - o.time) / Math.max(1, o.endTime - o.time));
    this.approach.visible = !this.hidden;
    this.approach.alpha = danser ? 1 : 0.75 + 0.25 * progress;
    this.approach.scale.set(this.approachBaseScale * (danser ? 1.9 - 1.8 * progress : 2 * (1 - progress)) * (this.approach instanceof Sprite ? 0.5 : 0.52));

    // danser gira lo acumulado (no salta al levantar el dedo); osu!droid apunta al dedo y conserva el último ángulo.
    let angle = spun;
    if (!danser) {
      let at = Math.min(t, o.endTime);
      let cursor = this.cursorAngleAt(at);
      while (cursor === null && at > o.time) cursor = this.cursorAngleAt((at = Math.max(o.time, at - 50)));
      angle = t < o.time ? 0 : cursor ?? 0;
    }
    if (this.ring instanceof Sprite || this.ring instanceof Graphics) this.ring.rotation = angle;

    const scale = danser ? 0.8 + 0.2 * filled : 0.9 + 0.1 * filled;
    for (const layer of this.rotatingLayers) {
      layer.sprite.scale.set(0.5 * scale);
      layer.sprite.rotation = angle * (layer.speed[danser ? 0 : 1]);
      if (layer.role === 'middle') {
        // danser enrojece con el tiempo; osu!droid, con el progreso.
        const channel = Math.round(255 * (1 - (danser ? progress : filled)));
        layer.sprite.tint = (255 << 16) | (channel << 8) | channel;
      } else if (layer.role === 'glow') {
        layer.sprite.blendMode = 'add';
        layer.sprite.tint = danser ? 0x0297eb : 0x00ccff;
        layer.sprite.alpha = (danser ? 1 : 0.8) * filled;
      }
    }
    if (this.core) this.core.scale.set(0.2 + 0.8 * filled);
    if (this.ring instanceof Graphics) this.ring.tint = filled >= 1 ? 0x8fe3ff : 0xffffff;

    if (this.metre && !this.modern) {
      // danser: diez barras con parpadeo en la siguiente; osu!droid: relleno continuo.
      let level = filled;
      if (danser) {
        const tenths = Math.min(0.99, completion) * 10;
        const noise = (Math.floor(t / SPINNER_STEP_MS) * 0.618034) % 1;
        level = completion <= 0 ? 0 : (Math.floor(tenths) + (((noise + 1) % 1) < tenths % 1 ? 1 : 0)) / 10;
      }
      const w = this.metre.width, h = this.metre.height;
      this.metreMask.clear();
      if (level > 0) this.metreMask.rect(-w / 2, h / 2 - h * level, w, h * level).fill(0xffffff);
      this.metre.visible = level > 0;
    }

    // RPM sobre una ventana de 250 ms, para que la cifra no tiemble.
    const window = 250;
    const rpm = Math.abs(spun - sampleSteps(this.turns, t - o.time - window)) * 60000 / (window * Math.PI * 2);
    this.rpmValue.text = `${Math.round(t <= o.endTime ? rpm : 0)}`;
    this.rpmValue.visible = t >= o.time;
    if (this.rpmLabel) this.rpmLabel.visible = this.rpmValue.visible;

    if (this.clear) {
      const done = this.progressSteps.findIndex((p) => p >= 1);
      const clearAt = done >= 0 ? o.time + done * SPINNER_STEP_MS : o.endTime;
      const showClear = this.fulfilled && t >= clearAt;
      const k = clamp01((t - clearAt) / (danser ? Math.max(1, this.fadeInTime) : SPINNER_CLEAR_MS));
      this.clear.visible = showClear;
      this.clear.alpha = showClear ? (danser ? 1 - (1 - k) ** 2 : k) : 0;
      // danser: 2 → 1 con OutBack; osu!droid: 1,5 → 1 lineal.
      this.clear.scale.set(danser ? 2 - (1 + 2.70158 * (k - 1) ** 3 + 1.70158 * (k - 1) ** 2) : 1.5 - 0.5 * k);
    }
  }
}

export class PlayfieldRenderer {
  private readonly field = new Container();
  private timeline: Timeline | null = null;
  private results: ResultsData | null = null;
  private readonly resultsScreen = new ResultsScreen();
  private readonly extraHud = new ExtraHud();
  private readonly border = new Graphics();
  private readonly sectionSprite = new Sprite();
  private readonly sectionMark = new Graphics();
  private sections: SectionResult[] = [];
  /** HUD en coordenadas de pantalla (1280×720): las anclas de skin.json se refieren a la pantalla, no al campo de juego. */
  private readonly hud = new Container();
  private readonly extras = new Extras();
  private readonly videoHud = new VideoHud();
  private readonly danserBoard = new DanserBoard();
  private readonly warningArrows = new WarningArrows();
  private maxPpSeries: RollingSeries | null = null;
  private online: OnlineBoard | null = null;
  private readonly merged = new Container({ filters: [new AlphaFilter()] });
  private readonly scoreDigits = new Container();
  private readonly scoreText = new Text({ text: '', style: { fill: 0xffffff, fontSize: 36, fontWeight: '700', fontFamily: 'sans-serif' } });
  private readonly objects = new Container();
  private readonly approaches = new Container({ sortableChildren: true });
  private readonly bg = new Sprite();
  /** Ajustes de gameplay: por defecto los del cliente oficial (sengo_bot no define ninguno). */
  gameplay: GameplayConfig = gameplayConfig();
  private views = new Map<number, View>();
  private map: Beatmap | null = null;
  private track: CursorTrack | null = null;
  private fingers: FingerTrack | null = null;
  private preempt = 600;
  private fadeIn = 400;
  private approachScaleRatio = 1;
  private radius = 36;
  private fx: ModEffects | null = null;
  private skin: DroidSkin | null = null;
  private readonly dark = new Container();
  private readonly lightAround = new Graphics();
  private readonly lightDim = new Graphics();
  private lightHole: Sprite | null = null;
  private lightPath: ((t: number) => { x: number; y: number }) | null = null;
  private judgments: JudgmentEvent[] | null = null;
  private readonly popups = new Container();
  private timing: { time: number; error: number }[] = [];
  private timingFor: JudgmentEvent[] | null = null;
  private readonly bursts = new Container();
  private readonly followPoints = new Container();
  private readonly danserCursor = new DanserCursor();
  /** Como danser, el cursor se dibuja por encima del HUD, con la misma transformación que el campo. */
  private readonly cursorLayer = new Container();
  private readonly popupViews = new Map<number, Text>();
  private readonly popupSpriteViews = new Map<number, Sprite>();
  private readonly comboDigits = new Container();
  private readonly hitErrorMeter = new HitErrorMeter();
  /** Un contenedor por elemento del HUD, para moverlo sin tocar cómo se coloca. */
  private readonly hudGroups = new Map<HudElement, Container>();
  private hudMoves: HudMoves = {};
  private hudEditing = false;
  private hudSelected: HudElement | null = null;
  private readonly hudOutline = new Graphics();
  private readonly overlay = new VideoOverlay();
  private starSeries: RollingSeries | null = null;
  private finalStars: number | null = null;
  private sliderBreaks: number[] = [];
  private strainGraph: StrainGraph | null = null;
  private readonly progressMeter = new Graphics();
  private readonly pie = new Graphics();
  private readonly npsCounter = new StatCounter('Notes/sec');
  private readonly bpmCounter = new StatCounter('BPM');
  private readonly tpsCounter = new StatCounter('Taps/sec');
  private readonly colorMeter = new Graphics();
  private readonly avgOffsetText = new Text({ text: '', style: { fill: 0xffffff, fontSize: 16, fontWeight: '700', fontFamily: 'sans-serif' } });
  private readonly urText = new Text({ text: '', style: { fill: 0xffffff, fontSize: 16, fontWeight: '700', fontFamily: 'sans-serif' } });
  private readonly skinOverlay = new Container();
  /** `HUDHealthBar`: fondo, relleno recortado por máscara, marcador y destello (coordenadas lógicas de la skin). */
  private readonly healthBar = new Container();
  private readonly hbBg = new Sprite();
  private readonly hbBgFallback = new Graphics();
  private readonly hbFill = new Sprite();
  private readonly hbFillFallback = new Graphics();
  private readonly hbMask = new Graphics();
  private readonly hbMarker = new Sprite();
  private readonly hbMarkerFallback = new Graphics();
  private readonly hbExplode = new Sprite();
  private readonly hbMinimal = new Graphics();
  private stats: StatTimeline | null = null;
  private scoreSeries: RollingSeries | null = null;
  private accSeries: RollingSeries | null = null;
  private readonly comboFont = new HudFont();
  private readonly comboPopFont = new HudFont();
  private readonly scoreFont = new HudFont();
  private readonly accFont = new HudFont();
  /** `HUDPPCounter`: «NNNdpp» con los glifos de la skin (solo si `skin.json` lista `pp_counter`). */
  private readonly ppFont = new HudFont();
  private readonly ppText = new Text({ text: '', style: { fill: 0xffffff, fontSize: 28, fontWeight: '700', fontFamily: 'sans-serif' } });
  private ppSeries: RollingSeries | null = null;
  private readonly comboText = new Text({ text: '', style: { fill: 0xffffff, fontSize: 44, fontWeight: '700', fontFamily: 'sans-serif' } });
  private readonly accText = new Text({ text: '', style: { fill: 0xffffff, fontSize: 28, fontWeight: '700', fontFamily: 'sans-serif' } });

  private constructor(readonly app: Application) {
    this.bg.alpha = 1; // el brillo (25 %) se aplica como tint en `render()`, como el rectángulo de dim del cliente
    this.bg.visible = false;
    this.applyFieldZoom();
    this.objects.sortableChildren = true;
    this.border.rect(0, 0, 512, 384).stroke({ width: 2, color: 0xffffff, alpha: 0.5 });
    this.field.addChild(this.border, this.followPoints, this.merged, this.objects, this.approaches, this.bursts, this.popups);
    this.cursorLayer.addChild(this.danserCursor.view);
    this.hbMarker.anchor.set(0.5);
    this.hbExplode.anchor.set(0.5);
    this.hbFill.mask = this.hbMask;
    this.hbFillFallback.mask = this.hbMask;
    this.healthBar.addChild(this.hbBg, this.hbBgFallback, this.hbFill, this.hbFillFallback, this.hbMask, this.hbMarkerFallback, this.hbMarker, this.hbExplode, this.hbMinimal);
    this.healthBar.visible = false;
    const groups: Record<HudElement, Container[]> = {
      health: [this.healthBar],
      combo: [this.comboFont.container, this.comboPopFont.container, this.comboDigits, this.comboText],
      score: [this.scoreFont.container, this.scoreDigits, this.scoreText],
      accuracy: [this.accFont.container, this.accText],
      pp: [this.ppFont.container, this.ppText],
      errorMeter: [this.hitErrorMeter.view],
      progress: [this.progressMeter, this.pie],
      nps: [this.npsCounter.view], bpm: [this.bpmCounter.view], tps: [this.tpsCounter.view],
      colorMeter: [this.colorMeter], ur: [this.urText], offset: [this.avgOffsetText],
      hitCounter: [this.extraHud.counterView], keys: [this.extraHud.keysView], mods: [this.extraHud.modsView],
      aim: [this.extras.aimView], strain: [this.extras.strainView],
      board: [this.videoHud.boardView, this.danserBoard.view], dpp: [this.videoHud.dppView],
      ovHp: [this.overlay.parts.ovHp], ovPlayer: [this.overlay.parts.ovPlayer], ovStars: [this.overlay.parts.ovStars], ovBpm: [this.overlay.parts.ovBpm],
      ovScore: [this.overlay.parts.ovScore], ovAcc: [this.overlay.parts.ovAcc], ovCombo: [this.overlay.parts.ovCombo], ovPp: [this.overlay.parts.ovPp],
      ovCounts: [this.overlay.parts.ovCounts], graph: [this.overlay.parts.graph], presses: [this.overlay.parts.presses],
    };
    this.hud.addChild(this.extras.view);
    for (const [id, children] of Object.entries(groups) as [HudElement, Container[]][]) {
      const group = new Container();
      group.addChild(...children);
      this.hudGroups.set(id, group);
      this.hud.addChild(group);
    }
    this.hud.addChild(this.sectionSprite, this.sectionMark, this.warningArrows.view, this.hudOutline);
    this.sectionSprite.anchor.set(0.5);
    this.sectionSprite.position.set(VIEW_W / 2, VIEW_H / 2);
    this.sectionMark.position.set(VIEW_W / 2, VIEW_H / 2);
    this.scoreText.visible = false;
    this.scoreDigits.visible = false;
    this.comboText.visible = false;
    this.accText.visible = false;
    this.hitErrorMeter.view.visible = false;
    this.progressMeter.visible = false;
    this.urText.visible = false;
    this.avgOffsetText.visible = false;
    this.dark.visible = false;
    this.buildFlashlight();
    app.stage.addChild(this.bg, this.field, this.dark, this.skinOverlay, this.hud, this.cursorLayer, this.resultsScreen.view, this.overlay.screen);
  }

  /**
   * `resolution` escala los píxeles del canvas sin cambiar la composición lógica de 1280×720
   * (1,5 = 1920×1080). `preserveDrawingBuffer` permite leer el canvas tras dibujar (render offline).
   */
  static async create(host: HTMLElement, opts: { resolution?: number; preserveDrawingBuffer?: boolean; autoStart?: boolean } = {}): Promise<PlayfieldRenderer> {
    const app = new Application();
    await app.init({
      width: VIEW_W,
      height: VIEW_H,
      background: 0x0b0b12,
      antialias: true,
      resolution: opts.resolution ?? 1,
      preference: 'webgl',
      preserveDrawingBuffer: opts.preserveDrawingBuffer ?? false,
      autoStart: opts.autoStart ?? true,
    });
    host.appendChild(app.canvas);
    const renderer = new PlayfieldRenderer(app);
    await Promise.all([renderer.loadIntro(), loadModIcons()]);
    return renderer;
  }

  private intro: Intro | null = null;

  private async loadIntro(): Promise<void> {
    try {
      this.intro = await Intro.load(VIEW_W, VIEW_H);
    } catch (e) {
      console.warn('No se pudo cargar la intro', e);
      return;
    }
    const stage = this.app.stage;
    stage.addChildAt(this.intro.logo, stage.getChildIndex(this.field));
    stage.addChild(this.intro.warning);
  }

  /** Logo y aviso de epilepsia. Van fuera del HUD: este es invisible hasta que acaba la intro. */
  private drawIntro(t: number, map: Beatmap): void {
    const timeline = this.gameplay.sceneStyle === 'danser' ? this.timeline : null;
    // En la escena de osu!droid el aviso va antes de su arranque (2 s antes del primer objeto).
    const rate = this.fx?.rate ?? 1;
    const window = !this.gameplay.epilepsyWarning ? null
      : timeline ? timeline.warning : warningWindow((map.hitObjects[0]?.time ?? 0) - 2000, rate);
    // La linterna no tapa la intro: aparece cuando empieza el juego.
    this.dark.alpha = timeline ? Math.min(1, Math.max(0, (t - timeline.beatmapStart) / 1000)) : 1;
    this.intro?.update(
      timeline && this.gameplay.logo ? logoAlpha(timeline, t) : 0,
      beatAt(map.timingPoints, t, rate),
      window ? warningAlpha(window, t, rate) : 0,
    );
  }

  /** Aplica las opciones del panel; las vistas se reconstruyen en el siguiente fotograma. */
  private video: BackgroundVideo | null = null;

  async loadVideo(bytes: Uint8Array | null | undefined, offset = 0): Promise<boolean> {
    this.video = bytes && this.gameplay.backgroundVideo ? await BackgroundVideo.load(bytes, offset) : null;
    if (this.video) this.setBackground(this.video.texture);
    return this.video !== null;
  }

  private board: Storyboard | null = null;
  private boardPassing: (t: number) => boolean = () => true;

  async loadStoryboard(events: string, files: ReadonlyMap<string, Uint8Array> | null, setup?: ReturnType<typeof storyboardSetup>): Promise<void> {
    this.boardPassing = setup?.passing ?? (() => true);
    this.board?.view.destroy({ children: true });
    this.board = null;
    if (!files || !this.gameplay.storyboard) return;
    const byName = new Map([...files].map(([name, data]) => [name.toLowerCase(), data]));
    const osb = [...byName].find(([name]) => name.endsWith('.osb'))?.[1];
    const objects = parseStoryboard(osb ? new TextDecoder().decode(osb) : '', events);
    if (!objects.length) return;
    this.board = await Storyboard.load(objects, (name) => byName.get(name.toLowerCase()), setup?.activations);
    const parent = this.bg.parent!;
    parent.addChildAt(this.board.view, parent.getChildIndex(this.bg) + 1);
  }

  async seekVideo(t: number): Promise<void> { await this.video?.seek(t); }

  setOptions(options: Partial<GameplayConfig>): void {
    this.gameplay = gameplayConfig(options);
    this.hudMoves = parseMoves(this.gameplay.hudPositions);
    this.applyFieldZoom();
    this.clearViews();
  }

  /** Escala del campo en pantalla: `FIELD_SCALE`, reducida si hay toques que no cabrían. */
  private fieldScale = FIELD_SCALE;
  private zoom = 1;

  private applyFieldZoom(): void {
    this.zoom = this.fingers && this.gameplay.fitFingers ? fieldZoom(this.fingers.reach(), FIELD_SCALE, VIEW_W, VIEW_H) : 1;
    this.fieldScale = FIELD_SCALE * this.zoom;
    this.field.scale.set(this.fieldScale);
    this.field.position.set((VIEW_W - 512 * this.fieldScale) / 2, (VIEW_H - 384 * this.fieldScale) / 2);
    this.cursorLayer.scale.set(this.fieldScale);
    this.cursorLayer.position.copyFrom(this.field.position);
  }

  setSkin(skin: DroidSkin | null): void {
    this.skin = skin;
    this.resultsScreen.set(this.results, skin);
    this.skinOverlay.removeChildren().forEach((child) => child.destroy());
    for (const popup of this.popupViews.values()) popup.destroy();
    this.popupViews.clear();
    for (const popup of this.popupSpriteViews.values()) popup.destroy();
    this.popupSpriteViews.clear();
    this.comboDigits.removeChildren().forEach((child) => child.destroy());
    this.comboDigits.visible = false;
    if (this.map && this.track) this.setScene(this.map, this.track, this.fingers, this.fx);
  }

  /** Línea de tiempo de danser; null deja la escena de osu!droid. */
  setTimeline(timeline: Timeline | null): void {
    this.timeline = timeline;
  }

  /** Datos del panel de resultados; solo se muestra si la línea de tiempo lo incluye. */
  /** Resumen de las fotos cargadas, para la línea de estado. */
  photoNote(board: OnlineBoard | null): string {
    if (!board?.rivals.length) return '';
    const loaded = board.rivals.filter((r) => this.videoHud.avatar(r.avatar)).length;
    const ids = board.rivals.filter((r) => r.uid).length;
    return `fotos del marcador: ${loaded}/${board.rivals.length} (con id: ${ids})`;
  }

  setOnlineBoard(board: OnlineBoard | null): Promise<void> {
    this.online = board;
    return this.videoHud.loadAvatars(board);
  }

  /** Color elegido para el overlay cpol; null = el original. */
  private overlayAccent(): number | null {
    const color = this.gameplay.cpolColor;
    return color === 'auto' ? this.bgAccent : /^#[0-9a-f]{6}$/i.test(color) ? parseInt(color.slice(1), 16) : null;
  }

  private drawVideoHud(t: number): void {
    const g = this.gameplay;
    const stats = this.stats;
    const mods = this.results?.mods ?? [];
    const live: Live | null = this.judgments && stats ? {
      score: (time) => this.scoreSeries?.at(time) ?? 0,
      pp: this.ppSeries ? (time) => this.ppSeries!.at(time) : null,
      maxPp: this.maxPpSeries ? (time) => this.maxPpSeries!.at(time) : null,
      combo: (time) => statsAt(stats, time).combo,
      accuracy: (time) => statsAt(stats, time).accuracy,
      grade: (time) => liveGrade(statsAt(stats, time), mods.some((m) => m === 'HD' || m === 'FL')),
      mods,
    } : null;
    const fromMap = g.leaderboardMetric === 'score' && this.online?.scoreRivals?.length ? this.online.scoreRivals : this.online?.rivals;
    const rivals = g.leaderboard || fromMap?.length ? (fromMap?.length ? fromMap : parseRivals(g.rivals)) : null;
    const me = { name: this.online?.playerName ?? this.results?.player ?? tr('Tú'), avatar: this.online?.playerAvatar };
    // En automático cada estilo va a su lado habitual, y las tarjetas se apartan de los dedos.
    const side = g.leaderboardSide !== 'auto' ? g.leaderboardSide
      : g.leaderboardStyle === 'danser' || this.fingers ? 'left' : 'right';
    this.videoHud.left = side === 'left';
    this.videoHud.boardView.x = side === 'left' ? LEFT_SHIFT : 0;
    this.videoHud.enterAt = this.map?.hitObjects[0] ? this.map.hitObjects[0].time - this.preempt : -Infinity;
    // Con el overlay, la tabla baja para dejar sitio a la gráfica.
    this.videoHud.boardView.y = g.videoOverlay ? 200 : 0;
    this.videoHud.cpol = g.videoOverlay;
    const danser = g.leaderboardStyle === 'danser';
    this.videoHud.panels = g.leaderboardStyle === 'panels';
    this.videoHud.accent = this.overlayAccent();
    this.videoHud.update(t, live, danser ? null : rivals, me, g.showDpp && !g.videoOverlay, g.leaderboardMetric);
    this.danserBoard.setSkin(this.skin);
    this.danserBoard.update(t, live, danser ? rivals : null, me, g.leaderboardMetric,
      (row) => this.videoHud.avatar(row ? row.avatar : me.avatar), side === 'right');
  }

  setResults(results: ResultsData | null): void {
    this.results = results;
    this.resultsScreen.set(results, this.skin);
  }

  private drawScene(t: number, map: Beatmap): void {
    const timeline = this.gameplay.sceneStyle === 'danser' ? this.timeline : null;
    const game = timeline && this.gameplay.logo ? gameAlpha(timeline, t) : 1;
    const hud = timeline ? hudAlpha(timeline, t, this.gameplay.fadeOutAtEnd) * game : 1;
    this.followPoints.alpha = game;
    this.hud.alpha = hud;
    this.skinOverlay.alpha = hud;
    const cursor = timeline ? cursorAlpha(timeline, t, this.gameplay.fadeOutAtEnd) * game : 1;
    this.cursorLayer.alpha = cursor;
    if (!this.bg.visible) return;
    const { width, height } = this.bg.texture;
    if (!timeline) {
      const layout = backgroundLayout(width, height, VIEW_W, VIEW_H, this.gameplay);
      this.bg.scale.set(layout.scale);
      this.bg.position.set(layout.x, layout.y);
      this.bg.tint = grayTint(backgroundBrightnessAt(t, map.breaks, this.gameplay));
      return;
    }
    // danser: la imagen cubre la pantalla, ampliada un 10 %, y sigue al cursor.
    const parallax = this.gameplay.bgParallax;
    const scale = Math.max(VIEW_W / width, VIEW_H / height) * (1 + (parallax ? PARALLAX_AMOUNT : 0));
    const offset = parallax ? parallaxOffset(t, (time) => this.screenCursor(time, cursorAlpha(timeline, time, this.gameplay.fadeOutAtEnd))) : { x: 0, y: 0 };
    this.bg.scale.set(scale);
    this.bg.position.set((VIEW_W - width * scale) / 2 + offset.x * (VIEW_W / 2), (VIEW_H - height * scale) / 2 + offset.y * (VIEW_H / 2));
    this.bg.tint = grayTint(backgroundAlpha(timeline, t, this.gameplay.danserDim, this.gameplay.introDim, this.gameplay.breakDim, this.gameplay.fadeOutAtEnd));
  }

  /** Posición media de los dedos en pantalla, de -1 a 1 desde el centro. */
  private screenCursor(t: number, weight: number): { x: number; y: number } {
    const active = this.fingers?.activeAt(t) ?? [];
    const points: { x: number; y: number }[] = active.length ? active : this.track ? [this.track.cursorAt(t)] : [];
    if (!points.length) return { x: 0, y: 0 };
    const x = points.reduce((sum, p) => sum + p.x, 0) / points.length;
    const y = points.reduce((sum, p) => sum + p.y, 0) / points.length;
    return {
      x: (weight * (this.field.x + x * this.fieldScale - VIEW_W / 2)) / (VIEW_W / 2),
      y: (weight * (this.field.y + y * this.fieldScale - VIEW_H / 2)) / (VIEW_H / 2),
    };
  }

  setBackground(texture: Texture | null): void {
    this.bgAccent = texture ? accentFrom(texture.source.resource) : null;
    this.resultsScreen.setBackground(texture);
    if (!texture) {
      this.bg.visible = false;
      return;
    }
    this.bg.texture = texture;
    // GameScene.applyBackground: escala por el ancho de pantalla (por el alto con keepBackgroundAspectRatio), centrado.
    const layout = backgroundLayout(texture.width, texture.height, VIEW_W, VIEW_H, this.gameplay);
    this.bg.scale.set(layout.scale);
    this.bg.position.set(layout.x, layout.y);
    this.bg.visible = true;
  }

  /** `fingers` != null: cursores tipo táctil (solo visibles mientras el dedo toca); si no, cursor continuo. */
  setScene(map: Beatmap, track: CursorTrack, fingers: FingerTrack | null = null, fx: ModEffects | null = null): void {
    this.clearViews();
    this.map = map;
    this.track = track;
    this.fingers = fingers;
    this.applyFieldZoom();
    const eff = fx ?? computeModEffects(map.difficulty, []);
    this.fx = eff;
    this.preempt = eff.preempt;
    this.fadeIn = eff.fadeIn;
    this.approachScaleRatio = eff.approachScaleRatio;
    this.radius = eff.radius * this.gameplay.hitCircleScale;
    this.dark.visible = eff.flashlight;
    this.lightPath = null;
  }

  /** Activa (o desactiva con null) el HUD y los juicios calculados desde un replay. */
  setJudgments(events: JudgmentEvent[] | null): void {
    this.judgments = events;
    this.lightPath = null;
    this.clearViews();
    this.comboText.visible = events !== null;
    this.comboDigits.visible = false;
    this.comboDigits.removeChildren().forEach((c) => c.destroy());
    this.accText.visible = events !== null;
    this.scoreText.visible = events !== null;
    this.scoreDigits.removeChildren().forEach((c) => c.destroy());
    this.scoreDigits.visible = false;
    for (const t of this.popupViews.values()) t.destroy();
    this.popupViews.clear();
    for (const sprite of this.popupSpriteViews.values()) sprite.destroy();
    this.popupSpriteViews.clear();
  }

  /** Estadísticas nativas (StatisticV2): combo, puntuación y precisión del HUD salen de aquí. */
  setPp(pp: PpTimeline | null): void {
    this.ppSeries = pp ? new RollingSeries(pp.samples.map((x) => ({ time: x.time, value: x.value })), 0) : null;
    const max = pp?.samples.filter((x) => x.max !== undefined) ?? [];
    const stars = pp?.samples.filter((x) => x.stars !== undefined) ?? [];
    this.starSeries = stars.length ? new RollingSeries(stars.map((x) => ({ time: x.time, value: x.stars! })), 0) : null;
    this.finalStars = stars.length ? stars[stars.length - 1]!.stars! : null;
    this.maxPpSeries = max.length ? new RollingSeries(max.map((x) => ({ time: x.time, value: x.max! })), max[0]!.max!) : null;
  }

  setStrainGraph(graph: StrainGraph | null): void { this.strainGraph = graph; }

  setStats(tl: StatTimeline | null): void {
    // Slider break: el combo vuelve a 0 sin sumar un miss.
    this.sliderBreaks = tl ? tl.times.filter((_, i) => i > 0 && tl.snaps[i]!.combo === 0 && tl.snaps[i - 1]!.combo > 0 && tl.snaps[i]!.misses === tl.snaps[i - 1]!.misses) : [];
    this.stats = tl;
    this.scoreSeries = tl ? new RollingSeries(tl.times.map((time, i) => ({ time, value: tl.snaps[i]!.score })), 0) : null;
    this.accSeries = tl ? new RollingSeries(tl.times.map((time, i) => ({ time, value: tl.snaps[i]!.accuracy })), 1) : null;
  }

  private drawHud(t: number): void {
    this.drawHudElements(t);
    this.applyHudOptions(t);
    this.drawSection(t);
    this.arrangeHud();
  }

  /** El overlay del video sustituye a los contadores de la skin. */
  private bgAccent: number | null = null;

  private drawOverlay(t: number): void {
    const g = this.gameplay;
    const map = this.map;
    if (!g.videoOverlay || !map?.hitObjects.length) { this.overlay.hide(); return; }
    for (const view of [this.healthBar, this.comboFont.container, this.comboPopFont.container, this.comboText, this.comboDigits,
      this.scoreFont.container, this.scoreText, this.accFont.container, this.accText, this.ppFont.container, this.ppText,
      this.urText, this.avgOffsetText, this.progressMeter, this.pie]) view.visible = false;
    // La barra de error sube para quedar entre las dos placas; el UR ya lo pone el panel.
    this.hitErrorMeter.view.y -= 16;
    const meter = this.hitErrorMeter.view;
    meter.scale.set(Math.min(meter.scale.x, 234 / meterWidth(this.fx?.windows ?? { h300: 50, h100: 100, h50: 150 })));
    const first = map.hitObjects[0]!.time;
    const last = map.hitObjects[map.hitObjects.length - 1]!.endTime;
    const rate = this.fx?.rate ?? 1;
    const stats = this.stats;
    const snap = stats ? statsAt(stats, t) : null;
    const mods = this.results?.mods ?? [];
    const silver = mods.some((m) => m === 'HD' || m === 'FL');
    const board = this.online;
    const profile = board?.profile;
    const score = (time: number): number => this.scoreSeries?.at(time) ?? 0;
    this.overlay.update(t, {
      rate, first, last, skills: this.skillsFor(map), marks: this.judgments ?? [],
      resultsAt: g.sceneStyle === 'danser' ? this.timeline?.results?.at ?? null : null,
      map: this.mapStats(map),
      avatar: this.videoHud.avatar(board?.playerAvatar),
      flag: this.videoHud.flag(profile?.country),
      player: board?.playerName ?? this.results?.player ?? 'Autoplay',
      countryRank: profile?.countryRank ?? null,
      globalRank: profile?.globalRank ?? null,
      score,
      accuracy: (time) => (stats ? statsAt(stats, time).accuracy : 1),
      combo: (time) => (stats ? statsAt(stats, time).combo : 0),
      grade: (time) => (stats ? liveGrade(statsAt(stats, time), silver) : ''),
      stars: this.starSeries ? (time) => this.starSeries!.at(time) : null,
      bpm: bpmAt(map.timingPoints, t, rate),
      pp: this.ppSeries ? (time) => this.ppSeries!.at(time) : null,
      maxPp: this.maxPpSeries ? (time) => this.maxPpSeries!.at(time) : null,
      maxCombo: snap?.maxCombo ?? 0,
      hpStyle: g.cpolHpStyle,
      accent: this.overlayAccent(),
      hp: stats ? healthBarState(stats, t, rate, map.breaks).fill : 1,
      counts: (time) => {
        const at = stats ? statsAt(stats, time) : null;
        return { sb: this.sliderBreaks.filter((b) => b <= time).length, miss: at?.misses ?? 0, ok: at?.n100 ?? 0, meh: at?.n50 ?? 0, ur: at?.unstableRate ?? 0 };
      },
      fingers: this.fingers,
      show: { score: g.showScore, hp: g.showHPBar, combo: g.showComboCounter, pp: g.showPPCounter, ur: g.showUnstableRate, keys: g.showKeyOverlay, graph: g.showProgressBar, mapStats: g.showMapStats },
    });
  }

  /** CS/AR/OD/HP ya con los mods, para la franja final. */
  private mapStats(map: Beatmap): MapStats {
    const preempt = this.preempt / (this.fx?.rate ?? 1);
    const hr = this.results?.mods.includes('HR') ?? false;
    return {
      ar: preempt > 1200 ? (1800 - preempt) / 120 : (1200 - preempt) / 150 + 5,
      od: this.fx?.od ?? map.difficulty.od, hp: this.fx?.hp ?? map.difficulty.hp,
      cs: hr ? Math.min(10, map.difficulty.cs * 1.3) : map.difficulty.cs,
      stars: this.finalStars,
    };
  }

  private skillsFor(_map: Beatmap): [number[], number[], number[]] {
    return this.strainGraph ? [this.strainGraph.speed, this.strainGraph.aim, this.strainGraph.reading] : [[], [], []];
  }

  private arrangeHud(): void {
    for (const [id, group] of this.hudGroups) this.placeHud(id, group);
    this.hudOutline.clear();
    if (!this.hudEditing) return;
    this.hud.alpha = 1;
    this.hudOutline.rect(2, 2, VIEW_W - 4, VIEW_H - 4).stroke({ width: 3, color: 0xf0c040, alpha: 0.9 });
    for (const [id, group] of this.hudGroups) {
      // Lo oculto se ve tenue mientras se edita, para poder recuperarlo.
      group.alpha = Math.max(0.25, group.alpha);
      const b = group.getBounds();
      if (b.width <= 0 || b.height <= 0) continue;
      const on = id === this.hudSelected;
      this.hudOutline.rect(b.x, b.y, b.width, b.height).stroke({ width: on ? 3 : 1.5, color: on ? 0x38a9ff : 0xffffff, alpha: on ? 1 : 0.6 });
    }
  }

  /** Lo movido nunca se sale del lienzo. Devuelve la corrección aplicada. */
  private placeHud(id: HudElement, group: Container): { x: number; y: number } {
    applyMove(group, this.hudMoves[id]);
    if (!this.hudMoves[id]) return { x: 0, y: 0 };
    const b = group.getBounds();
    if (b.width <= 0 || b.height <= 0) return { x: 0, y: 0 };
    const fix = keepInside(b);
    group.position.x += fix.x;
    group.position.y += fix.y;
    return fix;
  }

  /** La corrección se guarda en `moves`, para que al arrastrar de vuelta responda al instante. */
  setHudMoves(moves: HudMoves): void {
    this.hudMoves = moves;
    for (const [id, group] of this.hudGroups) {
      const move = moves[id];
      if (!move) continue;
      const fix = this.placeHud(id, group);
      move.x += fix.x;
      move.y += fix.y;
    }
  }
  setHudEditing(on: boolean): void { this.hudEditing = on; }
  selectHud(id: HudElement | null): void { this.hudSelected = id; }

  /** Elemento visible bajo un punto de la pantalla (1280×720); si hay varios, el más pequeño. */
  hudAt(x: number, y: number): HudElement | null {
    let best: HudElement | null = null, area = Infinity;
    for (const [id, group] of this.hudGroups) {
      const b = group.getBounds();
      if (b.width <= 0 || b.height <= 0 || x < b.x - 10 || x > b.x + b.width + 10 || y < b.y - 10 || y > b.y + b.height + 10) continue;
      if (b.width * b.height < area) { best = id; area = b.width * b.height; }
    }
    return best;
  }

  setSections(sections: SectionResult[]): void {
    this.sections = sections;
  }

  /** Imagen de la skin; si no la trae, una marca propia (no se copian los assets del cliente). */
  private drawSection(t: number): void {
    const current = this.gameplay.showSectionResult ? this.sections.find((s) => sectionAlpha(t - s.at) > 0) : undefined;
    const texture = current ? this.skin?.texture(current.pass ? 'section-pass' : 'section-fail') : undefined;
    this.sectionSprite.visible = !!texture;
    this.sectionMark.clear();
    if (!current) return;
    const alpha = sectionAlpha(t - current.at);
    if (texture) {
      this.sectionSprite.texture = texture;
      this.sectionSprite.alpha = alpha;
    } else if (current.pass) {
      this.sectionMark.moveTo(-70, 0).lineTo(-20, 50).lineTo(75, -55).stroke({ width: 24, color: 0x6fe070, alpha });
    } else {
      this.sectionMark.moveTo(-60, -60).lineTo(60, 60).moveTo(60, -60).lineTo(-60, 60).stroke({ width: 24, color: 0xff5a5a, alpha });
    }
  }

  /** Oculta lo desactivado (cada elemento vuelve a fijar su visibilidad en cada fotograma) y dibuja lo opcional. */
  private applyHudOptions(t: number): void {
    const g = this.gameplay;
    this.border.visible = g.displayPlayfieldBorder;
    const hide = (show: boolean, ...items: Container[]): void => { if (!show) for (const item of items) item.visible = false; };
    hide(g.showScore, this.scoreFont.container, this.scoreText, this.accFont.container, this.accText);
    hide(g.showComboCounter, this.comboFont.container, this.comboPopFont.container, this.comboText, this.comboDigits);
    hide(g.showHPBar, this.healthBar);
    hide(g.showPPCounter || g.showDpp, this.ppFont.container, this.ppText);
    hide(g.showHitErrorMeter, this.hitErrorMeter.view, this.avgOffsetText);
    hide(g.showUnstableRate, this.urText);
    hide(g.showProgressBar, this.progressMeter, this.pie);
    this.drawCounters(t);
    this.drawVideoHud(t);
    const map = this.map;
    this.warningArrows.update(!!map && g.warningArrows && arrowsOn(warningBlinks(map.hitObjects[0]?.time ?? 0, this.preempt, map.breaks), t), this.skin,
      this.videoHud.boardView.visible && (this.danserBoard.view.visible || g.leaderboard || !!this.online?.rivals.length));
    this.extraHud.update({
      t,
      counts: this.stats ? statsAt(this.stats, t) : null,
      fingers: this.fingers,
      mods: (this.results?.mods ?? []).filter((m) => m !== 'RV6'),
      show: { hitCounter: g.showHitCounter, keys: g.showKeyOverlay && !g.videoOverlay, mods: g.showMods },
      // Con el overlay cpol van arriba a la derecha, para no tapar el marcador.
      modsY: g.videoOverlay ? 14 : 130,
    });
    this.drawOverlay(t);
  }

  private drawHudElements(t: number): void {
    this.drawHealthBar(t);
    const ev = this.judgments;
    if (!ev) {
      this.hitErrorMeter.view.visible = false;
      this.progressMeter.visible = false;
      this.pie.visible = false;
      this.colorMeter.visible = false;
      this.urText.visible = false;
    this.avgOffsetText.visible = false;
      this.ppFont.container.visible = false;
      this.ppText.visible = false;
      return;
    }
    const st = stateAt(ev, t);
    const activeSkin = this.skin;
    const comboLayout = activeSkin?.hudItem('combo_counter') ?? HUD_DEFAULTS.combo_counter!;
    const accuracyLayout = activeSkin?.hudItem('accuracy_counter') ?? HUD_DEFAULTS.accuracy_counter!;
    const ss = this.stats ? statsAt(this.stats, t) : st;
    this.drawCombo(t, ss.combo, comboLayout);
    this.drawAccuracy(t, ss.accuracy, accuracyLayout);
    this.drawScore(t, ss.score);
    this.drawPp(t);

    const live = new Set<number>();
    const names = judgementNames(this.map?.hitObjects ?? [], new Map(ev.filter((e) => e.affectsAccuracy).map((e) => [e.index, e.grade])));
    for (const e of ev) {
      const o = this.map?.hitObjects[e.index];
      // createHitEffect: juicio del objeto (en sliders, al terminar) y sliderpoint30/10 en cabeza, repeticiones y ticks.
      const points: { key: number; showAt: number; pos: { x: number; y: number }; name: string }[] = [];
      if (e.affectsAccuracy) {
        points.push({ key: e.id, showAt: o?.kind === 'slider' ? o.endTime : e.time, pos: o?.kind === 'slider' ? o.path.positionAt(o.slides % 2) : e, name: names.get(e.index) ?? 'hit0' });
        if (o?.kind === 'slider' && e.headHit) points.push({ key: -e.id - 1, showAt: e.time, pos: o.pos, name: 'sliderpoint30' });
      } else if (o?.kind === 'slider' && e.grade !== 'miss' && e.kind === 'sliderRepeat') {
        points.push({ key: e.id, showAt: e.time, pos: o.path.positionAt((e.edgeIndex ?? 1) % 2), name: 'sliderpoint30' });
      } else if (o?.kind === 'slider' && e.grade !== 'miss' && e.kind === 'sliderTick') {
        const tick = sliderTickPosition(o, e.time);
        if (tick) points.push({ key: e.id, showAt: e.time, pos: o.path.positionAt(tick.progress), name: 'sliderpoint10' });
      }
      for (const { key, showAt, pos, name: visualKey } of points) {
      const age = t - showAt;
      if (age < 0 || age >= JUDGEMENT_LIFETIME_MS) continue;
      const small = visualKey.startsWith('sliderpoint');
      const texture = activeSkin?.texture(visualKey);
      // Sin textura no hay sustituto de texto para sliderpoint.
      if (small && !texture) continue;
      live.add(key);
      let view: Sprite | Text | undefined = texture ? this.popupSpriteViews.get(key) : this.popupViews.get(key);
      if (!view) {
        if (texture) {
          const sprite = new Sprite(texture);
          this.popupSpriteViews.set(key, sprite);
          view = sprite;
        } else {
          const style = JUDGMENT_STYLE[e.grade]!;
          const txt = new Text({ text: style.label, style: { fill: style.color, fontSize: 18, fontWeight: '700', fontFamily: 'sans-serif' } });
          this.popupViews.set(key, txt);
          view = txt;
        }
        view.anchor.set(0.5);
        this.popups.addChild(view);
      }
      let animated = false;
      if (texture && view instanceof Sprite) {
        const frame = activeSkin?.textureAt(visualKey, age) ?? texture;
        animated = activeSkin?.textureAt(visualKey, 0) !== activeSkin?.textureAt(visualKey, 1000 / 60);
        view.texture = frame;
      }
      const fx = (this.gameplay.animationStyle === 'danser' ? danserJudgement : judgementTransform)(age, e.grade === 'miss', animated, ((e.index * 7919) % 201) / 100 - 1);
      view.scale.set(fx.scale * (texture ? pieceScale(this.radius) : 1));
      view.alpha = fx.alpha;
      view.rotation = fx.rotation;
      view.position.set(pos.x, pos.y + fx.y / FIELD_SCALE);
    }
    }
    for (const [i, txt] of this.popupViews) {
      if (!live.has(i)) { txt.destroy(); this.popupViews.delete(i); }
    }
    for (const [i, sprite] of this.popupSpriteViews) {
      if (!live.has(i)) { sprite.destroy(); this.popupSpriteViews.delete(i); }
    }

    // The error meter and UR use only verified circle offsets. Slider/spinner
    // timing fields are not treated as hit-error samples because their meaning
    // is not established by the current replay parser.
    const errors = ev.slice(0, st.count).filter((event) => event.errorMs !== null && event.errorMs !== undefined).map((event) => event.errorMs!);
    const meterLayout = activeSkin?.hudItem('hit_error_meter') ?? HUD_DEFAULTS.hit_error_meter!;
    // Ventanas del replay (OD y mods); UR en tiempo real, como danser.
    const w = this.fx?.windows ?? { h300: 50, h100: 100, h50: 150 };
    if (this.timingFor !== ev) {
      this.timingFor = ev;
      this.timing = ev.flatMap((e) => (e.errorMs === null || e.errorMs === undefined ? [] : [{ time: e.time, error: e.errorMs }]));
    }
    this.hitErrorMeter.update(this.timing, t, w, this.fx?.rate ?? 1, this.gameplay.showUnstableRate && !this.gameplay.videoOverlay, this.hudEditing, this.map?.breaks ?? []);
    const origin = anchorFractions(meterLayout.origin);
    const at = hudAnchorPoint(meterLayout.anchor);
    this.hitErrorMeter.view.pivot.set(meterWidth(w) * origin.x, METER_HEIGHT * origin.y);
    this.hitErrorMeter.view.position.set(at.x + meterLayout.x, at.y + meterLayout.y);
    this.hitErrorMeter.view.scale.set(METER_SCALE * meterLayout.scale);
    this.hitErrorMeter.view.visible = this.gameplay.showHitErrorMeter;

    const colorLayout = activeSkin?.hudItem('color_hit_error_meter')
      ?? (this.gameplay.showColorMeter ? { type: 'color_hit_error_meter', x: 0, y: -40, anchor: 'BottomCenter', origin: 'BottomCenter', scale: 0.5 } as const : undefined);
    this.colorMeter.visible = !!colorLayout;
    if (colorLayout) {
      drawColorMeter(this.colorMeter, errors, w);
      placeHudContainer(this.colorMeter as unknown as Container, colorLayout, COLOR_METER_WIDTH, 30);
    }

    // `HUDUnstableRateCounter` («UR: 0.00») y `HUDAverageOffsetCounter` («Avg offset: Nms»): valores de `StatisticV2`
    // (`addHitOffset`), visibles desde el inicio. Como en el cliente, solo existen si el HUD de la skin los lista
    // (o si la skin no define `HUD` y rige `HUDSkinData.Default`, que los incluye).
    const defaultHud = !activeSkin || activeSkin.config.hudLayout.length === 0;
    const urLayout = activeSkin?.hudItem('ur_counter');
    this.urText.visible = !!urLayout;
    if (urLayout) {
      const stats = this.stats;
      const ur = transition((time) => (stats ? statsAt(stats, time).unstableRate : 0), t);
      this.urText.text = `UR: ${(ur.prev + (ur.value - ur.prev) * ease(ur.p)).toFixed(2)}`;
      placeHudText(this.urText, urLayout);
    }
    const avgLayout = activeSkin?.hudItem('avg_offset_counter') ?? (defaultHud ? HUD_DEFAULTS.avg_offset_counter : undefined);
    this.avgOffsetText.visible = !!avgLayout;
    if (avgLayout) {
      this.avgOffsetText.text = `Avg offset: ${Math.round(this.stats ? statsAt(this.stats, t).averageHitOffset : 0)}ms`;
      placeHudText(this.avgOffsetText, avgLayout);
    }

    // Como en el cliente: el predeterminado es el círculo; la barra lineal solo si la skin la define.
    const linear = activeSkin?.hudItem('linear_song_progress');
    const pieLayout = activeSkin?.hudItem('pie_song_progress');
    const first = this.map?.hitObjects[0]?.time ?? 0;
    const last = this.map?.hitObjects[this.map.hitObjects.length - 1]?.endTime ?? first + 1;
    this.progressMeter.visible = !!linear;
    this.pie.visible = !linear && (!!pieLayout || defaultHud);
    if (linear) {
      const progress = clamp01((t - first) / Math.max(1, last - first));
      this.progressMeter.clear();
      this.progressMeter.roundRect(0, 0, 180, 3, 1.5).fill({ color: 0xffffff, alpha: 0.18 });
      this.progressMeter.roundRect(0, 0, 180 * progress, 3, 1.5).fill({ color: activeSkin?.config.sliderBorderColor ?? 0x64c8c8, alpha: 0.95 });
      placeHudContainer(this.progressMeter as unknown as Container, linear, 180, 3);
    } else if (this.pie.visible) {
      drawPie(this.pie, t, first, last);
      if (pieLayout) placeHudContainer(this.pie as unknown as Container, pieLayout, 33, 33);
      else {
        // `applyDefaultLayout`: a la izquierda de la precisión, centrado con ella.
        const acc = this.accFont.container.visible ? this.accFont.container : this.accText;
        const box = acc.getLocalBounds();
        const left = acc.x + (box.x - acc.pivot.x) * acc.scale.x;
        const middle = acc.y + (box.y + box.height / 2 - acc.pivot.y) * acc.scale.y;
        this.pie.pivot.set(0, 0);
        this.pie.scale.set(1);
        this.pie.position.set(left - 18 - 16.5, middle);
      }
    }
  }

  /** Contadores opcionales del editor de HUD de osu!droid (no están en el diseño predeterminado). */
  private drawCounters(t: number): void {
    const map = this.map;
    const g = this.gameplay;
    this.npsCounter.view.visible = false;
    this.bpmCounter.view.visible = false;
    this.tpsCounter.view.visible = false;
    if (!map) return;
    const rate = this.fx?.rate ?? 1;
    let y = 130;
    if (g.showNps) {
      this.npsCounter.set(notesPerSecond(map.hitObjects.map((o) => o.time), t, this.preempt, rate), 1280 - 17, y);
      y += 52;
    }
    if (g.showBpm) {
      this.bpmCounter.set(bpmAt(map.timingPoints, t, rate), 1280 - 17, y);
      y += 52;
    }
    // Sin datos de dedos (replays antiguos) no se puede saber cuántos toques hubo.
    if (g.showTps && this.fingers) this.tpsCounter.set(tapsPerSecond(this.fingers, t, rate), 1280 - 17, y);
  }

  /**
   * `HUDHealthBar`: el HP sale de la línea de tiempo de `StatisticV2` (golpes + drenaje), no del replay.
   * Estilo nuevo si existen `scorebar-bg` y `scorebar-marker`; si no, el clásico (`scorebar-ki*`).
   */
  private drawHealthBar(t: number): void {
    const tl = this.stats;
    const map = this.map;
    const bar = this.healthBar;
    if (!tl || !map) { bar.visible = false; return; }
    const rate = this.fx?.rate ?? 1;
    const s = healthBarState(tl, t, rate, map.breaks);
    bar.visible = s.visible;
    if (!s.visible) return;
    if (this.gameplay.healthBarStyle === 'minimal') {
      for (const item of [this.hbBg, this.hbBgFallback, this.hbFill, this.hbFillFallback, this.hbMask, this.hbMarkerFallback, this.hbMarker, this.hbExplode]) item.visible = false;
      const width = 240, height = 5, x = 0, y = 0;
      const color = s.hp < 0.2 ? 0xff647c : s.hp < 0.5 ? 0xf0b45b : 0xf3f4f8;
      this.hbMinimal.clear().roundRect(x, y, width, height, 3).fill({ color: 0xffffff, alpha: 0.18 });
      if (s.fill > 0.001) this.hbMinimal.roundRect(x, y, width * s.fill, height, 3).fill({ color, alpha: 0.96 });
      this.hbMinimal.circle(x + width * s.fill, y + height / 2, 3.5 * s.bulge).fill(color);
      bar.pivot.set(width / 2, height / 2);
      bar.position.set(640, 24);
      bar.scale.set(1);
      return;
    }
    this.hbMinimal.clear();

    const skin = this.skin;
    const bgTex = skin?.texture('scorebarbg');
    const markerTex = skin?.texture('scorebarmarker');
    const newStyle = !!bgTex && !!markerTex;
    const colourFirst = skin?.texture('scorebarcolour');
    const fillPos = newStyle ? { x: 7.5 * 1.6, y: 7.8 * 1.6 } : { x: 3 * 1.6, y: 10 * 1.6 };

    // Fondo (y, sin skin, un marco genérico del mismo orden de tamaño).
    const FALLBACK_W = 336, FALLBACK_H = 36, FALLBACK_FILL_W = 312, FALLBACK_FILL_H = 11;
    const bgW = bgTex ? bgTex.width : FALLBACK_W;
    const bgH = bgTex ? bgTex.height : FALLBACK_H;
    this.hbBg.visible = !!bgTex;
    if (bgTex) this.hbBg.texture = bgTex;
    this.hbBgFallback.visible = !bgTex;
    if (!bgTex) { this.hbBgFallback.clear(); this.hbBgFallback.roundRect(0, 0, FALLBACK_W, FALLBACK_H, 6).fill({ color: 0x000000, alpha: 0.45 }); }

    // Relleno: ancho del primer fotograma, recortado a `fill` (equivale a `fillClear` + prueba de profundidad).
    const fillW = colourFirst ? colourFirst.width : FALLBACK_FILL_W;
    const fillH = colourFirst ? colourFirst.height : FALLBACK_FILL_H;
    const fx0 = colourFirst ? fillPos.x : (newStyle ? fillPos.x : 12);
    const fy0 = colourFirst ? fillPos.y : (newStyle ? fillPos.y : 12.5);
    const shownW = fillW * s.fill;
    this.hbMask.clear();
    if (shownW > 0.01) this.hbMask.rect(fx0, fy0, shownW, fillH).fill(0xffffff);
    const tint = newStyle ? ((Math.round(s.tint.r * 255) << 16) | (Math.round(s.tint.gb * 255) << 8) | Math.round(s.tint.gb * 255)) : 0xffffff;
    this.hbFill.visible = !!colourFirst && shownW > 0.01;
    if (colourFirst) {
      this.hbFill.texture = skin!.textureAt('scorebarcolour', t / rate) ?? colourFirst;
      this.hbFill.position.set(fx0, fy0);
      this.hbFill.tint = tint;
    }
    this.hbFillFallback.visible = !colourFirst && shownW > 0.01;
    if (!colourFirst) {
      this.hbFillFallback.clear();
      this.hbFillFallback.rect(fx0, fy0, fillW, fillH).fill({ color: tint, alpha: 0.95 });
    }

    // Marcador: x = borde visible del relleno; en estilo nuevo, centrado en vertical sobre el relleno.
    const mx = fx0 + shownW;
    const my = fy0 + (newStyle ? fillH / 2 : 0);
    const oldMarkerTex = s.hp < 0.2 ? skin?.texture('scorebarkidanger2') : s.hp < 0.5 ? skin?.texture('scorebarkidanger') : skin?.texture('scorebarki');
    const marker = newStyle ? markerTex : oldMarkerTex;
    this.hbMarker.visible = !!marker;
    this.hbMarkerFallback.visible = !marker;
    if (marker) {
      this.hbMarker.texture = marker;
      this.hbMarker.position.set(mx, my);
      this.hbMarker.scale.set(s.bulge);
      this.hbMarker.tint = newStyle ? tint : 0xffffff;
      this.hbMarker.blendMode = newStyle && !s.markerAdditive ? 'normal' : 'add';
    } else {
      this.hbMarkerFallback.clear();
      this.hbMarkerFallback.circle(0, 0, 7).fill({ color: tint, alpha: 1 });
      this.hbMarkerFallback.position.set(mx, my);
      this.hbMarkerFallback.scale.set(s.bulge);
    }

    // Destello al golpear una nota (`flash`): usa la textura del marcador (estilo clásico: `scorebar-ki`).
    const flashTex = newStyle ? markerTex : skin?.texture('scorebarki');
    this.hbExplode.visible = !!flashTex && s.explode !== null;
    if (flashTex && s.explode) {
      this.hbExplode.texture = flashTex;
      this.hbExplode.position.set(mx, my);
      this.hbExplode.scale.set(s.explode.scale);
      this.hbExplode.alpha = s.explode.alpha;
      this.hbExplode.tint = 0xffffff;
      this.hbExplode.blendMode = s.explode.epic ? 'add' : 'normal';
    }

    const layout = skin?.hudItem('health_bar') ?? HUD_DEFAULTS.health_bar!;
    const origin = anchorFractions(layout.origin);
    const anchor = hudAnchorPoint(layout.anchor);
    bar.pivot.set(bgW * origin.x, bgH * origin.y);
    bar.position.set(anchor.x + layout.x, anchor.y + layout.y);
    bar.scale.set(layout.scale);
  }

  private fontOpts(prefix: string, spacing: number, extra: Partial<Parameters<HudFont['set']>[1]> = {}): Parameters<HudFont['set']>[1] {
    return { skin: this.skin, prefix, spacing, ...extra };
  }

  /** `HUDComboCounter`: número fijo + «pop-out» ampliado que se desvanece en 0,3 s; el texto fijo cambia al instante. */
  private drawCombo(t: number, comboFallback: number, layout: DroidHudLayout): void {
    const skin = this.skin;
    const prefix = skin?.config.comboPrefix ?? 'score';
    const spacing = -(skin?.config.comboOverlap ?? 0);
    const times = this.stats?.comboChangeTimes ?? null;
    let shown = comboFallback;
    let pop = -1; // ms desde el último cambio (si < 300)
    let popValue = comboFallback;
    if (this.stats && times) {
      const snaps = this.stats;
      let lo = 0, hi = times.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (times[mid]! <= t) lo = mid + 1; else hi = mid; }
      const comboAt = (time: number): number => statsAt(snaps, time).combo;
      if (lo === 0) { shown = 0; popValue = 0; }
      else {
        const ck = times[lo - 1]!;
        popValue = comboAt(ck);
        const age = t - ck;
        // setCombo: el número fijo cambia al instante; el pop-out solo dura 300 ms.
        shown = popValue;
        if (age < 300) pop = age;
      }
    }
    const ok = this.comboFont.set(`${shown}x`, this.fontOpts(prefix, spacing));
    const popOk = pop >= 0 && this.comboPopFont.set(`${popValue}x`, this.fontOpts(prefix, spacing));
    this.comboFont.container.visible = ok;
    this.comboPopFont.container.visible = popOk;
    this.comboText.visible = !ok;
    if (!ok) {
      this.comboText.text = `${shown}x`;
      placeHudText(this.comboText, layout);
      return;
    }
    const origin = anchorFractions(layout.origin);
    const anchor = hudAnchorPoint(layout.anchor);
    const w = Math.max(this.comboFont.width, popOk ? this.comboPopFont.width : 0);
    const h = this.comboFont.height;
    const place = (c: Container, scale: number): void => {
      c.pivot.set(w * origin.x, h * origin.y);
      c.position.set(anchor.x + layout.x, anchor.y + layout.y);
      c.scale.set(layout.scale * scale);
    };
    // Número fijo: 1 → 1,1 (In, 50 ms) → 1 (Out, 50 ms) tras cada cambio.
    let fixedScale = 1;
    if (pop >= 0 && pop < 100) fixedScale = pop < 50 ? 1 + 0.1 * (pop / 50) ** 2 : 1.1 - 0.1 * (1 - (1 - (pop - 50) / 50) ** 2);
    place(this.comboFont.container, fixedScale);
    if (popOk) {
      const f = Math.min(1, pop / 300);
      place(this.comboPopFont.container, 1.56 + (1 - 1.56) * f);
      this.comboPopFont.container.alpha = 0.6 * (1 - f);
    }
  }

  /** `HUDAccuracyCounter`: «0.00%» con los glifos de la skin, rodando 1 s, celdas de dígitos de ancho fijo. */
  private drawAccuracy(t: number, accFallback: number, layout: DroidHudLayout): void {
    const skin = this.skin;
    const prefix = skin?.config.scorePrefix ?? 'score';
    const acc = this.accSeries ? this.accSeries.at(t) : accFallback;
    const text = `${(Math.round(acc * 10000) / 100).toFixed(2)}%`;
    const align = layout.anchor.endsWith('Left') ? 'left' : layout.anchor.endsWith('Right') ? 'right' : 'center';
    const ok = this.accFont.set(text, this.fontOpts(prefix, -(skin?.config.scoreOverlap ?? 0), {
      align, measureText: '100.00%', fixedWidths: digitCellWidths(skin, prefix, ['.', '%']),
    }));
    this.accFont.container.visible = ok;
    this.accText.visible = !ok;
    // Sin posiciones propias de la skin, la precisión va debajo del score para que no se pisen.
    let placed = layout;
    const score = skin?.hudItem('score_counter') ?? HUD_DEFAULTS.score_counter!;
    if (layout === HUD_DEFAULTS.accuracy_counter && score === HUD_DEFAULTS.score_counter) {
      const height = this.scoreFont.container.visible ? this.scoreFont.height : this.scoreText.height / this.scoreText.scale.y;
      placed = { ...layout, y: layout.y + height * score.scale };
    }
    if (!ok) { this.accText.text = text; placeHudText(this.accText, placed); return; }
    placeHudContainer(this.accFont.container, placed, this.accFont.width, this.accFont.height);
  }

  /**
   * `HUDPPCounter`: `round(valor rodante)` + «dpp» (algoritmo droid). Como en el cliente (`updatePPValue` sale si el HUD de la
   * skin no incluye `pp_counter`), solo se dibuja cuando la skin lo define; no hay posición por defecto.
   */
  private drawPp(t: number): void {
    const skin = this.skin;
    const layout = skin?.hudItem('pp_counter')
      ?? (this.gameplay.showDpp ? { type: 'pp_counter', x: -17, y: 86, anchor: 'TopRight', origin: 'TopRight', scale: 0.6 } as const : undefined);
    if (!layout || !this.ppSeries || this.gameplay.showDpp) { this.ppFont.container.visible = false; this.ppText.visible = false; return; }
    const prefix = skin?.config.scorePrefix ?? 'score';
    const text = `${Math.round(this.ppSeries.at(t))}dpp`;
    const ok = this.ppFont.set(text, this.fontOpts(prefix, -(skin?.config.scoreOverlap ?? 0), {}));
    this.ppFont.container.visible = ok;
    this.ppText.visible = !ok;
    if (!ok) { this.ppText.text = text; placeHudText(this.ppText, layout); return; }
    placeHudContainer(this.ppFont.container, layout, this.ppFont.width, this.ppFont.height);
  }

  /** `HUDScoreCounter`: 8 dígitos con ceros a la izquierda, celdas fijas, valor rodante (1 s) de `totalScoreWithMultiplier`. */
  private drawScore(t: number, scoreFallback: number): void {
    const skin = this.skin;
    const layout = skin?.hudItem('score_counter') ?? HUD_DEFAULTS.score_counter!;
    const prefix = skin?.config.scorePrefix ?? 'score';
    const value = Math.max(0, Math.trunc(this.scoreSeries ? this.scoreSeries.at(t) : scoreFallback));
    const text = String(value).padStart(8, '0');
    const ok = this.scoreFont.set(text, this.fontOpts(prefix, -(skin?.config.scoreOverlap ?? 0), {
      fixedWidths: digitCellWidths(skin, prefix),
    }));
    this.scoreFont.container.visible = ok;
    this.scoreText.visible = !ok;
    if (!ok) { this.scoreText.text = text; placeHudText(this.scoreText, layout); return; }
    placeHudContainer(this.scoreFont.container, layout, this.scoreFont.width, this.scoreFont.height);
  }

  private destroyView(view: View): void {
    if (view instanceof SliderView) view.destroy();
    else {
      if (view instanceof CircleView && !view.approachView.destroyed) view.approachView.destroy();
      view.container.destroy({ children: true });
    }
  }

  private clearViews(): void {
    for (const v of this.views.values()) this.destroyView(v);
    this.views.clear();
  }

  private spinnerCursorAngleAt(t: number): number | null {
    const finger = this.fingers?.activeAt(t)[0];
    if (finger) return Math.atan2(finger.y - 192, finger.x - 256);
    const cursor = this.track?.cursorAt(t);
    if (cursor?.down) return Math.atan2(cursor.y - 192, cursor.x - 256);
    return null;
  }

  /** GameScene: los colores de la skin solo sustituyen a los del mapa con ComboColor.forceOverride. */
  private objectColor(o: HitObject): number {
    const map = this.map!;
    const mapColor = rgb(map.comboColors[o.colorIndex % map.comboColors.length]!);
    return this.skin?.config.forceComboColors ? (this.skin.comboColor(o.colorIndex) ?? mapColor) : mapColor;
  }

  private judgeFor(index: number): Judge | null {
    if (!this.judgments) return { time: this.map!.hitObjects[index]!.time, hit: true };
    const e = this.judgments?.find((event) => event.index === index && event.kind === 'object');
    return e ? { time: e.time, hit: e.headHit ?? e.grade !== 'miss', missFadeFrom: e.missFadeFrom } : null;
  }

  /** Une los cuerpos visibles: cada capa se pinta para todos a la vez, sin bordes internos. */
  private drawMergedSliders(): void {
    for (const child of this.merged.removeChildren()) child.destroy();
    if (!this.gameplay.sliderMerge) return;
    const bodies = [...this.views.values()].flatMap((v) => (v instanceof SliderView && v.mergeBody ? [v.mergeBody] : []));
    const layers = bodies[0]?.layers;
    if (!layers) return;
    layers.forEach((layer, index) => {
      const triangles = bodies.flatMap((b) => sliderBodyGeometry(b.points, (b.layers[index] ?? layer).width));
      const pass = (blendMode: 'erase' | 'max', color: number, alpha: number): void => {
        const g = new Graphics();
        g.blendMode = blendMode;
        for (const triangle of triangles) g.poly(triangle.points).fill({ color, alpha });
        this.merged.addChild(g);
      };
      if (index > 0) pass('erase', 0xffffff, 1);
      pass('max', layer.color, layer.alpha);
    });
    this.merged.alpha = Math.max(...bodies.map((b) => b.alpha));
  }

  private drawFollowPoints(t: number): void {
    for (const child of this.followPoints.removeChildren()) child.destroy();
    const map = this.map;
    const texture = this.skin?.texture('followpoint');
    if (!map || !texture || !this.gameplay.followPoints) return;
    const objects = map.hitObjects;
    for (let i = 1; i < objects.length; i++) {
      const a = objects[i - 1]!;
      const b = objects[i]!;
      if (b.newCombo || a.kind === 'spinner' || b.kind === 'spinner') continue;
      const end = a.kind === 'slider' ? a.endTime : a.time;
      if (t < end - 800 || t > b.time + this.fadeIn) continue;
      const from = a.kind === 'slider' ? a.path.positionAt(a.slides % 2) : a.pos;
      for (const p of danserFollowPoints(t, { x: from.x, y: from.y, time: end }, { x: b.pos.x, y: b.pos.y, time: b.time }, this.fadeIn)) {
        const sprite = new Sprite(this.skin?.textureAt('followpoint', p.age) ?? texture);
        sprite.anchor.set(0.5);
        sprite.position.set(p.x, p.y);
        sprite.rotation = p.rotation;
        sprite.alpha = p.alpha;
        sprite.scale.set(pieceScale(this.radius) * p.scale);
        this.followPoints.addChild(sprite);
      }
    }
  }

  /** `createBurstEffect*`: círculo (con color) + overlay en cada golpe acertado; nada con HD. */
  private drawBursts(t: number): void {
    for (const child of this.bursts.removeChildren()) child.destroy();
    const skin = this.skin;
    const map = this.map;
    if (!skin || !map || !this.judgments || !this.gameplay.burstEffects || this.fx?.hidden) return;
    for (const e of recentEvents(this.judgments, t, BURST_MS)) {
      const o = map.hitObjects[e.index];
      if (!o || o.kind === 'spinner' || e.grade === 'miss' && e.kind !== 'object') continue;
      let names: string[];
      let pos = o.pos;
      let rotation = 0;
      if (e.kind === 'object') {
        if (this.gameplay.animationStyle === 'danser') continue;
        if (o.kind === 'circle' ? e.grade === 'miss' : !e.headHit) continue;
        names = o.kind === 'circle' ? ['hitcircle', 'hitcircleoverlay'] : ['sliderstartcircle', 'sliderstartcircleoverlay'];
      } else if (o.kind === 'slider' && e.kind !== 'sliderTick') {
        const atEnd = (e.edgeIndex ?? o.slides) % 2 === 1;
        pos = o.path.positionAt(atEnd ? 1 : 0);
        if (e.kind === 'sliderRepeat') {
          const q = o.path.positionAt(atEnd ? Math.max(0, 1 - 12 / Math.max(1, o.path.length)) : Math.min(1, 12 / Math.max(1, o.path.length)));
          rotation = Math.atan2(q.y - pos.y, q.x - pos.x);
          names = ['reversearrow'];
        } else names = ['sliderendcircle', 'sliderendcircleoverlay'];
      } else continue;
      const { scale, alpha } = burstTransform(t - e.time);
      names.forEach((name, layer) => {
        const texture = skin.texture(name) ?? (name.startsWith('sliderstartcircle') ? skin.texture(name.replace('sliderstartcircle', 'hitcircle')) : undefined);
        if (!texture) return;
        const sprite = new Sprite(texture);
        sprite.anchor.set(0.5);
        sprite.position.set(pos.x, pos.y);
        sprite.scale.set(pieceScale(this.radius) * scale);
        sprite.rotation = rotation;
        sprite.alpha = alpha;
        if (layer === 0 && name !== 'reversearrow') sprite.tint = this.objectColor(o);
        this.bursts.addChild(sprite);
      });
    }
  }

  private createView(o: HitObject, index: number): View {
    const map = this.map!;
    const color = this.objectColor(o);
    if (o.kind === 'circle') {
      const view = new CircleView(o, this.radius, color, this.preempt, this.fadeIn, this.approachScaleRatio, this.fx?.hidden ?? false, this.skin);
      view.gameplay = this.gameplay;
      view.judge = this.judgeFor(index);
      return view;
    }
    if (o.kind === 'slider') {
      const view = new SliderView(
      this.app, o, this.radius, color, this.preempt, this.fadeIn, this.approachScaleRatio, this.fx?.hidden ?? false, this.skin,
      (t, x, y, followRadius) => {
        const radiusSq = followRadius * followRadius;
        if (this.fingers) {
          return this.fingers.activeAt(t).some((finger) => {
            const dx = finger.x - x;
            const dy = finger.y - y;
            return dx * dx + dy * dy <= radiusSq;
          });
        }
        const cursor = this.track?.cursorAt(t);
        if (!cursor?.down) return false;
        const dx = cursor.x - x;
        const dy = cursor.y - y;
        return dx * dx + dy * dy <= radiusSq;
      },
      // GameScene: borde del .osu; un sliderBorderColor de skin.json lo sustituye; si no hay ninguno, blanco.
      sliderBorderColorFor(this.skin?.config ?? null, map.sliderBorderColor),
      this.gameplay.sliderStyle === 'video',
      );
      view.gameplay = this.gameplay;
      view.judge = this.judgeFor(index);
      return view;
    }
    const judgment = this.judgments?.find((event) => event.index === index && event.affectsAccuracy);
    const view = new SpinnerView(o, this.preempt, this.skin, (t) => this.spinnerCursorAngleAt(t), !this.judgments || (!!judgment && judgment.grade !== 'miss'), this.map!.difficulty.od, this.gameplay.spinnerStyle, this.zoom, this.fadeIn);
    view.gameplay = this.gameplay;
    view.hidden = this.fx?.hidden ?? false;
    return view;
  }

  private hideComboNumbers(node: Container): void {
    if (node.label === 'comboNumber') node.renderable = false;
    for (const child of node.children) this.hideComboNumbers(child as Container);
  }

  /** Dibuja el estado del juego en el tiempo t (ms de beatmap). */
  private drawExtras(t: number): void {
    const map = this.map;
    const score = this.scoreSeries?.at(t) ?? 0;
    this.extras.render(t, this.gameplay, map ? {
      map, score, online: this.online, radius: this.radius, events: this.judgments ?? [], strain: this.strainGraph,
      cursorAt: (time, x, y) => {
        const all = this.fingers
          ? Array.from({ length: this.fingers.count }, (_, id) => this.fingers!.fingerAt(id, time))
          : [this.track?.cursorAt(time) ?? null];
        return all.filter((p) => p !== null).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0] ?? null;
      },
      toScreen: (x, y) => this.extras.view.toLocal(this.field.toGlobal({ x, y })),
    } : null);
  }

  render(t: number): void {
    const map = this.map;
    if (!map) return;
    this.drawScene(t, map);
    const objs = map.hitObjects;
    for (let i = 0; i < objs.length; i++) {
      const o = objs[i]!;
      const visible = t >= o.time - this.preempt && t <= o.endTime + OBJECT_LINGER_MS;
      const existing = this.views.get(i);
      if (visible && !existing) {
        const v = this.createView(o, i);
        v.container.zIndex = objs.length - i;
        if (!this.gameplay.drawComboNumbers) this.hideComboNumbers(v.container);
        this.objects.addChild(v.container);
        if (this.gameplay.animationStyle === 'danser' && (v instanceof CircleView || v instanceof SliderView)) {
          const approach = v.approachView;
          if (o.kind === 'circle') approach.position.set(o.pos.x, o.pos.y);
          approach.zIndex = v.container.zIndex;
          this.approaches.addChild(approach);
        }
        this.views.set(i, v);
        v.update(t);
      } else if (visible && existing) {
        existing.update(t);
      } else if (!visible && existing) {
        this.destroyView(existing);
        this.views.delete(i);
      }
    }
    if (this.board) {
      this.board.update(t, this.boardPassing(t));
      this.board.view.tint = this.bg.tint;
    }
    this.drawMergedSliders();
    this.drawFollowPoints(t);
    this.drawBursts(t);
    this.drawDanserCursor(t);
    this.drawHud(t);
    this.drawFlashlight(t);
    this.drawExtras(t);
    this.drawIntro(t, map);
    const results = this.gameplay.sceneStyle === 'danser' ? this.timeline : null;
    this.resultsScreen.update(results ? resultsAlpha(results, t) : 0);
  }

  private blurTargets: { frame: RenderTexture; sum: RenderTexture; sample: Sprite; output: Sprite } | null = null;

  /**
   * Motion blur sin salir de la GPU: cada subfotograma se dibuja en una textura y se acumula en otra; el resultado
   * queda en el canvas. Antes se copiaba cada subfotograma a un canvas 2D, que obliga a leer la GPU cada vez.
   */
  renderBlended(samples: readonly { time: number; alpha: number }[]): void {
    const app = this.app;
    if (!this.blurTargets) {
      const options = { width: VIEW_W, height: VIEW_H, resolution: app.renderer.resolution };
      const frame = RenderTexture.create({ ...options, antialias: true });
      const sum = RenderTexture.create(options);
      this.blurTargets = { frame, sum, sample: new Sprite(frame), output: new Sprite(sum) };
    }
    const { frame, sum, sample, output } = this.blurTargets;
    samples.forEach(({ time, alpha }, i) => {
      this.render(time);
      app.renderer.render({ container: app.stage, target: frame, clear: true, clearColor: [11 / 255, 11 / 255, 18 / 255, 1] });
      sample.alpha = i === 0 ? 1 : alpha;
      app.renderer.render({ container: sample, target: sum, clear: i === 0 });
    });
    app.renderer.render({ container: output, clear: true });
  }

  /** Capa de FL: textura con un único hueco, el negro de alrededor y el atenuado de sliders. */
  private buildFlashlight(): void {
    const half = 320;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = half * 2;
    const c = canvas.getContext('2d')!;
    const g = c.createRadialGradient(half, half, 0, half, half, 272);
    // Perfil del borde de flashlight_cursor.png de osu!droid.
    for (const [r, a] of [[0, 0], [234, 0], [252, 0.1], [258, 0.3], [264, 0.71], [270, 1]] as const) g.addColorStop(r / 272, `rgba(0,0,0,${a})`);
    c.fillStyle = g;
    c.fillRect(0, 0, half * 2, half * 2);
    this.lightHole = new Sprite(Texture.from(canvas));
    this.lightHole.anchor.set(0.5);
    this.dark.addChild(this.lightAround, this.lightHole, this.lightDim);
    this.lightDim.rect(0, 0, VIEW_W, VIEW_H).fill({ color: 0x000000 });
    this.lightDim.alpha = 0;
  }

  private drawFlashlight(t: number): void {
    const map = this.map;
    if (!this.fx?.flashlight || !map || !this.lightHole) return;
    const settings = this.fx.flashlightSettings;
    this.lightPath ??= this.fingers
      ? flashlightPath(this.fingers.events, (this.judgments ?? []).filter((e) => map.hitObjects[e.index]?.kind !== 'spinner'), settings.followDelay)
      : null;
    const p = this.lightPath ? this.lightPath(t) : this.track?.cursorAt(t) ?? { x: 256, y: 192 };
    const last = map.hitObjects[map.hitObjects.length - 1];
    const end = last ? last.endTime : Infinity;
    const scale = flashlightScale(t, this.judgments ? stateAt(this.judgments, t).combo : 0, map.breaks, end, settings.size, settings.comboBased);
    const x = Math.max(0, Math.min(VIEW_W, this.field.x + p.x * this.fieldScale));
    const y = Math.max(0, Math.min(VIEW_H, this.field.y + p.y * this.fieldScale));
    this.lightHole.position.set(x, y);
    this.lightHole.scale.set(scale);
    // Negro fuera del cuadrado de la textura (solapa 1 px para no dejar rendijas).
    const h = 320 * scale - 1;
    const top = Math.max(0, y - h), bottom = Math.min(VIEW_H, y + h);
    const around = this.lightAround.clear();
    const rect = (rx: number, ry: number, w: number, height: number) => { if (w > 0 && height > 0) around.rect(rx, ry, w, height).fill({ color: 0x000000 }); };
    rect(0, 0, VIEW_W, y - h);
    rect(0, y + h, VIEW_W, VIEW_H - y - h);
    rect(0, top, x - h, bottom - top);
    rect(x + h, top, VIEW_W - x - h, bottom - top);
    // FlashLightDimLayerSprite: 80 % de negro mientras se sigue un slider (transición de 50 ms).
    const tracked = (time: number): boolean => map.hitObjects.some((o) => {
      if (o.kind !== 'slider' || time < o.time || time > o.endTime) return false;
      const u = (time - o.time) / o.slideDuration;
      const i = Math.min(o.slides - 1, Math.floor(u));
      const ball = o.path.positionAt(i % 2 === 1 ? 1 - (u - i) : u - i);
      const cursor = this.fingers ? null : this.track?.cursorAt(time);
      const touches: { x: number; y: number }[] = this.fingers ? this.fingers.activeAt(time) : cursor?.down ? [cursor] : [];
      return touches.some((f) => (f.x - ball.x) ** 2 + (f.y - ball.y) ** 2 <= (this.radius * 2.4) ** 2);
    });
    this.lightDim.alpha = 0.8 * [0, 10, 20, 30, 40].filter((ago) => tracked(t - ago)).length / 5;
  }

  private drawDanserCursor(t: number): void {
    const layer = this.danserCursor;
    layer.begin();
    const fingers = this.fingers;
    const track = this.track;
    const count = fingers ? fingers.count : track ? 1 : 0;
    const texture = this.skin?.texture('cursor');
    for (let id = 0; id < count; id++) {
      // 'skin' y 'droid' usan las imágenes de la skin (posición lineal, sin curvas); sin ellas, 'droid' dibuja el suyo.
      const style = this.gameplay.cursorStyle;
      const skinCursor = style !== 'danser' && !!texture;
      const smooth = !skinCursor && this.gameplay.cursorSmoothing;
      const positionAt: PositionAt = fingers
        ? (time) => (smooth ? fingers.smoothFingerAt(id, time) : fingers.fingerAt(id, time))
        : (time) => (time < track!.startTime || time > track!.endTime ? null : smooth ? track!.smoothCursorAt(time) : track!.cursorAt(time));
      const pressedAt = fingers ? fingers.lastPressAt(id, t) : track!.lastPressAt(t);
      // Con dedos el cursor desaparece al levantar, así que no hay animación de soltar.
      const releasedAt = fingers ? null : track!.lastReleaseAt(t);
      if (skinCursor) {
        const input = {
          cursor: this.skin!.textureAt('cursor', t) ?? texture,
          middle: this.skin!.texture('cursormiddle'),
          trail: this.skin!.texture('cursortrail'),
          rotate: this.skin!.config.cursorRotate !== false,
          expand: this.skin!.config.cursorExpand !== false,
          centre: this.skin!.config.cursorCentre !== false,
          releasedAt,
          blur: this.gameplay.cursorTrailBlur,
          size: this.gameplay.cursorScale,
          showTrail: this.gameplay.cursorTrail,
          longTrail: this.gameplay.cursorLongTrail,
        };
        if (style === 'droid') layer.drawDroidSkin(t, positionAt, pressedAt, this.gameplay.cursorTrailLength, input);
        else layer.drawSkin(t, positionAt, pressedAt, input);
      } else if (style === 'droid') layer.drawDroid(t, id, positionAt, this.gameplay, pressedAt, releasedAt);
      else {
        // danser con skin: cabeza = cursor original; estela de danser con el color de la estela de la skin.
        const color = texture ? skinColor(this.skin!.texture('cursortrail'), texture) : null;
        layer.drawNative(t, id, positionAt, this.gameplay, pressedAt, releasedAt, texture && {
          cursor: this.skin!.textureAt('cursor', t) ?? texture,
          middle: this.skin!.texture('cursormiddle'),
          rotate: this.skin!.config.cursorRotate !== false,
          centre: this.skin!.config.cursorCentre !== false,
          color,
        });
      }
    }
    layer.end();
  }
}
