/** Banco de muestras en Node: skin (.zip/.osk) + archivos del .osz, con las mismas reglas de nombre que `DroidSkin`. */
import { unzipSync } from 'fflate';
import { sampleFileCandidates, type SampleRef } from '../audioPlan';

const SKIN_SOUND_RE = /^(?:(?:(?:normal|soft|drum)-)?(?:hit(?:normal|whistle|finish|clap)|sliderslide|slidertick|sliderwhistle)\d*|spinnerspin|spinnerbonus|sectionpass|sectionfail|combobreak)\.(wav|ogg|mp3)$/;

const norm = (p: string): string => p.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+/g, '/').toLowerCase();

export interface BankEntry {
  /** Clave canónica (nombre de archivo en minúsculas) para decodificar una sola vez. */
  key: string;
  bytes: Uint8Array;
}

export class SoundBank {
  private readonly skinSounds = new Map<string, BankEntry>();
  private readonly mapFiles = new Map<string, BankEntry>();

  /** `skinZip` puede ser null; los sonidos del mapa siguen disponibles. Si hay rutas repetidas gana la menos profunda. */
  constructor(skinZip: Uint8Array | null, mapFiles: ReadonlyMap<string, Uint8Array>, customFilenames: Iterable<string> = []) {
    if (skinZip) {
      const files = unzipSync(skinZip);
      const depth = new Map<string, number>();
      for (const [path, bytes] of Object.entries(files)) {
        if (path.endsWith('/')) continue;
        const name = norm(path).split('/').pop() ?? '';
        if (!SKIN_SOUND_RE.test(name)) continue;
        const d = path.split('/').length;
        if ((depth.get(name) ?? Infinity) <= d) continue;
        depth.set(name, d);
        if (bytes.length === 0) this.silenced.add(name.replace(/\.\w+$/, ''));
        if (bytes.length > 0) this.skinSounds.set(name, { key: `skin:${name}`, bytes });
      }
    }
    // A beatmap can override the skin's standard bank sounds by shipping files
    // such as normal-hitnormal.wav or soft-slidertick2.ogg in its .osz.
    // Explicit HitSample filenames are also loaded, even when they do not use
    // one of the standard names.
    const wanted = new Set([...customFilenames].map(norm).filter(Boolean));
    for (const [path, bytes] of mapFiles) {
      const n = norm(path);
      const base = n.split('/').pop() ?? n;
      if (!SKIN_SOUND_RE.test(base) && !wanted.has(n) && !wanted.has(base)) continue;
      const entry = { key: `map:${n}`, bytes };
      this.mapFiles.set(n, entry);
      this.mapFiles.set(base, entry);
    }
  }

  /** La skin trae el archivo vacío a propósito para silenciar ese sonido. */
  private readonly silenced = new Set<string>();
  isSilenced(name: string): boolean { return this.silenced.has(name); }

  get skinSoundCount(): number { return this.skinSounds.size; }

  resolve(ref: SampleRef): BankEntry | undefined {
    if (ref.type === 'skin') {
      const candidates = sampleFileCandidates(ref.sample, ref.set, ref.index);
      // Per-beatmap samples take precedence over the selected skin, then the
      // skin supplies any sample the map does not provide.
      for (const candidate of candidates) {
        const mapEntry = this.mapFiles.get(candidate);
        if (mapEntry) return mapEntry;
        const skinEntry = this.skinSounds.get(candidate);
        if (skinEntry) return skinEntry;
      }
      return undefined;
    }
    if (ref.type === 'skinSound') {
      const mapName = [...this.mapFiles.keys()].find((n) => n.split('/').pop()?.startsWith(`${ref.name}.`));
      if (mapName) return this.mapFiles.get(mapName);
      const skinName = [...this.skinSounds.keys()].find((n) => n.startsWith(`${ref.name}.`));
      return skinName ? this.skinSounds.get(skinName) : undefined;
    }
    const n = norm(ref.filename);
    return this.mapFiles.get(n) ?? this.mapFiles.get(n.split('/').pop() ?? '');
  }
}
