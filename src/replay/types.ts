/** Un muestreo del cursor. keys es una máscara de bits (cualquier bit activo = pulsando). */
export interface ReplayFrame {
  time: number;
  x: number;
  y: number;
  keys: number;
}

export interface Replay {
  frames: ReplayFrame[];
}

export interface CursorState {
  x: number;
  y: number;
  down: boolean;
}

/** Interpola linealmente el cursor entre frames. Los frames deben estar ordenados por tiempo. */
/** Huecos mayores (dedo quieto) no se curvan: se unen en línea recta. */
const SMOOTH_MAX_GAP_MS = 50;

interface Sample { time: number; x: number; y: number }

/** Pendiente monótona (media armónica): 0 si el eje cambia de sentido, así la curva nunca se pasa del punto grabado. */
const tangent = (before: number, after: number): number => (before * after > 0 ? (2 * before * after) / (before + after) : 0);

/**
 * Hermite monótona entre `a` y `b` usando los vecinos `p` y `n`. Pasa exactamente por los puntos del replay;
 * solo cambia el recorrido entre ellos. Es para dibujar el cursor, no para juzgar golpes.
 */
export function smoothPoint(p: Sample | null, a: Sample, b: Sample, n: Sample | null, t: number): { x: number; y: number } {
  const h = b.time - a.time;
  if (h <= 0) return { x: a.x, y: a.y };
  const u = Math.max(0, Math.min(1, (t - a.time) / h));
  if (h > SMOOTH_MAX_GAP_MS) return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
  const near = (from: Sample | null, to: Sample | null): boolean => !!from && !!to && to.time > from.time && to.time - from.time <= SMOOTH_MAX_GAP_MS;
  const axis = (k: 'x' | 'y'): number => {
    const d = (b[k] - a[k]) / h;
    const m0 = near(p, a) ? tangent((a[k] - p![k]) / (a.time - p!.time), d) : d;
    const m1 = near(b, n) ? tangent(d, (n![k] - b[k]) / (n!.time - b.time)) : d;
    const u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * a[k] + (u3 - 2 * u2 + u) * h * m0 + (-2 * u3 + 3 * u2) * b[k] + (u3 - u2) * h * m1;
  };
  return { x: axis('x'), y: axis('y') };
}

/** Último elemento de la lista ordenada que es <= t (búsqueda binaria), o -1. */
function lastIndexAtOrBefore<T>(list: readonly T[], t: number, time: (item: T) => number): number {
  let lo = 0, hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (time(list[mid]!) <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

export class CursorTrack {
  private presses: number[] | null = null;

  constructor(private readonly frames: ReplayFrame[]) {}

  get startTime(): number {
    return this.frames[0]?.time ?? 0;
  }

  get endTime(): number {
    return this.frames[this.frames.length - 1]?.time ?? 0;
  }

  /** Instante del último toque (paso de «sin tecla» a «con tecla») en o antes de `time`, o null si no hubo ninguno. */
  lastPressAt(time: number): number | null {
    this.presses ??= this.frames.filter((f, i) => f.keys !== 0 && (i === 0 || this.frames[i - 1]!.keys === 0)).map((f) => f.time);
    return this.presses[lastIndexAtOrBefore(this.presses, time, (v) => v)] ?? null;
  }

  private releases?: number[];

  /** Instante de la última vez que se soltaron las teclas en o antes de `time`. */
  lastReleaseAt(time: number): number | null {
    this.releases ??= this.frames.filter((f, i) => f.keys === 0 && i > 0 && this.frames[i - 1]!.keys !== 0).map((f) => f.time);
    return this.releases[lastIndexAtOrBefore(this.releases, time, (v) => v)] ?? null;
  }

  /** Como `cursorAt`, pero con el recorrido curvo entre fotogramas del replay. */
  smoothCursorAt(time: number): CursorState {
    const fr = this.frames;
    const i = lastIndexAtOrBefore(fr, time, (f) => f.time);
    if (i < 0 || i >= fr.length - 1) return this.cursorAt(time);
    return { ...smoothPoint(fr[i - 1] ?? null, fr[i]!, fr[i + 1]!, fr[i + 2] ?? null, time), down: fr[i]!.keys !== 0 };
  }

  cursorAt(time: number): CursorState {
    const fr = this.frames;
    if (fr.length === 0) return { x: 256, y: 192, down: false };
    const first = fr[0]!;
    const last = fr[fr.length - 1]!;
    if (time <= first.time) return { x: first.x, y: first.y, down: first.keys !== 0 };
    if (time >= last.time) return { x: last.x, y: last.y, down: last.keys !== 0 };

    let lo = 0;
    let hi = fr.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (fr[mid]!.time <= time) lo = mid;
      else hi = mid;
    }
    const a = fr[lo]!;
    const b = fr[hi]!;
    const span = b.time - a.time;
    const f = span > 0 ? (time - a.time) / span : 0;
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, down: a.keys !== 0 };
  }
}

export interface FingerEvent {
  time: number;
  type: 'down' | 'move' | 'up';
  x: number;
  y: number;
}

export interface FingerPos {
  id: number;
  x: number;
  y: number;
}

/**
 * Seguimiento por dedo, como en osu!droid: un dedo solo "existe" entre su `down` y su `up`.
 * Entre dos eventos de movimiento consecutivos se interpola linealmente.
 */
export class FingerTrack {
  private readonly fingers: FingerEvent[][];
  private readonly presses: number[][];

  constructor(pointers: FingerEvent[][]) {
    // Los tiempos pueden retroceder 1 ms: orden estable por tiempo.
    this.fingers = pointers.map((evs) => evs.map((e, i) => ({ e, i })).sort((a, b) => a.e.time - b.e.time || a.i - b.i).map((v) => v.e));
    this.presses = this.fingers.map((evs) => evs.filter((e) => e.type === 'down').map((e) => e.time));
  }

  /** Eventos de cada dedo, ordenados por tiempo. */
  get events(): readonly (readonly FingerEvent[])[] {
    return this.fingers;
  }

  get count(): number {
    return this.fingers.length;
  }

  /** Mayor distancia de un toque al centro del campo (256, 192), por eje. */
  reach(): { x: number; y: number } {
    let x = 0, y = 0;
    for (const events of this.fingers) {
      for (const e of events) {
        if (e.type === 'up') continue;
        x = Math.max(x, Math.abs(e.x - 256));
        y = Math.max(y, Math.abs(e.y - 192));
      }
    }
    return { x, y };
  }

  /** Toques del dedo `id` hasta `t` incluido. */
  pressCount(id: number, t: number): number {
    const list = this.presses[id];
    return list ? lastIndexAtOrBefore(list, t, (v) => v) + 1 : 0;
  }

  /**
   * BPM del dedo en `t`, como en KeyOverlay de cyperdark (tosu): cada toque vale 30000 / ms desde el anterior
   * y se promedian los últimos 5. Tras 1 s sin tocar vuelve a 0 y el promedio empieza de nuevo. Tiempo de vídeo.
   */
  tapBpm(id: number, t: number, rate: number): number {
    const list = this.presses[id];
    const last = this.pressCount(id, t) - 1;
    if (!list || last < 1 || t - list[last]! > 1000 * rate) return 0;
    let sum = 0, n = 0;
    for (let i = last; i > 0 && n < 5; i--) {
      const gap = (list[i]! - list[i - 1]!) / rate;
      if (gap <= 0) continue;
      sum += Math.round(Math.round(60000 / gap) / 2);
      n++;
      // El primer toque tras una pausa entra en el promedio ya vaciado; lo anterior no cuenta.
      if (gap > 1000) break;
    }
    return n ? Math.round(sum / n) : 0;
  }

  private laneTrack: FingerTrack | null = null;

  /** Carriles del panel de teclas (ver `keyLanes`). */
  get lanes(): FingerTrack {
    return (this.laneTrack ??= new FingerTrack(keyLanes(this.fingers)));
  }

  /** Descansos del mapa: el primer cursor se queda donde se levantó el último dedo. */
  holdDuring: readonly { start: number; end: number }[] = [];

  /** Posición del dedo en t; fuera de los descansos, null si no toca la pantalla. */
  fingerAt(id: number, t: number): FingerPos | null {
    const touch = this.touchAt(id, t);
    if (touch || id !== 0 || !this.holdDuring.some((b) => t >= b.start && t <= b.end)) return touch;
    if (this.fingers.some((_, other) => this.touchAt(other, t))) return null;
    const last = this.lastPositionAt(t);
    return last ? { id, x: last.x, y: last.y } : null;
  }

  private touchAt(id: number, t: number): FingerPos | null {
    const evs = this.fingers[id];
    if (!evs || evs.length === 0 || t < evs[0]!.time) return null;
    let lo = 0;
    let hi = evs.length - 1;
    if (t >= evs[hi]!.time) lo = hi;
    else {
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (evs[mid]!.time <= t) lo = mid;
        else hi = mid;
      }
    }
    const a = evs[lo]!;
    if (a.type === 'up') return null;
    const b = evs[lo + 1];
    if (!b || b.type !== 'move' || b.time <= a.time || t <= a.time) return { id, x: a.x, y: a.y };
    const f = (t - a.time) / (b.time - a.time);
    return { id, x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
  }

  /** Último punto tocado por cualquier dedo en o antes de `t`. */
  lastPositionAt(t: number): { x: number; y: number } | null {
    let best: { time: number; x: number; y: number } | null = null;
    for (const events of this.fingers) {
      const e = events?.[lastIndexAtOrBefore(events, t, (v) => v.time)];
      if (e && (!best || e.time > best.time)) best = e;
    }
    return best;
  }

  /** Instante del último `down` del dedo `id` en o antes de `t`, o null si aún no ha tocado. */
  lastPressAt(id: number, t: number): number | null {
    const list = this.presses[id];
    return list?.[lastIndexAtOrBefore(list, t, (v) => v)] ?? null;
  }

  /** Como `fingerAt`, pero con el recorrido curvo dentro de cada trazo (entre `down` y `up`). */
  smoothFingerAt(id: number, t: number): FingerPos | null {
    const evs = this.fingers[id];
    if (!evs) return null;
    const i = lastIndexAtOrBefore(evs, t, (e) => e.time);
    const a = evs[i], b = evs[i + 1];
    if (!a || a.type === 'up') return this.fingerAt(id, t);
    if (!b || b.type !== 'move') return this.fingerAt(id, t);
    const before = a.type === 'move' ? evs[i - 1] : undefined;
    const after = evs[i + 2];
    return { id, ...smoothPoint(before && before.type !== 'up' ? before : null, a, b, after?.type === 'move' ? after : null, t) };
  }

  /** Todos los dedos que están tocando en t. */
  activeAt(t: number): FingerPos[] {
    const out: FingerPos[] = [];
    for (let id = 0; id < this.fingers.length; id++) {
      const p = this.fingerAt(id, t);
      if (p) out.push(p);
    }
    return out;
  }
}

/** Radio (px de osu!) de una zona de toque fija, y parte mínima de los toques que debe reunir cada una. */
const ZONE_RADIUS = 90;
const ZONE_SHARE = 0.22;

/**
 * Dos zonas fijas donde se concentran los toques (los dos dedos de stream), o null si no las hay. Se da
 * también cuando otro dedo apunta por el resto de la pantalla sin llegar a ser full drag.
 */
function tapZones(points: { x: number; y: number }[]): [{ x: number; y: number }, { x: number; y: number }] | null {
  const near = (c: { x: number; y: number }, p: { x: number; y: number }): boolean => Math.hypot(p.x - c.x, p.y - c.y) <= ZONE_RADIUS;
  const densest = (list: { x: number; y: number }[]): { x: number; y: number } | null => {
    const step = Math.max(1, Math.floor(list.length / 300));
    let best: { x: number; y: number } | null = null, count = 0;
    for (let i = 0; i < list.length; i += step) {
      const n = list.reduce((sum, p) => sum + (near(list[i]!, p) ? 1 : 0), 0);
      if (n > count) { count = n; best = list[i]!; }
    }
    if (!best) return null;
    const inside = list.filter((p) => near(best!, p));
    return { x: inside.reduce((a, p) => a + p.x, 0) / inside.length, y: inside.reduce((a, p) => a + p.y, 0) / inside.length };
  };
  if (points.length < 40) return null;
  const a = densest(points);
  if (!a) return null;
  const b = densest(points.filter((p) => !near(a, p)));
  if (!b || Math.hypot(a.x - b.x, a.y - b.y) < ZONE_RADIUS * 1.5) return null;
  const share = (c: { x: number; y: number }): number => points.filter((p) => near(c, p)).length / points.length;
  return share(a) >= ZONE_SHARE && share(b) >= ZONE_SHARE ? [a, b] : null;
}

/** Recorrido (px de osu!) a partir del cual una pulsación es de arrastre. */
const DRAG_TRAVEL = 500;

/**
 * En full drag los toques no se reparten por id: Android da a cada toque el primer id libre, así que los dos
 * dedos de los streams comparten e intercambian número. Aquí se reparten por posición: k1 = el de arriba (o
 * izquierda), k2 = el de abajo (o derecha) y k3 = el que arrastra. Sin full drag, cada id conserva su carril.
 */
export function keyLanes(fingers: FingerEvent[][]): FingerEvent[][] {
  const presses: { events: FingerEvent[]; travel: number }[] = [];
  for (const events of fingers) {
    let press: (typeof presses)[number] | null = null;
    for (const e of events) {
      if (e.type === 'down') presses.push(press = { events: [e], travel: 0 });
      else if (press) {
        const prev = press.events[press.events.length - 1]!;
        press.travel += Math.hypot(e.x - prev.x, e.y - prev.y);
        press.events.push(e);
        if (e.type === 'up') press = null;
      }
    }
  }
  if (!presses.length) return fingers;
  const start = (p: (typeof presses)[number]): number => p.events[0]!.time;
  const end = (p: (typeof presses)[number]): number => p.events[p.events.length - 1]!.time;
  presses.sort((a, b) => start(a) - start(b));
  const zones = tapZones(presses.filter((p) => p.travel < DRAG_TRAVEL).map((p) => p.events[0]!));
  if (zones) {
    // k1 = la zona de arriba (o izquierda), según el eje que más las separa.
    const axis = Math.abs(zones[0].y - zones[1].y) >= Math.abs(zones[0].x - zones[1].x) ? 'y' : 'x';
    zones.sort((m, n) => m[axis] - n[axis]);
    return toLanes(presses, (p) => {
      if (p.travel >= DRAG_TRAVEL) return 2;
      const first = p.events[0]!;
      const d = zones.map((z) => Math.hypot(first.x - z.x, first.y - z.y));
      return Math.min(d[0]!, d[1]!) > ZONE_RADIUS * 1.5 ? 2 : d[0]! <= d[1]! ? 0 : 1;
    });
  }
  // Full drag: el arrastre ocupa al menos la mitad de la partida.
  const drags = presses.filter((p) => p.travel >= DRAG_TRAVEL);
  const span = Math.max(...presses.map(end)) - start(presses[0]!);
  if (drags.reduce((sum, p) => sum + end(p) - start(p), 0) < span / 2) return fingers;
  const taps = presses.filter((p) => p.travel < DRAG_TRAVEL);
  // Dos grupos (2-medianas, para que unos pocos toques sueltos no arrastren el corte) en el eje que más separa.
  const split = (axis: 'x' | 'y'): { gap: number; middle: number } => {
    const values = taps.map((p) => p.events[0]![axis]).sort((m, n) => m - n);
    const median = (list: number[]): number => list[list.length >> 1]!;
    let a = values[Math.floor(values.length * 0.1)]!, b = values[Math.floor(values.length * 0.9)]!;
    for (let i = 0; i < 12; i++) {
      const middle = (a + b) / 2;
      const low = values.filter((v) => v <= middle), high = values.filter((v) => v > middle);
      if (!low.length || !high.length) break;
      a = median(low);
      b = median(high);
    }
    return { gap: b - a, middle: (a + b) / 2 };
  };
  if (taps.length < 2) return fingers;
  const x = split('x'), y = split('y');
  const axis = y.gap >= x.gap ? 'y' : 'x';
  const { gap, middle } = axis === 'y' ? y : x;
  if (gap < 60) return fingers;
  return toLanes(presses, (p) => (p.travel >= DRAG_TRAVEL ? 2 : p.events[0]![axis] <= middle ? 0 : 1));
}

type Press = { events: FingerEvent[]; travel: number };

/** Reparte las pulsaciones (ordenadas por inicio) en tres carriles. */
function toLanes(presses: Press[], laneOf: (p: Press) => number): FingerEvent[][] {
  const lanes: FingerEvent[][] = [[], [], []];
  for (const p of presses) {
    const start = (q: Press): number => q.events[0]!.time;
    const lane = lanes[laneOf(p)]!;
    // Si la anterior del mismo carril seguía pulsada, termina donde empieza esta.
    while (lane.length && lane[lane.length - 1]!.time >= start(p) && lane[lane.length - 1]!.type !== 'down') lane.pop();
    const last = lane[lane.length - 1];
    if (last && last.type !== 'up') lane.push({ ...last, type: 'up', time: start(p) });
    lane.push(...p.events);
  }
  return lanes;
}
