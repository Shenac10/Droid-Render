/**
 * Cuerpo de slider «std pc» (como el de osu!stable), medido sobre una grabación de referencia. Solo el cuerpo:
 * cabeza, bola, flechas y follow circle siguen siendo los de la skin.
 */
import { mixColor, type SliderBodyLayer } from './sliderBody';
import type { DroidSkinConfig } from './skin';

type BodyConfig = Pick<DroidSkinConfig, 'sliderFollowComboColor' | 'sliderBodyColor' | 'sliderBorderColor' | 'sliderBodyBaseAlpha'>;
const DEFAULT_BODY: BodyConfig = { sliderFollowComboColor: true, sliderBodyColor: null, sliderBorderColor: null, sliderBodyBaseAlpha: 0.7 };

/** Los colores de combo del video son casi blancos: 85 % de blanco sobre el color del mapa. */
export const videoTint = (color: number): number => mixColor(0xffffff, color, 0.85);

const BODY_RADIUS = 0.97;
const BODY_BORDER = 0.09;
const BODY_STEPS = 12;

/**
 * Borde fino e interior translúcido con brillo suave hacia el centro. Los colores siguen a SliderBody de osu!droid:
 * cuerpo = combo o `sliderBodyColor`, borde = `sliderBorderColor` si la skin lo define, opacidad `sliderBodyBaseAlpha`.
 */
export function videoSliderLayers(
  r: number,
  color: number,
  cfg: BodyConfig = DEFAULT_BODY,
): SliderBodyLayer[] {
  const inner = r * (BODY_RADIUS - BODY_BORDER);
  const body = cfg.sliderFollowComboColor ? color : (cfg.sliderBodyColor ?? color);
  return [
    { width: r * BODY_RADIUS * 2, color: cfg.sliderBorderColor ?? videoTint(color), alpha: 1 },
    ...Array.from({ length: BODY_STEPS }, (_, i) => {
      // De fuera adentro: del color oscurecido al color casi puro.
      const shade = mixColor(body, 0x000000, 0.4 + (0.55 * i) / (BODY_STEPS - 1));
      return { width: inner * 2 * (1 - i / BODY_STEPS), color: shade, alpha: cfg.sliderBodyBaseAlpha };
    }),
  ];
}
