import type { SliderPath } from './slider';

export interface Vec2 {
  x: number;
  y: number;
}

export interface TimingPoint {
  time: number;
  beatLength: number;
  uninherited: boolean;
  meter: number;
  sampleSet: number;
  sampleIndex: number;
  sampleVolume: number;
}

export interface Difficulty {
  hp: number;
  cs: number;
  od: number;
  ar: number;
  sliderMultiplier: number;
  sliderTickRate: number;
}

interface HitObjectBase {
  time: number;
  pos: Vec2;
  newCombo: boolean;
  /** Índice de color dentro de los colores de combo (ya con saltos aplicados). */
  colorIndex: number;
  /** Número mostrado dentro del círculo (1, 2, 3...). */
  comboNumber: number;
  /** osu hitSound bitfield: whistle=2, finish=4, clap=8. */
  hitSound: number;
  /** 0=timing point default, 1=normal, 2=soft, 3=drum. */
  sampleSet: number;
  additionSet: number;
  sampleIndex: number;
  /** 0..100; 100 means full volume after timing-point fallback. */
  sampleVolume: number;
  /** Optional custom sample filename from HitSample. */
  customSampleFilename: string;
}

export interface Circle extends HitObjectBase {
  kind: 'circle';
  endTime: number;
}

export interface Slider extends HitObjectBase {
  kind: 'slider';
  slides: number;
  pixelLength: number;
  endTime: number;
  /** Duración de una pasada (ida o vuelta) en ms. */
  slideDuration: number;
  /** Instantes de ticks interiores de cada pasada. */
  tickTimes: number[];
  /** Instantes de reversa (repeat) del slider. */
  repeatTimes: number[];
  edgeSounds: number[];
  edgeSampleSets: { normalSet: number; additionSet: number }[];
  path: SliderPath;
}

export interface Spinner extends HitObjectBase {
  kind: 'spinner';
  endTime: number;
}

export type HitObject = Circle | Slider | Spinner;

export interface Beatmap {
  title: string;
  artist: string;
  version: string;
  creator: string;
  audioFilename: string;
  audioLeadIn: number;
  defaultSampleSet: number;
  background: string | null;
  events?: string;
  video?: { file: string; offset: number };
  difficulty: Difficulty;
  timingPoints: TimingPoint[];
  comboColors: [number, number, number][];
  /** true cuando el .osu incluye su propia sección Colours/Combo*. */
  hasCustomComboColors: boolean;
  /** Color `SliderBorder` de la sección Colours del .osu (0xRRGGBB) o null si no lo define. */
  sliderBorderColor: number | null;
  hitObjects: HitObject[];
  /** Descansos ([Events] `2,inicio,fin`), en ms de beatmap. */
  breaks: { start: number; end: number }[];
}
