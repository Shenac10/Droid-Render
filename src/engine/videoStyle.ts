/**
 * Cuerpo de slider «std pc» (como el de osu!stable), medido sobre una grabación de referencia. Solo el cuerpo:
 * cabeza, bola, flechas y follow circle siguen siendo los de la skin.
 */
import { mixColor, type SliderBodyLayer } from './sliderBody';

/** Los colores de combo del video son casi blancos: 85 % de blanco sobre el color del mapa. */
export const videoTint = (color: number): number => mixColor(0xffffff, color, 0.85);

const BODY_RADIUS = 0.97;
const BODY_BORDER = 0.09;
const BODY_ALPHA = 0.7;
const BODY_GLOW = 40;
const BODY_STEPS = 12;

/** Borde fino claro e interior oscuro translúcido con un brillo suave hacia el centro. */
export function videoSliderLayers(r: number, color: number): SliderBodyLayer[] {
  const inner = r * (BODY_RADIUS - BODY_BORDER);
  return [
    { width: r * BODY_RADIUS * 2, color: videoTint(color), alpha: 1 },
    ...Array.from({ length: BODY_STEPS }, (_, i) => {
      const distance = 1 - (i + 0.5) / BODY_STEPS;
      const gray = Math.round((BODY_GLOW * (1 - distance ** 1.6)) / BODY_ALPHA);
      return { width: inner * 2 * (1 - i / BODY_STEPS), color: gray * 0x010101, alpha: BODY_ALPHA };
    }),
  ];
}
