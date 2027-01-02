import { unzipSync } from 'fflate';
import { JavaStreamReader } from './javaStream';
import { convertLegacyMods, oldScreenToTrack } from './legacy';
import type { ReplayFrame } from './types';

/** Versión actual de .odr. Las anteriores (0–8) se leen como `Replay.load` del cliente oficial. */
export const CURRENT_ODR_VERSION = 9;

const REPLAY_VERSION_CLASS = 'ru.nsu.ccfit.zuev.osu.scoring.Replay$ReplayVersion';

export class ReplayFormatError extends Error {}

export type TouchType = 'down' | 'move' | 'up';

export interface PointerEvent {
  /** ms. Los tiempos son absolutos pero pueden retroceder 1 ms entre eventos consecutivos. */
  time: number;
  type: TouchType;
  /** Coordenadas del dedo. En 'up' repiten la última posición conocida de ese dedo. */
  x: number;
  y: number;
}

/** Código de resultado de un objeto; confirmado contra las estadísticas del fixture. */
export type HitGrade = 'miss' | 'h50' | 'h100' | 'h300' | 'unknown';

export interface ObjectResult {
  /** Desfase del hit en ms (negativo = temprano). En un miss el fixture guarda 10000 como centinela. */
  accuracyMs: number;
  /** Bytes crudos del tickset; vacío en círculos. */
  tickBits: Uint8Array;
  /**
   * Eventos anidados del slider (ticks interiores, reversas y final; SIN la cabeza),
   * en orden cronológico: `true` = golpeado. Es un BitSet de Java (el bit 0 del último
   * byte representa el primer evento). Java omite los bytes finales de ceros: un array
   * vacío significa que todos los eventos anidados han fallado.
   */
  tickset: boolean[];
  resultCode: number;
  grade: HitGrade;
}

export interface OdrStats {
  /** Marca de tiempo de la jugada (ms desde epoch). */
  time: number;
  h300k: number;
  h300: number;
  h100k: number;
  h100: number;
  h50: number;
  misses: number;
  score: number;
  maxCombo: number;
}

export interface Mod {
  acronym: string;
  settings?: Record<string, unknown>;
}

export interface OdrReplay {
  version: number;
  folderName: string;
  fileName: string;
  beatmapMD5: string;
  stats: OdrStats;
  playerName: string;
  /** Id de la jugada, del nombre del .odr dentro del .edr. */
  scoreId?: number;
  mods: Mod[];
  modsRaw: string;
  /** Eventos por dedo (el índice es el id del puntero). */
  pointers: PointerEvent[][];
  objects: ObjectResult[];
}

export interface EdrEntry {
  version: number;
  replaydata: {
    filename: string;
    playername: string;
    replayfile: string;
    beatmapMD5: string;
    mods: string;
    score: number;
    combo: number;
    mark: string;
    h300k: number;
    h300: number;
    h100k: number;
    h100: number;
    h50: number;
    misses: number;
    accuracy: number;
    time: number;
    sliderHeadHits?: number;
    sliderRepeatHits?: number;
    sliderTickHits?: number;
    sliderEndHits?: number;
  };
}

const GRADES: Record<number, HitGrade> = { 1: 'miss', 2: 'h50', 3: 'h100', 4: 'h300' };

function parseMods(raw: string): Mod[] {
  if (raw.trim() === '') return [];
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new ReplayFormatError(`Los mods no son JSON válido: ${raw}`);
  }
  if (!Array.isArray(json)) throw new ReplayFormatError('Los mods no son una lista');
  return json.map((m): Mod => {
    const o = m as { acronym?: unknown; settings?: unknown };
    if (typeof o.acronym !== 'string') throw new ReplayFormatError('Mod sin acronym');
    const mod: Mod = { acronym: o.acronym };
    if (o.settings && typeof o.settings === 'object') mod.settings = o.settings as Record<string, unknown>;
    return mod;
  });
}

function readPointers(r: JavaStreamReader, version: number): PointerEvent[][] {
  const nPointers = r.readInt('número de punteros');
  if (nPointers < 0 || nPointers > 64) throw new ReplayFormatError(`Número de punteros absurdo: ${nPointers}`);
  const pointers: PointerEvent[][] = [];
  for (let p = 0; p < nPointers; p++) {
    const size = r.readInt('tamaño de movimientos');
    if (size < 0 || size > 5_000_000) throw new ReplayFormatError(`Tamaño de movimientos absurdo: ${size}`);
    const events: PointerEvent[] = [];
    let lastX = 0;
    let lastY = 0;
    for (let i = 0; i < size; i++) {
      const packed = r.readInt('evento');
      const code = packed & 3;
      const time = packed >> 2;
      if (code === 2) {
        events.push({ time, type: 'up', x: lastX, y: lastY });
      } else if (code === 0 || code === 1) {
        lastX = version < 5 ? r.readShort('x') : r.readFloat('x');
        lastY = version < 5 ? r.readShort('y') : r.readFloat('y');
        if (version <= 1) ({ x: lastX, y: lastY } = oldScreenToTrack(lastX, lastY));
        events.push({ time, type: code === 0 ? 'down' : 'move', x: lastX, y: lastY });
      } else {
        throw new ReplayFormatError(`Tipo de toque desconocido (3) en el puntero ${p}, evento ${i}`);
      }
    }
    pointers.push(events);
  }
  return pointers;
}

/** BitSet de Java serializado: bytes en orden inverso, bit j -> bytes[len - j/8 - 1] & (1 << j%8). */
export function decodeTickset(bytes: Uint8Array): boolean[] {
  const len = bytes.length;
  const out: boolean[] = [];
  for (let j = 0; j < len * 8; j++) {
    out.push((bytes[len - Math.trunc(j / 8) - 1]! & (1 << (j % 8))) !== 0);
  }
  return out;
}

function readObjects(r: JavaStreamReader, version: number): ObjectResult[] {
  const n = r.readInt('número de objetos');
  if (n < 0 || n > 1_000_000) throw new ReplayFormatError(`Número de objetos absurdo: ${n}`);
  const out: ObjectResult[] = [];
  for (let i = 0; i < n; i++) {
    const accuracyMs = r.readShort('accuracy');
    const len = r.readUByte('longitud de tickset');
    const tickBits = r.readBytes(len, 'tickset');
    const resultCode = version >= 1 ? r.readUByte('resultado') : 0; // la versión 0 no lo guardaba
    out.push({ accuracyMs, tickBits, tickset: decodeTickset(tickBits), resultCode, grade: GRADES[resultCode] ?? 'unknown' });
  }
  return out;
}

/** Parsea el contenido de la entrada `data` de un .odr (stream de serialización Java). */
export function parseOdrData(data: Uint8Array): OdrReplay {
  const r = new JavaStreamReader(data);
  r.readStreamHeader();
  // La versión 0 no escribe `ReplayVersion`: empieza directamente por el nombre de la carpeta.
  let version = 0;
  if (r.nextIsObject()) {
    const head = r.readSimpleObject();
    if (head.className !== REPLAY_VERSION_CLASS) throw new ReplayFormatError(`Clase inesperada: ${head.className}`);
    version = head.fields['version'] as number;
  }
  if (!Number.isInteger(version) || version < 0 || version > CURRENT_ODR_VERSION) {
    throw new ReplayFormatError(`Versión de .odr ${String(version)} no soportada (0–${CURRENT_ODR_VERSION})`);
  }

  const folderName = r.readString();
  const fileName = r.readString();
  const beatmapMD5 = r.readString();
  const stats: OdrStats = { time: 0, h300k: 0, h300: 0, h100k: 0, h100: 0, h50: 0, misses: 0, score: 0, maxCombo: 0 };
  let playerName = '';
  let modsRaw = '';
  let mods: Mod[] = version < 7 ? convertLegacyMods([], '') : [];
  if (version >= 3) {
    stats.time = r.readLong('time');
    stats.h300k = r.readInt('h300k');
    stats.h300 = r.readInt('h300');
    stats.h100k = r.readInt('h100k');
    stats.h100 = r.readInt('h100');
    stats.h50 = r.readInt('h50');
    stats.misses = r.readInt('misses');
    stats.score = version >= 9 ? r.readLong('score') : r.readInt('score');
    stats.maxCombo = r.readInt('combo');
    if (version < 6) {
      r.readFloat('accuracy');
      r.readByte('perfect');
    }
    playerName = r.readString();
    if (version >= 7) {
      modsRaw = r.readString();
      mods = parseMods(modsRaw);
    } else {
      const gameMods = r.readEnumSet();
      const extra = version >= 4 ? r.readString() : '';
      modsRaw = [gameMods.join(','), extra].filter(Boolean).join('|');
      mods = convertLegacyMods(gameMods, extra);
    }
  }
  const pointers = readPointers(r, version);
  const objects = readObjects(r, version);
  if (!r.atEnd) throw new ReplayFormatError('Quedaron datos sin interpretar al final del replay');

  // Las versiones 0–2 no guardaban totales: se cuentan a partir de los resultados por objeto.
  if (version < 3) {
    for (const o of objects) {
      if (o.grade === 'h300') stats.h300++;
      else if (o.grade === 'h100') stats.h100++;
      else if (o.grade === 'h50') stats.h50++;
      else if (o.grade === 'miss') stats.misses++;
    }
  }

  return { version, folderName, fileName, beatmapMD5, stats, playerName, mods, modsRaw, pointers, objects };
}

/** Abre un .odr (zip con una entrada `data`). */
export function parseOdr(bytes: Uint8Array): OdrReplay {
  const files = safeUnzip(bytes);
  const data = files['data'];
  if (!data) throw new ReplayFormatError('El .odr no contiene la entrada "data"');
  return parseOdrData(data);
}

export interface EdrFile {
  entry: EdrEntry;
  replay: OdrReplay;
}

/** Abre un .edr (zip con entry.json + el .odr referenciado). */
export function parseEdr(bytes: Uint8Array): EdrFile {
  const files = safeUnzip(bytes);
  const entryBytes = files['entry.json'];
  if (!entryBytes) throw new ReplayFormatError('El .edr no contiene entry.json');
  let entry: EdrEntry;
  try {
    entry = JSON.parse(new TextDecoder().decode(entryBytes)) as EdrEntry;
  } catch {
    throw new ReplayFormatError('entry.json no es JSON válido');
  }
  const name = entry.replaydata?.replayfile;
  if (typeof name !== 'string') throw new ReplayFormatError('entry.json no indica replayfile');
  const odrBytes = files[name];
  if (!odrBytes) throw new ReplayFormatError(`El .edr no contiene ${name}`);
  return { entry, replay: parseOdr(odrBytes) };
}

/** Detecta .edr u .odr por su contenido. */
export function parseReplayFile(bytes: Uint8Array): { entry: EdrEntry | null; replay: OdrReplay } {
  const files = safeUnzip(bytes);
  if (files['entry.json']) {
    const { entry, replay } = parseEdr(bytes);
    // Antes de la versión 8 el .odr guarda la puntuación de entonces; el juego muestra la de su base de datos (`importEdr`).
    const score = entry.replaydata.score;
    const scoreId = parseInt(entry.replaydata.replayfile, 10);
    if (scoreId > 0) replay.scoreId = scoreId;
    if (replay.version < 8 && typeof score === 'number' && score > 0) replay.stats.score = score;
    return { entry, replay };
  }
  if (files['data']) return { entry: null, replay: parseOdrData(files['data']) };
  throw new ReplayFormatError('Archivo desconocido: no tiene entry.json ni data');
}

function safeUnzip(bytes: Uint8Array): Record<string, Uint8Array> {
  try {
    return unzipSync(bytes);
  } catch {
    throw new ReplayFormatError('El archivo no es un zip válido');
  }
}

/** Factor de velocidad que imponen los mods (DT/NC 1.5, HT 0.75, velocidad personalizada). */
export function replayRate(mods: Mod[]): number {
  let rate = 1;
  for (const m of mods) {
    const custom = m.settings?.['rateMultiplier'];
    if (typeof custom === 'number' && custom > 0) rate *= custom;
    else if (m.acronym === 'DT' || m.acronym === 'NC') rate *= 1.5;
    else if (m.acronym === 'HT' || m.acronym === 'DC') rate *= 0.75;
  }
  return rate;
}

/**
 * Fusiona los dedos en una sola línea de cursor: la posición es la del último evento
 * de cualquier dedo, y `keys` es la máscara de dedos pulsados (bit = id del puntero).
 */
export function pointersToFrames(pointers: PointerEvent[][]): ReplayFrame[] {
  const tagged: { ev: PointerEvent; id: number; order: number }[] = [];
  let order = 0;
  pointers.forEach((events, id) => {
    for (const ev of events) tagged.push({ ev, id, order: order++ });
  });
  tagged.sort((a, b) => a.ev.time - b.ev.time || a.order - b.order);

  const frames: ReplayFrame[] = [];
  let mask = 0;
  let x = 0;
  let y = 0;
  for (const { ev, id } of tagged) {
    const bit = id < 31 ? 1 << id : 0;
    if (ev.type === 'down') {
      mask |= bit;
      x = ev.x;
      y = ev.y;
    } else if (ev.type === 'move') {
      x = ev.x;
      y = ev.y;
    } else {
      mask &= ~bit;
    }
    frames.push({ time: ev.time, x, y, keys: mask });
  }
  return frames;
}

/** HR: mismo volteo vertical que se aplica al mapa. */
export function flipPointers(pointers: PointerEvent[][]): PointerEvent[][] {
  return pointers.map((events) => events.map((e) => ({ ...e, y: 384 - e.y })));
}
