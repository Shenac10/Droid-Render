/**
 * Idioma de la interfaz. El código escribe en español; en inglés se traduce cada texto al mostrarlo: la página
 * entera con `watchLanguage` y lo que se dibuja en el video con `tr`.
 */
export type Lang = 'es' | 'en';
const KEY = 'droidrender:lang';

const read = (): Lang => {
  try {
    const asked = new URLSearchParams(globalThis.location?.search ?? '').get('lang') ?? globalThis.localStorage?.getItem(KEY);
    return asked === 'en' ? 'en' : 'es';
  } catch { return 'es'; }
};
let lang: Lang = read();
export const getLang = (): Lang => lang;

export const EN: Record<string, string> = {
  'Hay una actualización': 'Update available',
  'Más tarde': 'Later',
  'Actualizar': 'Update',
  'Barra de error': 'Error bar',
  'Error de colores': 'Colour error',
  'Progreso': 'Progress',
  'Notas/s': 'Notes/s',
  'Toques/s': 'Taps/s',
  'Dedos': 'Fingers',
  'Marcador': 'Leaderboard',
  'Vida (cpol)': 'Health (cpol)',
  'Jugador y ranking (cpol)': 'Player and ranking (cpol)',
  'Estrellas (cpol)': 'Stars (cpol)',
  'Puntuación (cpol)': 'Score (cpol)',
  'Precisión y grado (cpol)': 'Accuracy and grade (cpol)',
  'UR y conteos (cpol)': 'UR and counts (cpol)',
  'Gráfica': 'Graph',
  'Toques': 'Taps',
  "Tú": "You",
  "Ranking global": "Global rank",
  "Ranking nacional": "Country rank",
  "Partidas": "Play count",
  "Precisión": "Accuracy",
  "Mapa de": "Mapped by",
  "Puntuación": "Score",
  "2 · Mapa (opcional)": "2 · Map (optional)",
  "Replay (.edr o .odr)": "Replay (.edr or .odr)",
  "Beatmap (.osz o .osu), opcional: se descarga solo": "Beatmap (.osz or .osu), optional: downloaded automatically",
  "Skin de osu!droid (.osk o .zip)": "osu!droid skin (.osk or .zip)",
  "Mover elementos": "Move elements",
  "Opciones": "Options",
  "Mi skin": "My skin",
  "Skin de danser": "danser skin",
  "Estilo cpol": "cpol style",
  "Buscar una opción…": "Search an option…",
  "Buscar una opción": "Search an option",
  "Estilo": "Style",
  "Animaciones": "Animations",
  "Estilo std pc": "std pc style",
  "Colores": "Colours",
  "Arcoíris danser": "danser rainbow",
  "Skin / mapa": "Skin / map",
  "Automático (según skin)": "Automatic (from skin)",
  "Nuevo (estilo osu!)": "New (osu! style)",
  "Antiguo (estilo osu!)": "Old (osu! style)",
  "Clásico (osu!droid)": "Classic (osu!droid)",
  "Escena": "Scene",
  "Tamaño de círculos": "Circle size",
  "Números de combo": "Combo numbers",
  "Snaking de entrada": "Snaking in",
  "Snaking de salida": "Snaking out",
  "Efectos al golpear (osu!droid)": "Hit effects (osu!droid)",
  "danser (con tu cursor)": "danser (with your cursor)",
  "Mi skin (como danser)": "My skin (danser-like)",
  "osu!droid (skin con difuminado)": "osu!droid (skin with blur)",
  "Tamaño": "Size",
  "Tamaño (cursor danser y droid)": "Size (danser and droid cursor)",
  "Estela": "Trail",
  "Estela continua (ForceLongTrail de danser)": "Continuous trail (danser ForceLongTrail)",
  "Estela (cursor danser y droid)": "Trail (danser and droid cursor)",
  "Desenfoque en estela corta (no está en danser)": "Short trail blur (not in danser)",
  "Suavizado del cursor danser y droid (curvas)": "danser and droid cursor smoothing (curves)",
  "Cursor crece al tocar": "Cursor grows on touch",
  "Brillo de la estela": "Trail glow",
  "Cursor arcoíris": "Rainbow cursor",
  "Tono del cursor": "Cursor hue",
  "Pantalla (HUD)": "Screen (HUD)",
  "Overlay estilo cpol (barras y final)": "cpol style overlay (bars and end)",
  "Puntuación y precisión": "Score and accuracy",
  "Contador de combo": "Combo counter",
  "Barra de vida": "Health bar",
  "Diseño cpol": "cpol layout",
  "Barras": "Bars",
  "Color del overlay cpol": "cpol overlay colour",
  "Según el fondo": "From background",
  "Azul": "Blue",
  "Verde": "Green",
  "Morado": "Purple",
  "Dorado": "Gold",
  "Rojo": "Red",
  "Rosa": "Pink",
  "Diseño de barra de vida": "Health bar design",
  "Skin original": "Original skin",
  "Clean / minimalista": "Clean / minimal",
  "Contador de PP (si la skin lo define)": "PP counter (if the skin has one)",
  "Contador de dpp": "dpp counter",
  "Medidor de error": "Hit error meter",
  "Barra de progreso": "Progress bar",
  "Contador de 100/50/miss": "100/50/miss counter",
  "Indicador de dedos": "Finger indicator",
  "Stats del mapa al final": "Map stats at the end",
  "Notas por segundo": "Notes per second",
  "Toques por segundo": "Taps per second",
  "Medidor de error de colores": "Colour error meter",
  "Borde del campo": "Playfield border",
  "Posiciones de elementos": "Element positions",
  "Fondo e intro": "Background and intro",
  "Atenuado durante el juego (danser)": "Dim during play (danser)",
  "Atenuado en la intro": "Intro dim",
  "Atenuado en descansos": "Break dim",
  "Brillo del fondo (escena osu!droid)": "Background brightness (osu!droid scene)",
  "Vídeo de fondo (vuelve a cargar el mapa)": "Background video (reload the map)",
  "Storyboard (vuelve a cargar el mapa)": "Storyboard (reload the map)",
  "Saltar la intro": "Skip intro",
  "Logo en la intro (escena danser)": "Intro logo (danser scene)",
  "Aviso de epilepsia": "Epilepsy warning",
  "Negro inicial (s)": "Initial black (s)",
  "Fondo y logo antes del juego (s)": "Background and logo before play (s)",
  "Ajustar campo a los dedos": "Fit playfield to fingers",
  "Intro cpol (jugador y mapa, escena danser)": "cpol intro (player and map, danser scene)",
  "Outro cpol (resultados, escena danser)": "cpol outro (results, danser scene)",
  "Extras y final": "Extras and ending",
  "Marcador lateral": "Side leaderboard",
  "Estilo del marcador": "Leaderboard style",
  "Tarjetas cpol": "cpol cards",
  "Tarjetas danser": "danser cards",
  "Danser (skin)": "Danser (skin)",
  "Clásico": "Classic",
  "Lado del marcador": "Leaderboard side",
  "Automático": "Automatic",
  "Izquierda": "Left",
  "Derecha": "Right",
  "Flechas de aviso (como danser)": "Warning arrows (like danser)",
  "Orden del marcador": "Leaderboard order",
  "Rivales (nombre puntuación)": "Rivals (name score)",
  "Gráfica strain real (Speed / Aim / Reading)": "Real strain graph (Speed / Aim / Reading)",
  "Latido al ritmo": "Beat pulse",
  "Resultados al final (escena danser)": "Results at the end (danser scene)",
  "Duración de resultados": "Results duration",
  "Atenuado / fundido al final": "Dim / fade at the end",
  "Audio (vídeo exportado)": "Audio (exported video)",
  "Volumen general": "Master volume",
  "Música": "Music",
  "Hitsounds de la skin": "Skin hitsounds",
  "Exportar": "Export",
  "Fotogramas por segundo del vídeo": "Video frames per second",
  "Resolución": "Resolution",
  "Desenfoque": "Motion blur",
  "Motion blur como danser: mezcla varios subfotogramas. Más muestras, más lento": "Motion blur like danser: blends several subframes. More samples, slower",
  "No (más rápido)": "Off (faster)",
  "Suave (×4)": "Soft (×4)",
  "Alto (×8)": "High (×8)",
  "Máximo (×16, como danser)": "Maximum (×16, like danser)",
  "Renderiza el replay fotograma a fotograma (estilo danser) y descarga un MP4": "Renders the replay frame by frame (danser style) and downloads an MP4",
  "Exportar vídeo": "Export video",
  "Cancelar": "Cancel",
  "Toca un elemento y arrástralo": "Tap an element and drag it",
  "Elemento": "Element",
  "Elegir elemento…": "Choose element…",
  "Transparencia": "Transparency",
  "Ocultar / mostrar": "Hide / show",
  "Restablecer todo": "Reset all",
  "Espacio": "Space",
  "Posición del replay": "Replay position",
  "Velocidad": "Speed",
  "Idioma": "Language",
  "Mapa demo con autoplay sintético. Carga un .osz y un replay .edr/.odr.": "Demo map with synthetic autoplay. Load an .osz and an .edr/.odr replay.",
  "Carga un beatmap (.osz/.osu) y, si quieres, un replay y una skin antes de exportar.": "Load a beatmap (.osz/.osu) and optionally a replay and a skin before exporting.",
  "Exportación cancelada.": "Export cancelled.",
  "Buscando el beatmap por MD5…": "Looking up the beatmap by MD5…",
  "El .osz no contiene dificultades (.osu)": "The .osz has no difficulties (.osu)",
  "Cursor de autoplay sintético (sin replay)": "Synthetic autoplay cursor (no replay)",
  "MD5 del .osu coincide con el replay": ".osu MD5 matches the replay",
  "⚠ el MD5 del .osu no coincide con el replay": "⚠ .osu MD5 does not match the replay",
  "mapa descargado automáticamente": "map downloaded automatically",
  "Beatmap recuperado automáticamente por MD5 (solo el .osu: sin audio ni fondo)": "Beatmap recovered by MD5 (.osu only: no audio or background)",
  "No se encontró el beatmap por MD5; puedes cargar el .osz o .osu manualmente": "Beatmap not found by MD5; you can load the .osz or .osu manually",
  "⚠ el replay no coincide con el número de objetos del mapa: sin HUD ni juicios": "⚠ the replay does not match the map object count: no HUD or judgments",
  "⚠ no se pudo calcular el dpp: el contador de PP queda en 0": "⚠ dpp could not be calculated: the PP counter stays at 0",
  "⚠ ninguna dificultad del .osz coincide con el MD5 del replay: se usa la primera": "⚠ no difficulty in the .osz matches the replay MD5: using the first one",
  "ranking del jugador no disponible": "player ranking unavailable",
  "marcador del mapa: sin puntuaciones": "map leaderboard: no scores",
  "sin skin: se usarán los hitsounds del beatmap si están incluidos; no se incluye una skin predeterminada": "no skin: beatmap hitsounds are used if included; no default skin is bundled",
  "⚠ el navegador no puede codificar AAC ni Opus: vídeo sin audio": "⚠ the browser cannot encode AAC or Opus: video without audio",
  "El archivo no parece ser un ZIP/.osk válido.": "The file does not look like a valid ZIP/.osk.",
  "No se pudo abrir el ZIP/.osk. Comprueba que no esté dañado o protegido con contraseña.": "Could not open the ZIP/.osk. Check it is not damaged or password protected.",
};

/** Textos con datos dentro. */
const PATTERNS: readonly [RegExp, string][] = [
  [/^Replay de (.*)$/, 'Replay by $1'],
  [/^Exportando$/, 'Exporting'],
  [/^Listo: (.*)$/, 'Done: $1'],
  [/^Descargar de nuevo \((.*)\)$/, 'Download again ($1)'],
  [/^No se pudo exportar: (.*)$/, 'Could not export: $1'],
  [/^No se pudo cargar el skin: (.*)$/, 'Could not load the skin: $1'],
  [/^No se pudo leer el beatmap: (.*)$/, 'Could not read the beatmap: $1'],
  [/^No se pudo leer el replay: (.*)$/, 'Could not read the replay: $1'],
  [/^Skin cargado: (.*)$/, 'Skin loaded: $1'],
  [/^MD5 coincide con la dificultad «(.*)»$/, 'MD5 matches difficulty “$1”'],
  [/^mods aplicados: (.*)$/, 'mods applied: $1'],
  [/^ninguno$/, 'none'],
  [/^sin efecto visual: (.*)$/, 'no visual effect: $1'],
  [/^velocidad (×.*)$/, 'speed $1'],
  [/^(\d+) fotogramas a (.*) fps$/, '$1 frames at $2 fps'],
  [/^(\d+) texturas$/, '$1 textures'],
  [/^formato (.*)$/, 'format $1'],
  [/^marcador del mapa: (\d+) rivales$/, 'map leaderboard: $1 rivals'],
  [/^marcador del mapa no disponible \((.*)\)$/, 'map leaderboard unavailable ($1)'],
  [/^fotos del marcador: (.*) \(con id: (\d+)\)$/, 'leaderboard photos: $1 (with id: $2)'],
  [/^Mezclando audio…$/, 'Mixing audio…'],
  [/^Renderizando fotograma (\d+) de (\d+)$/, 'Rendering frame $1 of $2'],
  [/^⚠ el \.osz no contiene la canción \((.*)\)$/, '⚠ the .osz does not contain the song ($1)'],
  [/^muestras sin archivo \(se omiten\): (.*)$/, 'samples without a file (skipped): $1'],
  [/^(.*) objetos(.*)$/, '$1 objects$2'],
];

function one(text: string): string {
  const exact = EN[text];
  if (exact !== undefined) return exact;
  for (const [pattern, replacement] of PATTERNS) if (pattern.test(text)) return text.replace(pattern, replacement);
  return text;
}

/** Traduce un texto en español al idioma elegido. Las notas unidas con « · » se traducen una a una. */
export function tr(text: string): string {
  if (lang === 'es') return text;
  const core = text.trim();
  if (!core) return text;
  // Los avisos unidos con « · » se traducen por partes; si no, un patrón se quedaría con la línea entera.
  const done = EN[core] ?? core.split(' · ').map(one).join(' · ');
  return text.replace(core, () => done);
}

const ATTRIBUTES = ['title', 'aria-label', 'placeholder', 'data-empty'];

/** Traduce la página y sigue traduciendo lo que cambie. Guarda el original para poder volver al español. */
export function watchLanguage(root: HTMLElement, select: HTMLSelectElement): void {
  const texts = new WeakMap<Node, { es: string; shown: string }>();
  const text = (node: Node): void => {
    const current = node.nodeValue ?? '';
    const known = texts.get(node);
    const es = known && known.shown === current ? known.es : current;
    const shown = tr(es);
    texts.set(node, { es, shown });
    if (shown !== current) node.nodeValue = shown;
  };
  const originals = new WeakMap<Element, Map<string, { es: string; shown: string }>>();
  const attributes = (el: Element): void => {
    const saved = originals.get(el) ?? new Map<string, { es: string; shown: string }>();
    originals.set(el, saved);
    for (const name of ATTRIBUTES) {
      const current = el.getAttribute(name);
      if (current === null) continue;
      const known = saved.get(name);
      const es = known && known.shown === current ? known.es : current;
      const shown = tr(es);
      saved.set(name, { es, shown });
      if (shown !== current) el.setAttribute(name, shown);
    }
  };
  const visit = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) text(node);
    else if (node instanceof Element) {
      if (node.closest('script, style, textarea, [data-no-translate]')) return;
      attributes(node);
      node.childNodes.forEach(visit);
    }
  };
  const apply = (): void => {
    document.documentElement.lang = lang;
    visit(root);
    (globalThis as { AndroidSaver?: { language?: (code: string) => void } }).AndroidSaver?.language?.(lang);
  };
  select.value = lang;
  select.addEventListener('change', () => {
    lang = select.value === 'en' ? 'en' : 'es';
    try { localStorage.setItem(KEY, lang); } catch { /* sin almacenamiento */ }
    apply();
  });
  new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'childList') record.addedNodes.forEach(visit);
      else if (record.type === 'attributes') attributes(record.target as Element);
      else text(record.target);
    }
  }).observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES });
  apply();
}
