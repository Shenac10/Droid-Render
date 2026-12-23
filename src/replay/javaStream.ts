/**
 * Lector mínimo del formato de serialización de Java (ObjectOutputStream) con el
 * subconjunto que usan los replays de osu!droid: un objeto simple con campos
 * primitivos, strings y datos primitivos en bloques (TC_BLOCKDATA / TC_BLOCKDATALONG).
 * Cualquier otra construcción lanza un error explícito en lugar de adivinar.
 */

const STREAM_MAGIC = 0xaced;
const STREAM_VERSION = 5;

const TC_NULL = 0x70;
const TC_CLASSDESC = 0x72;
const TC_OBJECT = 0x73;
const TC_STRING = 0x74;
const TC_REFERENCE = 0x71;
const TC_CLASS = 0x76;
const TC_ARRAY = 0x75;
const TC_ENUM = 0x7e;
const BASE_HANDLE = 0x7e0000;
const TC_BLOCKDATA = 0x77;
const TC_ENDBLOCKDATA = 0x78;
const TC_LONGSTRING = 0x7c;
const TC_BLOCKDATALONG = 0x7a;

const SC_SERIALIZABLE = 0x02;

export interface SimpleJavaObject {
  className: string;
  /** Campos por nombre. */
  fields: Record<string, unknown>;
}

interface ClassDesc {
  name: string;
  flags: number;
  fields: { type: string; name: string }[];
  parent: ClassDesc | null;
}

export class JavaStreamError extends Error {}

export class JavaStreamReader {
  private pos = 0;
  private blockLeft = 0;
  private readonly view: DataView;
  private readonly decoder = new TextDecoder('utf-8');

  constructor(private readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  get atEnd(): boolean {
    return this.blockLeft === 0 && this.pos >= this.bytes.length;
  }

  private need(n: number, what: string): void {
    if (this.pos + n > this.bytes.length) throw new JavaStreamError(`Stream truncado leyendo ${what}`);
  }

  private u8(what: string): number {
    this.need(1, what);
    return this.bytes[this.pos++]!;
  }

  private u16(what: string): number {
    this.need(2, what);
    const v = this.view.getUint16(this.pos);
    this.pos += 2;
    return v;
  }

  private u32(what: string): number {
    this.need(4, what);
    const v = this.view.getUint32(this.pos);
    this.pos += 4;
    return v;
  }

  readStreamHeader(): void {
    const magic = this.u16('magic');
    const version = this.u16('versión del stream');
    if (magic !== STREAM_MAGIC || version !== STREAM_VERSION) {
      throw new JavaStreamError('No es un stream de serialización Java (cabecera AC ED 00 05 ausente)');
    }
  }

  private readUtf(what: string): string {
    const len = this.u16(`${what} (longitud)`);
    this.need(len, what);
    const s = this.decoder.decode(this.bytes.subarray(this.pos, this.pos + len));
    this.pos += len;
    return s;
  }

  /** Tabla de referencias del stream (strings, clases y objetos ya leídos). */
  private readonly handles: unknown[] = [];

  private reference(): unknown {
    const i = this.u32('referencia') - BASE_HANDLE;
    if (i < 0 || i >= this.handles.length) throw new JavaStreamError('Referencia fuera de rango');
    return this.handles[i];
  }

  private readClassDesc(): ClassDesc | null {
    const tc = this.u8('descriptor de clase');
    if (tc === TC_NULL) return null;
    if (tc === TC_REFERENCE) return this.reference() as ClassDesc;
    if (tc !== TC_CLASSDESC) throw new JavaStreamError(`Se esperaba un descriptor de clase y se encontró TC 0x${tc.toString(16)}`);
    const name = this.readUtf('nombre de clase');
    this.need(8, 'serialVersionUID');
    this.pos += 8;
    const desc: ClassDesc = { name, flags: 0, fields: [], parent: null };
    this.handles.push(desc);
    desc.flags = this.u8('flags de clase');
    const n = this.u16('número de campos');
    for (let i = 0; i < n; i++) {
      const type = String.fromCharCode(this.u8('tipo de campo'));
      const field = this.readUtf('nombre de campo');
      if (type === 'L' || type === '[') this.readContent(); // firma del tipo
      desc.fields.push({ type, name: field });
    }
    if (this.u8('TC_ENDBLOCKDATA') !== TC_ENDBLOCKDATA) throw new JavaStreamError('Falta TC_ENDBLOCKDATA');
    desc.parent = this.readClassDesc();
    return desc;
  }

  private readField(type: string, name: string): unknown {
    if (type === 'L' || type === '[') return this.readContent();
    const size = type === 'I' || type === 'F' ? 4 : type === 'S' || type === 'C' ? 2 : type === 'B' || type === 'Z' ? 1 : 8;
    this.need(size, name);
    const at = this.pos;
    this.pos += size;
    if (type === 'I') return this.view.getInt32(at);
    if (type === 'S') return this.view.getInt16(at);
    if (type === 'B' || type === 'Z') return this.view.getInt8(at);
    if (type === 'J') return this.view.getUint32(at) * 2 ** 32 + this.view.getUint32(at + 4);
    throw new JavaStreamError(`Tipo de campo no soportado: ${type}`);
  }

  /** Un elemento del grafo de objetos (lo justo para los replays de osu!droid). */
  private readContent(): unknown {
    const tc = this.u8('tipo de objeto');
    if (tc === TC_NULL) return null;
    if (tc === TC_REFERENCE) return this.reference();
    if (tc === TC_STRING || tc === TC_LONGSTRING) {
      let s: string;
      if (tc === TC_STRING) s = this.readUtf('string');
      else {
        const hi = this.u32('longitud larga (alta)');
        const lo = this.u32('longitud larga (baja)');
        if (hi !== 0) throw new JavaStreamError('String demasiado largo');
        this.need(lo, 'string largo');
        s = this.decoder.decode(this.bytes.subarray(this.pos, this.pos + lo));
        this.pos += lo;
      }
      this.handles.push(s);
      return s;
    }
    if (tc === TC_CLASS) {
      const desc = this.readClassDesc();
      this.handles.push(desc);
      return desc;
    }
    const desc = this.readClassDesc();
    if (!desc) throw new JavaStreamError('Objeto sin clase');
    const slot = this.handles.push(null) - 1;
    let value: unknown;
    if (tc === TC_ENUM) {
      value = this.readContent();
    } else if (tc === TC_ARRAY) {
      const n = this.u32('tamaño de array');
      if (n > 10_000 || !desc.name.startsWith('[L')) throw new JavaStreamError(`Array no soportado: ${desc.name}`);
      const items: unknown[] = [];
      for (let i = 0; i < n; i++) items.push(this.readContent());
      value = items;
    } else if (tc === TC_OBJECT) {
      const chain: ClassDesc[] = [];
      for (let d: ClassDesc | null = desc; d; d = d.parent) chain.unshift(d);
      const fields: Record<string, unknown> = {};
      for (const d of chain) {
        if (d.flags !== SC_SERIALIZABLE) throw new JavaStreamError(`Serialización propia no soportada: ${d.name}`);
        for (const field of d.fields) fields[field.name] = this.readField(field.type, field.name);
      }
      value = { className: desc.name, fields } satisfies SimpleJavaObject;
    } else throw new JavaStreamError(`Contenido no soportado: TC 0x${tc.toString(16)}`);
    this.handles[slot] = value;
    return value;
  }

  private noPendingBlock(what: string): void {
    if (this.blockLeft !== 0) throw new JavaStreamError(`Quedaban ${this.blockLeft} bytes primitivos sin leer antes de ${what}`);
  }

  /** ¿Lo siguiente es un objeto escrito con `writeObject` de una clase (no un string ni datos primitivos)? */
  nextIsObject(): boolean {
    return this.blockLeft === 0 && this.bytes[this.pos] === TC_OBJECT;
  }

  /** Objeto escrito con writeObject. */
  readSimpleObject(): SimpleJavaObject {
    this.noPendingBlock('un objeto');
    const value = this.readContent() as SimpleJavaObject | null;
    if (!value || typeof value !== 'object' || !('className' in value)) throw new JavaStreamError('Se esperaba TC_OBJECT');
    return value;
  }

  /** String escrito con writeObject. Exige que no queden datos primitivos sin leer. */
  readString(): string {
    this.noPendingBlock('un string');
    const value = this.readContent();
    if (typeof value !== 'string') throw new JavaStreamError('Se esperaba un string');
    return value;
  }

  /** `EnumSet` serializado (mods de replays anteriores a la versión 7): nombres de las constantes. */
  readEnumSet(): string[] {
    const object = this.readSimpleObject();
    const elements = object.fields['elements'];
    if (!object.className.startsWith('java.util.EnumSet') || !Array.isArray(elements)) throw new JavaStreamError(`Se esperaba un EnumSet: ${object.className}`);
    return elements.map(String);
  }

  private nextBlock(): void {
    const tc = this.u8('cabecera de bloque');
    if (tc === TC_BLOCKDATA) this.blockLeft = this.u8('longitud de bloque');
    else if (tc === TC_BLOCKDATALONG) this.blockLeft = this.u32('longitud de bloque largo');
    else throw new JavaStreamError(`Se esperaba un bloque de datos y se encontró TC 0x${tc.toString(16)}`);
  }

  /** Lee n bytes primitivos, cruzando límites de bloque si hace falta. */
  private readPrimitive(n: number, what: string): Uint8Array {
    const out = new Uint8Array(n);
    let filled = 0;
    while (filled < n) {
      if (this.blockLeft === 0) this.nextBlock();
      const take = Math.min(this.blockLeft, n - filled);
      this.need(take, what);
      out.set(this.bytes.subarray(this.pos, this.pos + take), filled);
      this.pos += take;
      this.blockLeft -= take;
      filled += take;
    }
    return out;
  }

  private prim(n: number, what: string): DataView {
    const b = this.readPrimitive(n, what);
    return new DataView(b.buffer, b.byteOffset, b.byteLength);
  }

  readByte(what = 'byte'): number {
    return this.prim(1, what).getInt8(0);
  }

  readUByte(what = 'byte'): number {
    return this.prim(1, what).getUint8(0);
  }

  readShort(what = 'short'): number {
    return this.prim(2, what).getInt16(0);
  }

  readInt(what = 'int'): number {
    return this.prim(4, what).getInt32(0);
  }

  readFloat(what = 'float'): number {
    return this.prim(4, what).getFloat32(0);
  }

  /** long como number (seguro hasta 2^53; suficiente para marcas de tiempo en ms). */
  readLong(what = 'long'): number {
    const v = this.prim(8, what);
    return v.getUint32(0) * 2 ** 32 + v.getUint32(4);
  }

  readBytes(n: number, what = 'bytes'): Uint8Array {
    return this.readPrimitive(n, what);
  }
}
