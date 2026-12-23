import type { DroidSkinConfig } from './skin';

/** Radio del objeto en unidades de pieza de osu!droid (OBJECT_RADIUS). */
export const OBJECT_RADIUS = 64;

export interface SliderBodyLayer {
  /** Ancho completo del trazo, en unidades del campo (osu!pixels). */
  width: number;
  /** Color de la capa, sin mezclar con las demás. */
  color: number;
  /** Opacidad de la capa sobre el fondo. */
  alpha: number;
}

/** Mezcla `top` sobre `bottom` con opacidad `alpha` (componente a componente, 0xRRGGBB). */
export function mixColor(top: number, bottom: number, alpha: number): number {
  const a = Math.max(0, Math.min(1, alpha));
  const ch = (shift: number): number => Math.round(((top >> shift) & 255) * a + ((bottom >> shift) & 255) * (1 - a));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/**
 * Capas del cuerpo de un slider, de fuera adentro, como SliderBody de osu!droid.
 * Los anchos de skin.json son semianchos en unidades de pieza (radio = 64).
 *
 * El cliente dibuja hint → cuerpo → borde con prueba de profundidad: cada píxel lo pinta
 * UNA sola capa, así que el cuerpo translúcido se mezcla con el fondo y nunca con el borde.
 */
export function sliderBodyLayers(
  cfg: DroidSkinConfig,
  r: number,
  pixelLength: number,
  comboColor: number,
  borderColor: number,
): SliderBodyLayer[] {
  const unit = r / OBJECT_RADIUS;
  const halfBody = Math.max(0, cfg.sliderBodyWidth) * unit;
  const halfBorder = Math.min(Math.max(0, cfg.sliderBorderWidth) * unit, halfBody);
  const halfPlayable = halfBody - halfBorder;
  const halfHint = Math.min(Math.max(0, cfg.sliderHintWidth) * unit, halfPlayable);
  const bodyColor = cfg.sliderFollowComboColor ? comboColor : (cfg.sliderBodyColor ?? comboColor);
  const layers: SliderBodyLayer[] = [];
  if (halfBody > 0) layers.push({ width: halfBody * 2, color: borderColor, alpha: 1 });
  if (halfPlayable > 0) layers.push({ width: halfPlayable * 2, color: bodyColor, alpha: cfg.sliderBodyBaseAlpha });
  if (cfg.sliderHintEnable && pixelLength > cfg.sliderHintShowMinLength && halfHint > 0) {
    layers.push({ width: halfHint * 2, color: cfg.sliderHintColor ?? bodyColor, alpha: cfg.sliderHintAlpha });
  }
  return layers;
}

/** Color del borde: .osu → skin.json (si lo define, lo sustituye) → blanco (BeatmapSkinManager). */
export function sliderBorderColorFor(cfg: DroidSkinConfig | null, beatmapBorder: number | null): number {
  return cfg?.sliderBorderColor ?? beatmapBorder ?? 0xffffff;
}

export interface SliderPathPoint {
  x: number;
  y: number;
}

export type SliderBodyPrimitive = {
  kind: 'triangle';
  points: [number, number, number, number, number, number];
};

const MAX_CAP_RESOLUTION = 24;
const HALF_PI = Math.PI / 2;
const PI = Math.PI;

/**
 * Construye la misma malla de `DrawLinePath` de osu!droid: cuatro triángulos
 * por segmento y abanicos triangulares para caps y uniones.
 *
 * Mantener todos los triángulos de una capa dentro de una misma textura evita
 * que los píxeles compartidos por segmentos/caps acumulen alfa al desvanecer.
 */
export function sliderBodyGeometry(
  source: readonly SliderPathPoint[],
  fullWidth: number,
  mergeDistance = 0.01,
): SliderBodyPrimitive[] {
  const radius = Math.max(0, fullWidth) / 2;
  if (radius <= 0 || source.length === 0) return [];

  // SliderBody.fitToCachedPath: descarta puntos casi repetidos, pero conserva
  // siempre el último punto recibido para no acortar el extremo del slider.
  const points: SliderPathPoint[] = [];
  const mergeSq = Math.max(0, mergeDistance) ** 2;
  for (let i = 0; i < source.length; i++) {
    const point = source[i]!;
    const previous = points[points.length - 1];
    if (!previous || i === source.length - 1 ||
      (point.x - previous.x) ** 2 + (point.y - previous.y) ** 2 > mergeSq) {
      points.push({ x: point.x, y: point.y });
    }
  }

  const result: SliderBodyPrimitive[] = [];
  const triangle = (a: SliderPathPoint, b: SliderPathPoint, c: SliderPathPoint): void => {
    result.push({
      kind: 'triangle',
      points: [a.x, a.y, b.x, b.y, c.x, c.y],
    });
  };

  // DrawLinePath.addLineCap(): semicircle fan, split into at most 24 wedges.
  const addCap = (origin: SliderPathPoint, initialAngle: number, angleDelta: number): void => {
    const direction = Math.sign(angleDelta);
    let angle = initialAngle;
    if (direction < 0) angle += PI;

    let current: SliderPathPoint = {
      x: origin.x + Math.cos(angle) * radius,
      y: origin.y + Math.sin(angle) * radius,
    };
    const step = PI / MAX_CAP_RESOLUTION;
    const steps = Math.ceil(Math.abs(angleDelta) / step);
    for (let i = 1; i <= steps; i++) {
      // DrawLinePath avanza siempre un paso completo; el último puede pasar
      // ligeramente el ángulo de unión, igual que la malla nativa.
      const nextAngle = angle + direction * Math.min(i * step, Math.abs(angleDelta));
      const next: SliderPathPoint = {
        x: origin.x + Math.cos(nextAngle) * radius,
        y: origin.y + Math.sin(nextAngle) * radius,
      };
      triangle(origin, current, next);
      current = next;
    }
  };

  // DrawLinePath.addLineQuads(): the rectangular segment split into four
  // triangles, with its centerline as the shared diagonal boundary.
  const addSegment = (start: SliderPathPoint, end: SliderPathPoint): void => {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = Math.hypot(dx, dy);
    if (length <= 1e-9) return;
    const nx = (-dy / length) * radius;
    const ny = (dx / length) * radius;
    const startLeft = { x: start.x + nx, y: start.y + ny };
    const startRight = { x: start.x - nx, y: start.y - ny };
    const endLeft = { x: end.x + nx, y: end.y + ny };
    const endRight = { x: end.x - nx, y: end.y - ny };
    triangle(start, end, endLeft);
    triangle(start, endLeft, startLeft);
    triangle(start, endRight, end);
    triangle(start, startRight, endRight);
  };

  if (points.length === 1) {
    // Dos semicírculos opuestos forman el disco de un slider de longitud cero.
    addCap(points[0]!, PI, PI);
    addCap(points[0]!, 0, PI);
    return result;
  }

  const angles: number[] = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    angles.push(Math.atan2(b.y - a.y, b.x - a.x));
  }

  const firstAngle = angles[0]!;
  addCap(points[0]!, firstAngle + HALF_PI, PI);
  addSegment(points[0]!, points[1]!);

  for (let i = 1; i < points.length - 1; i++) {
    const previousAngle = angles[i - 1]!;
    const nextAngle = angles[i]!;
    addCap(points[i]!, previousAngle - HALF_PI, nextAngle - previousAngle);
    addSegment(points[i]!, points[i + 1]!);
  }

  const lastAngle = angles[angles.length - 1]!;
  addCap(points[points.length - 1]!, lastAngle - HALF_PI, PI);
  return result;
}

/** Cuerpo por defecto de danser (slidercolor.fsh + settings/objects.go): sombra, borde blanco y degradado. */
export function danserSliderLayers(radius: number, color: number): ReturnType<typeof sliderBodyLayers> {
  const borderStart = 34 / 512;
  const borderEnd = borderStart + 65 / 512;
  const steps = 8;
  const darken = (divisor: number): number => [16, 8, 0].reduce((v, shift) => (v << 8) | Math.round(((color >> shift) & 255) / divisor), 0);
  return [
    { width: radius * 2, color: 0x000000, alpha: 0.25 },
    { width: radius * 2 * (1 - borderStart), color: 0xffffff, alpha: 1 },
    ...Array.from({ length: steps }, (_, i) => ({
      width: radius * 2 * (1 - borderEnd) * (1 - i / steps),
      color: darken(1.05 + (0.45 * i) / (steps - 1)),
      alpha: 0.8,
    })),
  ];
}
