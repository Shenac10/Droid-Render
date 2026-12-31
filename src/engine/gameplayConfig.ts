import { OUTRO_SECONDS } from './cpolConstants';
/**
 * Ajustes de gameplay de osu!droid y su comportamiento, tomados del cliente oficial (`osudroid/osu-droid`).
 *
 * sengo_bot solo envía `width`, `height`, `fps`, `skin`/`skin_id` y `bypass_cache` en `droid_render_jobs.options`; no
 * define ningún ajuste de gameplay. Por eso todo lo demás usa los valores por defecto del cliente: `Config.java`
 * (`loadConfig`), `res/xml/settings_gameplay.xml` y `res/xml/settings_graphics.xml`. Cada campo indica su clave de
 * preferencia y su origen.
 *
 * Todas las funciones son puras y dependen solo del tiempo de beatmap (ms): el cliente ejecuta su escena con
 * `setClock(gameplayClock)` (`GameScene.GameUIScene`), así que modificadores y animaciones avanzan con el reloj del
 * juego y no con el reloj de pared. El render offline es determinista.
 */

export interface GameplayConfig {
  /** `bgbrightness` (25 %). Brillo del fondo; `1 - brillo` es el alfa del rectángulo negro (`GameScene.applyBackground`). */
  backgroundBrightness: number;
  /** `keepBackgroundAspectRatio` (false): false escala por el ancho de pantalla, true por el alto. */
  keepBackgroundAspectRatio: boolean;
  /** `noChangeDimInBreaks` (false): si es false, el fondo se aclara durante los descansos (`BreakAnimator`). */
  noChangeDimInBreaks: boolean;
  /** `dimHitObjects` (true): objetos al 195/255 de brillo hasta 400 ms antes del hit (`GameplayHitCircle/GameplaySlider`). */
  dimHitObjects: boolean;
  /** `particles` (false): estela del cursor (`CursorEntity` solo crea `CursorTrail` si `Config.isUseParticles()`). */
  useParticles: boolean;
  /** `cursorSize` (50 → 0,5); la escala base del cursor es `cursorSize · 2` (`CursorSprite.baseSize`). */
  cursorSize: number;
  /** `snakingInSliders` (true). */
  snakingInSliders: boolean;
  /** `snakingOutSliders` (true). */
  snakingOutSliders: boolean;
  /** `showfirstapproachcircle` (false). */
  showFirstApproachCircle: boolean;
  /** `animateFollowCircle` (true). */
  animateFollowCircle: boolean;
  /** `animateReverseArrows` (true). */
  animateReverseArrows: boolean;
  /** `animateComboText` (true). */
  animateComboText: boolean;
  /** Estilo de animación: danser-go (por defecto) o el cliente osu!droid. */
  animationStyle: 'danser' | 'droid';
  /** Cursor: el propio de danser, el de la skin dibujado como danser, o el de osu!droid. */
  cursorStyle: 'danser' | 'skin' | 'droid';
  /** Cuerpo de slider: danser o skin/mapa. 'video' dibuja también círculos, bola y flechas como la grabación de referencia. */
  sliderStyle: 'danser' | 'skin' | 'video';
  colorStyle: 'rainbow' | 'skin';
  /** Diseño de la barra de vida: recursos de la skin o versión clean. */
  healthBarStyle: 'skin' | 'minimal';
  /** Barra de vida del overlay cpol. */
  cpolHpStyle: 'panels' | 'arms';
  /** Color del overlay cpol: 'original', 'auto' (según el fondo) o un hexadecimal. */
  cpolColor: string;
  danserCursorSize: number;
  /** Escala visual de los círculos y sliders del campo. */
  hitCircleScale: number;
  cursorTrailLength: number;
  cursorGlow: boolean;
  cursorRainbow: boolean;
  cursorHue: number;
  cursorExpand: boolean;
  /** Curva el recorrido del cursor entre fotogramas del replay (solo dibujo). */
  /** 'danser': intro, atenuado, parallax y fundido final de danser. 'droid': el de osu!droid. */
  sceneStyle: 'danser' | 'droid';
  /** Atenuado del fondo durante el juego en la escena de danser (Dim.Normal). */
  danserDim: number;
  cursorSmoothing: boolean;
  /** Segundos que dura la pantalla de resultados con la escena de danser (`ResultsScreenTime`); 0 = sin ella. */
  resultsTime: number;
  /** Muestra la pantalla de resultados al final del vídeo. */
  showResults: boolean;
  /** Mantiene fondo, HUD y cursor visibles al terminar la play. */
  fadeOutAtEnd: boolean;
  /** Motion blur ligero en la estela corta del cursor (las largas no lo necesitan). */
  cursorTrailBlur: boolean;
  /** Opciones de vídeo con los nombres de o!rdr cuando existen. */
  showScore: boolean;
  showHPBar: boolean;
  showComboCounter: boolean;
  showPPCounter: boolean;
  showHitErrorMeter: boolean;
  showUnstableRate: boolean;
  showProgressBar: boolean;
  drawComboNumbers: boolean;
  cursorTrail: boolean;
  /** `ForceLongTrail` de danser: estela continua aunque la skin no tenga `cursormiddle`. */
  cursorLongTrail: boolean;
  bgParallax: boolean;
  useSkinHitsounds: boolean;
  showMods: boolean;
  showMapStats: boolean;
  showHitCounter: boolean;
  showNps: boolean;
  showBpm: boolean;
  showTps: boolean;
  showColorMeter: boolean;
  showDpp: boolean;
  showKeyOverlay: boolean;
  skipIntro: boolean;
  /** Aleja el campo si el replay toca fuera de la pantalla 16:9. */
  fitFingers: boolean;
  cursorScale: number;
  introDim: number;
  breakDim: number;
  globalVolume: number;
  musicVolume: number;
  hitsoundVolume: number;
  /** Section-pass / Section-fail en los descansos. */
  showSectionResult: boolean;
  followPoints: boolean;
  /** Extras opcionales, desactivados por defecto. */
  leaderboard: boolean;
  /** Métrica usada para ordenar la tabla del mapa. */
  leaderboardMetric: 'score' | 'dpp';
  /** `panels`: tarjetas como los paneles de la vida cpol; `cards`: las filas anteriores; `danser`: el marcador de danser-go. */
  leaderboardStyle: 'panels' | 'cards' | 'danser';
  /** Lado del marcador; `auto`: el habitual de cada estilo, apartándose de los dedos. */
  leaderboardSide: 'auto' | 'left' | 'right';
  /** Flechas de aviso de danser antes de que vuelva el juego. */
  warningArrows: boolean;
  strainGraph: boolean;
  aimError: boolean;
  ripples: boolean;
  beatPulse: boolean;
  logo: boolean;
  epilepsyWarning: boolean;
  /** `LeadInTime` y `LeadInHold` de danser, en segundos. */
  leadInTime: number;
  leadInHold: number;
  rivals: string;
  backgroundVideo: boolean;
  sliderMerge: boolean;
  storyboard: boolean;
  /** `bursts` (true). */
  burstEffects: boolean;
  /** `hitlighting` (false). */
  hitLighting: boolean;
  /** `comboburst` (false). */
  comboBurst: boolean;
  /** `shakeIntensity` (100 → 1). */
  shakeIntensity: number;
  /** `enableStoryboard` (false): `Config.loadConfig` lo lee con `false` por defecto. */
  enableStoryboard: boolean;
  /** `enableVideo` (false). */
  enableVideo: boolean;
  /** `displayPlayfieldBorder` (false). */
  displayPlayfieldBorder: boolean;
  /** `playfieldSize` (100 → 1). */
  playfieldSize: number;
  /** `displayScoreStatistics` (true en el XML; no cambia el vídeo, solo la pantalla de resultados). */
  displayScoreStatistics: boolean;
  /** `hideInGameUI` (false). */
  hideInGameUI: boolean;
  /** `removeSliderLock` (false). */
  removeSliderLock: boolean;
  /** Overlay del video: tarjeta del mapa, barra superior, panel inferior y franja final. */
  videoOverlay: boolean;
  /** Tarjetas del jugador y del mapa antes de jugar. */
  cpolIntro: boolean;
  /** Resultados del estilo cpol al final; sustituye a la pantalla de resultados. */
  cpolOutro: boolean;
  /** Elementos del HUD movidos, en JSON (ver `hudPositions.ts`); '' = donde los pone la skin. */
  hudPositions: string;
  /** `spinnerstyle` de osu!droid: 1 moderno, 0 clásico. -1 = automático según la skin. */
  spinnerStyle: number;
}

export const OFFICIAL_GAMEPLAY_DEFAULTS: Readonly<GameplayConfig> = Object.freeze({
  backgroundBrightness: 0.25,
  keepBackgroundAspectRatio: false,
  noChangeDimInBreaks: false,
  dimHitObjects: true,
  useParticles: false,
  cursorSize: 0.5,
  animationStyle: 'danser',
  cursorStyle: 'danser',
  sliderStyle: 'skin',
  colorStyle: 'skin',
  healthBarStyle: 'skin',
  cpolHpStyle: 'arms',
  cpolColor: 'original',
  danserCursorSize: 12,
  hitCircleScale: 0.9,
  cursorTrailLength: 1,
  cursorGlow: true,
  cursorRainbow: false,
  cursorHue: 60,
  cursorExpand: false,
  sceneStyle: 'danser',
  danserDim: 0.95,
  cursorSmoothing: true,
  resultsTime: 5,
  showResults: true,
  fadeOutAtEnd: true,
  cursorTrailBlur: false,
  showScore: true,
  showHPBar: true,
  showComboCounter: true,
  showPPCounter: true,
  showHitErrorMeter: true,
  showUnstableRate: true,
  showProgressBar: true,
  drawComboNumbers: true,
  cursorTrail: true,
  cursorLongTrail: true,
  bgParallax: true,
  useSkinHitsounds: true,
  showMods: false,
  showMapStats: true,
  showHitCounter: false,
  showNps: false,
  showBpm: false,
  showTps: false,
  showColorMeter: false,
  showDpp: false,
  showKeyOverlay: false,
  skipIntro: false,
  fitFingers: true,
  cursorScale: 1,
  introDim: 0,
  breakDim: 0.5,
  globalVolume: 100,
  musicVolume: 100,
  hitsoundVolume: 100,
  showSectionResult: true,
  followPoints: true,
  leaderboard: true,
  leaderboardMetric: 'score',
  leaderboardStyle: 'panels',
  leaderboardSide: 'auto',
  warningArrows: true,
  strainGraph: false,
  aimError: false,
  ripples: false,
  beatPulse: false,
  logo: true,
  epilepsyWarning: true,
  leadInTime: 0,
  leadInHold: 2,
  rivals: '',
  backgroundVideo: false,
  sliderMerge: false,
  storyboard: false,
  snakingInSliders: true,
  snakingOutSliders: true,
  showFirstApproachCircle: false,
  animateFollowCircle: true,
  animateReverseArrows: true,
  animateComboText: true,
  burstEffects: true,
  hitLighting: false,
  comboBurst: false,
  shakeIntensity: 1,
  enableStoryboard: false,
  enableVideo: false,
  displayPlayfieldBorder: false,
  playfieldSize: 1,
  displayScoreStatistics: true,
  hideInGameUI: false,
  removeSliderLock: false,
  spinnerStyle: -1,
  hudPositions: '',
  videoOverlay: false,
  cpolIntro: false,
  cpolOutro: false,
});

/** Devuelve los ajustes por defecto del cliente con las sobrescrituras indicadas (para pruebas o ajustes futuros). */
export function gameplayConfig(overrides: Partial<GameplayConfig> = {}): GameplayConfig {
  return { ...OFFICIAL_GAMEPLAY_DEFAULTS, ...overrides };
}

/** `HitWindow.MISS_WINDOW` (ms). */
export const MISS_WINDOW_MS = 400;
/** `colorDim = 195f / 255f` (`GameplayHitCircle`/`GameplaySlider`; el cliente cita `DrawableOsuHitObject` de osu!lazer). */
export const HIT_OBJECT_DIM = 195 / 255;
/** Duración (ms) del paso de la dim al color completo: `colorTo(1, 1, 1, 0.1f)`. */
export const HIT_OBJECT_UNDIM_MS = 100;

/**
 * Factor de color (0..1, igual en R, G y B) de un objeto con `dimHitObjects`: `195/255` hasta `hitTime − 400 ms` y
 * entonces lineal hasta 1 en 100 ms (`applyDim` en `GameplaySlider`, mismo bloque en `GameplayHitCircle`).
 */
export function hitObjectDimFactor(t: number, hitTime: number, cfg: GameplayConfig = OFFICIAL_GAMEPLAY_DEFAULTS): number {
  if (!cfg.dimHitObjects) return 1;
  const start = hitTime - MISS_WINDOW_MS;
  if (t <= start) return HIT_OBJECT_DIM;
  if (t >= start + HIT_OBJECT_UNDIM_MS) return 1;
  return HIT_OBJECT_DIM + (1 - HIT_OBJECT_DIM) * ((t - start) / HIT_OBJECT_UNDIM_MS);
}

/** Convierte un factor 0..1 en el color `0xRRGGBB` gris que se usa como `tint`. */
export function grayTint(factor: number): number {
  const v = Math.max(0, Math.min(255, Math.round(factor * 255)));
  return (v << 16) | (v << 8) | v;
}

/**
 * Tamaño y posición del fondo (`GameScene.applyBackground`): escala uniforme por el ancho de pantalla (por el alto con
 * `keepBackgroundAspectRatio`) y centrado. No recorta ni rellena: una imagen más ancha que 16:9 deja bandas.
 */
export function backgroundLayout(
  texW: number,
  texH: number,
  viewW: number,
  viewH: number,
  cfg: GameplayConfig = OFFICIAL_GAMEPLAY_DEFAULTS,
): { scale: number; x: number; y: number } {
  const scale = cfg.keepBackgroundAspectRatio ? viewH / texH : viewW / texW;
  return { scale, x: (viewW - texW * scale) / 2, y: (viewH - texH * scale) / 2 };
}

/**
 * Brillo del fondo en el instante `t` (ms de beatmap). Reproduce `BreakAnimator`: en un descanso de más de 1 s el
 * rectángulo de dim pasa de alfa `1 − brillo` a 0 en 0,5 s, se mantiene, y vuelve a `1 − brillo` durante los últimos
 * 0,5 s (`setBgFade`). Con `noChangeDimInBreaks` el brillo no cambia.
 */
export function backgroundBrightnessAt(
  t: number,
  breaks: readonly { start: number; end: number }[],
  cfg: GameplayConfig = OFFICIAL_GAMEPLAY_DEFAULTS,
): number {
  const base = cfg.backgroundBrightness;
  if (cfg.noChangeDimInBreaks) return base;
  for (const b of breaks) {
    if (t < b.start || t >= b.end) continue;
    const length = (b.end - b.start) / 1000;
    if (length <= 1) return base;
    const time = (t - b.start) / 1000;
    let percent: number;
    if (time < 0.5) percent = time * 2;
    else if (length - time < 0.5) percent = (length - time) * 2;
    else percent = 1;
    // Rectángulo negro de alfa (1 − brillo)·(1 − percent) sobre la imagen: brillo efectivo = 1 − ese alfa.
    return 1 - (1 - base) * (1 - percent);
  }
  return base;
}

/** Duración (ms) de cada tramo del pulso de clic: `clickAnimationTime = 0.25f` (`CursorSprite`). */
export const CURSOR_CLICK_MS = 250;
/** Factor máximo del pulso: `baseSize * 1.25f`. */
export const CURSOR_CLICK_SCALE = 1.25;

/**
 * Escala del cursor respecto a su tamaño base. En un replay, `GameScene` llama a `CursorSprite.handleClick()` solo en
 * el fotograma del `DOWN` (`cursor.getLatestDownEvent()`), que crece a 1,25× en 0,25 s y vuelve a 1× en otros 0,25 s,
 * aunque el dedo siga apoyado. `msSincePress` es el tiempo desde ese `DOWN` (null si nunca hubo uno).
 */
export function cursorPulseScale(msSincePress: number | null): number {
  if (msSincePress === null || msSincePress < 0 || msSincePress >= 2 * CURSOR_CLICK_MS) return 1;
  const k = msSincePress < CURSOR_CLICK_MS ? msSincePress / CURSOR_CLICK_MS : 2 - msSincePress / CURSOR_CLICK_MS;
  return 1 + (CURSOR_CLICK_SCALE - 1) * k;
}

/** Segundos de pantalla de resultados según las opciones (0 = sin ella). */
export const resultsSecondsOf = (cfg: Pick<GameplayConfig, 'showResults' | 'resultsTime' | 'cpolOutro'>): number =>
  (cfg.cpolOutro ? Math.max(OUTRO_SECONDS, cfg.showResults ? cfg.resultsTime : 0) : cfg.showResults ? cfg.resultsTime : 0);
