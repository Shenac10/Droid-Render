import { unzipSync } from 'fflate';

export interface OszContents {
  /** Nombre de archivo -> bytes, tal cual en el zip. */
  files: Map<string, Uint8Array>;
  /** Nombres de los .osu (dificultades). */
  difficulties: string[];
}

export function readOsz(data: Uint8Array): OszContents {
  const entries = unzipSync(data);
  const files = new Map<string, Uint8Array>();
  for (const [name, bytes] of Object.entries(entries)) files.set(name, bytes);
  const difficulties = [...files.keys()].filter((n) => n.toLowerCase().endsWith('.osu')).sort();
  return { files, difficulties };
}

/** Busca un archivo ignorando mayúsculas y separadores de ruta. */
export function findFile(osz: OszContents, name: string): Uint8Array | undefined {
  const want = name.replace(/\\/g, '/').toLowerCase();
  for (const [k, v] of osz.files) {
    if (k.replace(/\\/g, '/').toLowerCase() === want) return v;
  }
  return undefined;
}
