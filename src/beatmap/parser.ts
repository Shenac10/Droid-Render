import { buildSliderPath, type CurveType } from './slider';
import type { Beatmap, Difficulty, HitObject, TimingPoint, Vec2 } from './types';

const DEFAULT_COLORS: [number, number, number][] = [
  [255, 192, 0],
  [0, 202, 0],
  [18, 124, 255],
  [242, 24, 57],
];

interface TimingState {
  time: number;
  beatLength: number;
  sv: number;
  sampleSet: number;
  sampleIndex: number;
  sampleVolume: number;
}

function buildTimingStates(points: TimingPoint[], defaultSampleSet: number): TimingState[] {
  const sorted = [...points].sort((a, b) => a.time - b.time);
  const states: TimingState[] = [];
  let beat = 600;
  let sampleSet = defaultSampleSet;
  let sampleIndex = 0;
  let sampleVolume = 100;
  for (const p of sorted) {
    if (p.uninherited) {
      beat = p.beatLength;
      sampleSet = p.sampleSet || defaultSampleSet; sampleIndex = p.sampleIndex; sampleVolume = p.sampleVolume;
      states.push({ time: p.time, beatLength: beat, sv: 1, sampleSet, sampleIndex, sampleVolume });
    } else {
      const mult = p.beatLength < 0 ? Math.min(10, Math.max(0.1, -100 / p.beatLength)) : 1;
      if (p.sampleSet !== 0) sampleSet = p.sampleSet;
      if (p.sampleIndex !== 0) sampleIndex = p.sampleIndex;
      sampleVolume = p.sampleVolume;
      states.push({ time: p.time, beatLength: beat, sv: mult, sampleSet, sampleIndex, sampleVolume });
    }
  }
  return states;
}

function stateAt(states: TimingState[], time: number, defaultSampleSet: number): TimingState {
  if (states.length === 0) return { time: 0, beatLength: 600, sv: 1, sampleSet: defaultSampleSet, sampleIndex: 0, sampleVolume: 100 };
  let found = states[0]!;
  for (const s of states) {
    if (s.time <= time) found = s;
    else break;
  }
  return found;
}

function parseSections(text: string): Map<string, string[]> {
  const sections = new Map<string, string[]>();
  let current = '';
  for (const rawLine of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('//')) continue;
    const m = /^\[(.+)\]$/.exec(line);
    if (m) {
      current = m[1]!;
      if (!sections.has(current)) sections.set(current, []);
      continue;
    }
    sections.get(current)?.push(line);
  }
  return sections;
}

function keyValues(lines: string[] | undefined): Map<string, string> {
  const map = new Map<string, string>();
  for (const line of lines ?? []) {
    const i = line.indexOf(':');
    if (i < 0) continue;
    map.set(line.slice(0, i).trim(), line.slice(i + 1).trim());
  }
  return map;
}

function num(map: Map<string, string>, key: string, fallback: number): number {
  const v = map.get(key);
  if (v === undefined) return fallback;
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : fallback;
}

export function parseBeatmap(text: string): Beatmap {
  const sections = parseSections(text);
  const general = keyValues(sections.get('General'));
  const meta = keyValues(sections.get('Metadata'));
  const diffKv = keyValues(sections.get('Difficulty'));

  const od = num(diffKv, 'OverallDifficulty', 5);
  const difficulty: Difficulty = {
    hp: num(diffKv, 'HPDrainRate', 5),
    cs: num(diffKv, 'CircleSize', 5),
    od,
    ar: num(diffKv, 'ApproachRate', od),
    sliderMultiplier: num(diffKv, 'SliderMultiplier', 1.4),
    sliderTickRate: num(diffKv, 'SliderTickRate', 1),
  };

  const formatVersion = Number(/osu file format v(\d+)/.exec(text)?.[1] ?? 14);
  const timingPoints: TimingPoint[] = [];
  for (const line of sections.get('TimingPoints') ?? []) {
    const f = line.split(',');
    if (f.length < 2) continue;
    const time = parseFloat(f[0]!);
    const beatLength = parseFloat(f[1]!);
    if (!Number.isFinite(time) || !Number.isFinite(beatLength)) continue;
    const uninheritedField = f[6];
    const uninherited = uninheritedField !== undefined ? uninheritedField.trim() === '1' : beatLength > 0;
    timingPoints.push({ time, beatLength, uninherited, meter: parseInt(f[2] ?? '4', 10) || 4, sampleSet: parseInt(f[3] ?? '0', 10) || 0, sampleIndex: parseInt(f[4] ?? '0', 10) || 0, sampleVolume: Number.isFinite(parseInt(f[5] ?? '', 10)) ? Math.max(0, Math.min(100, parseInt(f[5] ?? '100', 10))) : 100 });
  }
  const sampleSetName = (general.get('SampleSet') ?? 'Normal').toLowerCase();
  const defaultSampleSet = sampleSetName === 'soft' ? 2 : sampleSetName === 'drum' ? 3 : 1;
  const states = buildTimingStates(timingPoints, defaultSampleSet);

  const comboColors: [number, number, number][] = [];
  for (const line of sections.get('Colours') ?? []) {
    const m = /^Combo\d+\s*:\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(line);
    if (m) comboColors.push([+m[1]!, +m[2]!, +m[3]!]);
  }
  const colors = comboColors.length > 0 ? comboColors : DEFAULT_COLORS;
  let sliderBorderColor: number | null = null;
  for (const line of sections.get('Colours') ?? []) {
    const m = /^SliderBorder\s*:\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(line);
    if (m) sliderBorderColor = (Math.min(255, +m[1]!) << 16) | (Math.min(255, +m[2]!) << 8) | Math.min(255, +m[3]!);
  }

  let background: string | null = null;
  const videoLine = /^(?:1|Video),\s*(-?\d+)\s*,\s*"([^"]+)"/m.exec(text);
  for (const line of sections.get('Events') ?? []) {
    const m = /^(?:0|Background),\s*\d+\s*,\s*"([^"]+)"/.exec(line);
    if (m) {
      background = m[1]!;
      break;
    }
  }

  const breaks: { start: number; end: number }[] = [];
  for (const line of sections.get('Events') ?? []) {
    const f = line.split(',');
    if (f.length >= 3 && (f[0]!.trim() === '2' || f[0]!.trim() === 'Break')) {
      const start = parseInt(f[1]!, 10);
      const end = parseInt(f[2]!, 10);
      if (Number.isFinite(start) && Number.isFinite(end)) breaks.push({ start, end: Math.max(start, end) });
    }
  }

  const hitObjects: HitObject[] = [];
  let colorIndex = -1;
  let comboNumber = 0;
  for (const line of sections.get('HitObjects') ?? []) {
    const f = line.split(',');
    if (f.length < 4) continue;
    const x = parseFloat(f[0]!);
    const y = parseFloat(f[1]!);
    const time = parseFloat(f[2]!);
    const type = parseInt(f[3]!, 10);
    if (![x, y, time, type].every(Number.isFinite)) continue;

    const isCircle = (type & 1) !== 0;
    const isSlider = (type & 2) !== 0;
    const isSpinner = (type & 8) !== 0;
    if (!isCircle && !isSlider && !isSpinner) continue;

    let newCombo = (type & 4) !== 0;
    if (hitObjects.length === 0) newCombo = true;
    if (isSpinner) newCombo = true; // tras un spinner siempre empieza combo nuevo
    if (newCombo) {
      const skip = isSpinner ? 0 : (type >> 4) & 7;
      colorIndex = (colorIndex + 1 + skip) % colors.length;
      comboNumber = 1;
    } else {
      comboNumber++;
    }
    const hitSound = parseInt(f[4] ?? '0', 10) || 0;
    // HitSample: normalSet:additionSet:index:volume:filename
    const sample = (isSlider ? f[10] : isSpinner ? f[6] : f[5]) ?? '';
    const sampleParts = sample.split(':');
    const timing = stateAt(states, time, defaultSampleSet);
    const sampleSet = parseInt(sampleParts[0] ?? '0', 10) || timing.sampleSet;
    const additionSet = parseInt(sampleParts[1] ?? '0', 10) || sampleSet;
    const sampleIndex = parseInt(sampleParts[2] ?? '0', 10) || timing.sampleIndex;
    const requestedVolume = parseInt(sampleParts[3] ?? '0', 10) || timing.sampleVolume;
    const sampleVolume = Math.max(0, Math.min(100, requestedVolume));
    const customSampleFilename = (sampleParts[4] ?? '').trim();
    const base = { time, pos: { x, y }, newCombo, colorIndex: Math.max(0, colorIndex), comboNumber, hitSound, sampleSet, additionSet, sampleIndex, sampleVolume, customSampleFilename };

    if (isCircle) {
      hitObjects.push({ ...base, kind: 'circle', endTime: time });
    } else if (isSpinner) {
      const endTime = parseFloat(f[5] ?? '') || time;
      hitObjects.push({ ...base, kind: 'spinner', endTime });
    } else {
      const curve = (f[5] ?? '').split('|');
      const curveType = (curve[0] ?? 'B') as CurveType;
      const ctrl: Vec2[] = [{ x, y }];
      for (const p of curve.slice(1)) {
        const [px, py] = p.split(':');
        const cx = parseFloat(px ?? '');
        const cy = parseFloat(py ?? '');
        if (Number.isFinite(cx) && Number.isFinite(cy)) ctrl.push({ x: cx, y: cy });
      }
      const slides = Math.max(1, parseInt(f[6] ?? '1', 10) || 1);
      const pixelLength = parseFloat(f[7] ?? '0') || 0;
      const st = stateAt(states, time, defaultSampleSet);
      const velocity = 100 * difficulty.sliderMultiplier * st.sv; // px por beat
      const slideDuration = (pixelLength / velocity) * st.beatLength;
      // osu!droid (BeatmapHitObjectsParser): desde v8 la distancia entre ticks crece con el SV,
      // así que su separación en tiempo no cambia. Antes de v8 la distancia es fija.
      const tickInterval = difficulty.sliderTickRate > 0 ? st.beatLength / (difficulty.sliderTickRate * (formatVersion < 8 ? st.sv : 1)) : Infinity;
      const tickTimes: number[] = [];
      const repeatTimes: number[] = [];
      for (let span = 0; span < slides; span++) {
        if (span > 0) repeatTimes.push(time + slideDuration * span);
        for (let offset = tickInterval; Number.isFinite(tickInterval) && offset < slideDuration - 10; offset += tickInterval) {
          // In alternate spans the slider runs backwards, so its ticks also
          // occur in reverse time order (matching osu-droid's nested objects).
          const spanOffset = span % 2 === 0 ? offset : slideDuration - offset;
          tickTimes.push(time + slideDuration * span + spanOffset);
        }
      }
      tickTimes.sort((a, b) => a - b);
      const edgeSoundsRaw = f[8] ?? '';
      const edgeSounds = edgeSoundsRaw.trim()
        ? edgeSoundsRaw.split('|').map((v) => parseInt(v, 10) || 0)
        : Array.from({ length: slides + 1 }, () => hitSound);
      const edgeSampleSets = (f[9] ?? '').split('|').map((v) => {
        const [normal, addition] = v.split(':');
        return { normalSet: parseInt(normal ?? '0', 10) || 0, additionSet: parseInt(addition ?? '0', 10) || 0 };
      });
      while (edgeSounds.length < slides + 1) edgeSounds.push(0);
      while (edgeSampleSets.length < slides + 1) edgeSampleSets.push({ normalSet: 0, additionSet: 0 });
      hitObjects.push({
        ...base,
        kind: 'slider',
        slides,
        pixelLength,
        slideDuration,
        tickTimes,
        repeatTimes,
        edgeSounds,
        edgeSampleSets,
        endTime: time + slideDuration * slides,
        path: buildSliderPath(curveType, ctrl, pixelLength),
      });
    }
  }
  hitObjects.sort((a, b) => a.time - b.time);

  return {
    title: meta.get('Title') ?? '',
    artist: meta.get('Artist') ?? '',
    version: meta.get('Version') ?? '',
    creator: meta.get('Creator') ?? '',
    audioFilename: general.get('AudioFilename') ?? '',
    audioLeadIn: num(general, 'AudioLeadIn', 0),
    defaultSampleSet,
    background,
    events: /^\[Events\][\s\S]*?(?=^\[|(?![\s\S]))/m.exec(text)?.[0] ?? '',
    ...(videoLine ? { video: { file: videoLine[2]!, offset: Number(videoLine[1]) } } : {}),
    difficulty,
    timingPoints,
    comboColors: colors,
    hasCustomComboColors: comboColors.length > 0,
    sliderBorderColor,
    hitObjects,
    breaks,
  };
}

/** Tiempo de aparición previo al hit (ms) según AR. */
export function approachPreempt(ar: number): number {
  if (ar < 5) return 1200 + (600 * (5 - ar)) / 5;
  if (ar === 5) return 1200;
  return 1200 - (750 * (ar - 5)) / 5;
}

export function approachFadeIn(ar: number): number {
  if (ar < 5) return 800 + (400 * (5 - ar)) / 5;
  if (ar === 5) return 800;
  return 800 - (500 * (ar - 5)) / 5;
}

/** Radio del círculo en unidades osu!pixel. */
export function circleRadius(cs: number): number {
  return 54.4 - 4.48 * cs;
}
