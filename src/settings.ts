/** Opciones del panel: subconjunto personalizable de GameplayConfig, guardado en el navegador. */
import { gameplayConfig, type GameplayConfig } from './engine/gameplayConfig';

export const OPTION_KEYS = [
  'animationStyle', 'cursorStyle', 'sliderStyle', 'colorStyle', 'healthBarStyle', 'cpolHpStyle', 'cpolColor', 'danserCursorSize', 'hitCircleScale', 'cursorTrailLength', 'cursorGlow',
  'cursorRainbow', 'cursorHue', 'cursorExpand', 'cursorSmoothing', 'sceneStyle', 'danserDim', 'resultsTime', 'showResults', 'fadeOutAtEnd', 'cursorTrailBlur', 'snakingInSliders', 'snakingOutSliders', 'followPoints', 'leaderboard', 'leaderboardMetric', 'leaderboardStyle', 'leaderboardSide', 'warningArrows', 'strainGraph', 'aimError', 'ripples', 'beatPulse', 'logo', 'epilepsyWarning', 'leadInTime', 'leadInHold', 'rivals', 'backgroundVideo', 'sliderMerge', 'storyboard', 'burstEffects',
  'backgroundBrightness',
  'showScore', 'showHPBar', 'showComboCounter', 'showPPCounter', 'showHitErrorMeter', 'showUnstableRate', 'showProgressBar', 'drawComboNumbers', 'cursorTrail', 'cursorLongTrail', 'bgParallax', 'useSkinHitsounds', 'showMods', 'showMapStats', 'showHitCounter', 'showNps', 'showBpm', 'showTps', 'showColorMeter', 'showDpp', 'showKeyOverlay', 'skipIntro', 'cursorScale', 'introDim', 'breakDim', 'globalVolume', 'musicVolume', 'hitsoundVolume', 'useParticles', 'displayPlayfieldBorder', 'showSectionResult', 'spinnerStyle', 'fitFingers', 'hudPositions', 'videoOverlay', 'cpolIntro', 'cpolOutro',
] as const satisfies readonly (keyof GameplayConfig)[];
export type RenderOptions = Partial<Pick<GameplayConfig, (typeof OPTION_KEYS)[number]>>;

export const PRESETS: Record<'skin' | 'danser' | 'droid' | 'video', RenderOptions> = {
  skin: {}, // predeterminado: tu skin intacta, con animaciones y cursor de danser
  danser: { sliderStyle: 'danser', colorStyle: 'rainbow', leaderboardStyle: 'danser' },
  video: { sliderStyle: 'video', cursorStyle: 'droid', leaderboard: true, leaderboardMetric: 'dpp', showDpp: true, videoOverlay: true, cpolIntro: true, cpolOutro: true, showMods: true, logo: false, epilepsyWarning: false, showResults: false, warningArrows: false },
  droid: { sceneStyle: 'droid', animationStyle: 'droid', cursorStyle: 'droid', followPoints: false },
};

const STORAGE_KEY = 'droidrender:options';

/** Límites de las opciones numéricas (las del worker llegan desde la base de datos). */
const RANGES: Partial<Record<keyof GameplayConfig, readonly [number, number]>> = {
  danserCursorSize: [4, 30], hitCircleScale: [0.6, 1.2], cursorTrailLength: [0.25, 3], cursorHue: [0, 360], danserDim: [0, 1], resultsTime: [0, 60],
  backgroundBrightness: [0, 1], cursorScale: [0.5, 2], introDim: [0, 1], breakDim: [0, 1], leadInTime: [0, 10], leadInHold: [0, 10],
  spinnerStyle: [-1, 1], globalVolume: [0, 100], musicVolume: [0, 100], hitsoundVolume: [0, 100],
};

/** Descarta claves desconocidas y valores de tipo distinto al predeterminado. */
export function sanitizeOptions(raw: unknown): RenderOptions {
  const out: Record<string, unknown> = {};
  const defaults = gameplayConfig();
  if (raw && typeof raw === 'object') {
    for (const key of OPTION_KEYS) {
      const value = (raw as Record<string, unknown>)[key];
      if (typeof value === typeof defaults[key] && (typeof value !== 'number' || Number.isFinite(value))) {
        const range = RANGES[key];
        out[key] = range ? Math.min(range[1], Math.max(range[0], value as number)) : value;
      }
    }
  }
  return out as RenderOptions;
}

export function setupOptionsPanel(panel: HTMLElement, apply: (options: RenderOptions) => void): () => RenderOptions {
  let options: RenderOptions = {};
  try { options = sanitizeOptions(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')); } catch { /* sin almacenamiento */ }
  const controls = [...panel.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-option]')];
  const show = (): void => {
    const cfg = gameplayConfig(options);
    for (const control of controls) {
      const value = cfg[control.dataset.option as keyof RenderOptions];
      if (control instanceof HTMLInputElement && control.type === 'checkbox') control.checked = value === true;
      else control.value = String(value);
    }
  };
  const commit = (): void => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(options)); } catch { /* sin almacenamiento */ }
    apply(options);
  };
  for (const control of controls) {
    control.addEventListener('input', () => {
      const key = control.dataset.option as keyof RenderOptions;
      const value = control instanceof HTMLInputElement && control.type === 'checkbox' ? control.checked
        : typeof gameplayConfig()[key] === 'number' ? Number(control.value) : control.value;
      options = sanitizeOptions({ ...options, [key]: value });
      commit();
    });
  }
  for (const button of panel.querySelectorAll<HTMLButtonElement>('[data-preset]')) {
    button.addEventListener('click', () => {
      const { hudPositions } = options; // los estilos no deshacen lo movido
      options = sanitizeOptions({ ...PRESETS[button.dataset.preset as keyof typeof PRESETS], hudPositions });
      show();
      commit();
    });
  }
  show();
  commit();
  return () => options;
}
