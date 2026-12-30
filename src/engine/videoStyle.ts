/**
 * Estilo «como el video»: piezas y sliders medidos sobre una grabación de referencia
 * (762×428, radio del objeto ≈ 42 px). Las proporciones son relativas a ese radio.
 * No usa texturas de la skin.
 */
import { Container, Graphics, Text } from 'pixi.js';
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

/** Círculo: relleno gris translúcido y anillo grueso. */
export function videoDisc(color: number, r: number): Graphics {
  const g = new Graphics();
  g.circle(0, 0, r * 0.86).fill({ color: videoTint(color), alpha: 0.35 });
  g.circle(0, 0, r * 0.925).stroke({ width: r * 0.15, color: videoTint(color), alpha: 0.95 });
  return g;
}

/** Bola del slider: el mismo círculo, algo menor y con anillo blanco. */
export function videoBall(r: number): Graphics {
  const g = new Graphics();
  g.circle(0, 0, r * 0.75).fill({ color: 0xffffff, alpha: 0.37 });
  g.circle(0, 0, r * 0.82).stroke({ width: r * 0.17, color: 0xffffff, alpha: 1 });
  return g;
}

/** Flecha de reversa: doble triángulo apuntando hacia +x. */
export function videoArrow(r: number): Graphics {
  const g = new Graphics();
  for (const x of [-0.42, -0.02]) {
    g.poly([x * r, -0.33 * r, (x + 0.44) * r, 0, x * r, 0.33 * r]).fill({ color: 0xffffff, alpha: 1 });
  }
  return g;
}

/** Número de combo fino y blanco. */
export function videoNumber(n: number, r: number): Container {
  const text = new Text({
    text: String(n),
    style: { fill: 0xffffff, fontSize: Math.round(r * 0.68), fontWeight: '500', fontFamily: 'Nunito, sans-serif' },
    resolution: 3,
  });
  text.anchor.set(0.5);
  text.label = 'comboNumber';
  return text;
}
