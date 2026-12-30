/** Posiciones libres del HUD: desplazamiento y escala de cada elemento respecto a donde lo pone la skin. */
import { Container } from 'pixi.js';

export interface HudMove { x: number; y: number; scale: number; alpha?: number }
export type HudMoves = Record<string, HudMove>;

export const HUD_ELEMENTS = {
  health: 'Barra de vida', score: 'Puntuación', accuracy: 'Precisión', combo: 'Combo', pp: 'PP', errorMeter: 'Barra de error',
  colorMeter: 'Error de colores', progress: 'Progreso', ur: 'UR', offset: 'Avg offset', nps: 'Notas/s', bpm: 'BPM', tps: 'Toques/s',
  hitCounter: '100/50/miss', keys: 'Dedos', mods: 'Mods', board: 'Marcador', dpp: 'dpp', aim: 'Aim error', strain: 'Strain',
  ovHp: 'Vida (cpol)', ovPlayer: 'Jugador y ranking (cpol)', ovStars: 'Estrellas (cpol)', ovBpm: 'BPM (cpol)', ovScore: 'Puntuación (cpol)',
  ovAcc: 'Precisión y grado (cpol)', ovCombo: 'Combo (cpol)', ovPp: 'PP (cpol)', ovCounts: 'UR y conteos (cpol)', graph: 'Gráfica', presses: 'Toques',
} as const;
export type HudElement = keyof typeof HUD_ELEMENTS;

const num = (v: unknown, min: number, max: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;

export function parseMoves(text: string): HudMoves {
  const out: HudMoves = {};
  let raw: unknown;
  try { raw = JSON.parse(text || '{}'); } catch { return out; }
  if (!raw || typeof raw !== 'object') return out;
  for (const id of Object.keys(HUD_ELEMENTS)) {
    const m = (raw as Record<string, unknown>)[id];
    if (!Array.isArray(m)) continue;
    out[id] = { x: num(m[0], -1280, 1280, 0), y: num(m[1], -720, 720, 0), scale: num(m[2], 0.25, 4, 1) };
    const alpha = num(m[3], 0, 1, 1);
    if (alpha !== 1) out[id]!.alpha = alpha;
  }
  return out;
}

/** `{"combo":[x,y,escala,opacidad]}` (la opacidad solo si no es 1; 0 = oculto); lo que está en su sitio no se guarda. */
export function formatMoves(moves: HudMoves): string {
  const entries = Object.entries(moves).filter(([, m]) => m.x || m.y || m.scale !== 1 || (m.alpha ?? 1) !== 1)
    .map(([id, m]) => {
      const out = [Math.round(m.x), Math.round(m.y), Math.round(m.scale * 100) / 100];
      if ((m.alpha ?? 1) !== 1) out.push(Math.round(m.alpha! * 100) / 100);
      return [id, out];
    });
  return entries.length ? JSON.stringify(Object.fromEntries(entries)) : '';
}

/**
 * Desplaza y escala un grupo sin tocar cómo se coloca su contenido. El punto fijo de la escala es el borde más
 * cercano de la pantalla, para que los textos que cambian de ancho no tiemblen.
 */
export function applyMove(group: Container, move: HudMove | undefined): void {
  group.alpha = move?.alpha ?? 1;
  group.pivot.set(0, 0);
  group.position.set(move?.x ?? 0, move?.y ?? 0);
  group.scale.set(move?.scale ?? 1);
  if (!move || move.scale === 1) return;
  const b = group.getLocalBounds();
  const edge = (min: number, size: number, screen: number): number =>
    min + size / 2 < screen / 3 ? min : min + size / 2 > (screen * 2) / 3 ? min + size : min + size / 2;
  const px = edge(b.x, b.width, 1280), py = edge(b.y, b.height, 720);
  group.pivot.set(px, py);
  group.position.set(px + move.x, py + move.y);
}

/** Cuánto hay que correr un rectángulo para que quepa en el lienzo (si no cabe, se pega arriba a la izquierda). */
export function keepInside(b: { x: number; y: number; width: number; height: number }, w = 1280, h = 720): { x: number; y: number } {
  const axis = (min: number, size: number, screen: number): number => (min < 0 || size > screen ? -min : min + size > screen ? screen - min - size : 0);
  return { x: axis(b.x, b.width, w), y: axis(b.y, b.height, h) };
}
