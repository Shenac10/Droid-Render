/**
 * Plan de audio compartido entre el reproductor interactivo (Web Audio) y el mezclador offline del worker (Node).
 * Decide QUÉ muestra suena para cada evento del calendario de hitsounds; no reproduce nada ni toca el DOM.
 * Así los dos motores no pueden divergir en la elección de muestras.
 */
import type { SoundScheduleEvent } from './session';

export type SampleSetId = 0 | 1 | 2 | 3;

/** Muestra de skin (`<set>-<nombre><índice>.wav`), sonido suelto de skin o muestra personalizada del beatmap. */
export type SampleRef =
  | { type: 'skin'; sample: string; set: SampleSetId; index: number }
  | { type: 'skinSound'; name: 'spinnerspin' | 'spinnerbonus' | 'sectionpass' | 'sectionfail' | 'combobreak' }
  | { type: 'custom'; filename: string };

export interface SoundCue {
  sample: SampleRef;
  /** 0..1 */
  volume: number;
}

export const SAMPLE_EXTENSIONS = ['.wav', '.ogg', '.mp3'] as const;

const asSet = (v: number): SampleSetId => (v === 1 || v === 2 || v === 3 ? v : 0);

/** Nombres de archivo por orden de preferencia para una muestra de skin (conjunto pedido primero, después los demás). */
export function sampleFileCandidates(sample: string, set: SampleSetId, index: number): string[] {
  const sets = set === 1 ? ['normal', 'soft', 'drum'] : set === 2 ? ['soft', 'normal', 'drum'] : set === 3 ? ['drum', 'normal', 'soft'] : ['normal', 'soft', 'drum'];
  const suffixes = index > 1 ? [String(index), ''] : [''];
  const banked = sets.flatMap((s) => suffixes.flatMap((suffix) => SAMPLE_EXTENSIONS.map((ext) => `${s}-${sample}${suffix}${ext}`)));
  // osu!droid's BankHitSampleInfo falls back to the unprefixed sample name
  // after trying the selected sample bank (and its indexed variant).
  const unprefixed = suffixes.flatMap((suffix) => SAMPLE_EXTENSIONS.map((ext) => `${sample}${suffix}${ext}`));
  return [...banked, ...unprefixed];
}

/** Nombre de la muestra que usa el bucle de un slider: whistle si el slider lo lleva, si no slide. */
export function sliderLoopSample(hitSound: number): 'sliderwhistle' | 'sliderslide' {
  return (hitSound & 2) !== 0 ? 'sliderwhistle' : 'sliderslide';
}

/** Muestras que suenan para un evento del calendario. `layered` = `LayeredHitSounds` de la skin. */
export function cuesForEvent(event: SoundScheduleEvent, layered: boolean): SoundCue[] {
  const obj = event.object;
  if (event.kind === 'storyboard') return [{ sample: { type: 'custom', filename: event.file! }, volume: event.volume ?? 1 }];
  if (event.kind === 'spinnerStart') return []; // spinnerspin es un bucle: lo manejan el reproductor y el mezclador
  if (event.kind === 'spinnerBonus') return [{ sample: { type: 'skinSound', name: 'spinnerbonus' }, volume: 1 }];

  if (event.kind === 'comboBreak') return [{ sample: { type: 'skinSound', name: 'combobreak' }, volume: 1 }];

  if (event.kind === 'sectionPass') return [{ sample: { type: 'skinSound', name: 'sectionpass' }, volume: 1 }];
  if (event.kind === 'sectionFail') return [{ sample: { type: 'skinSound', name: 'sectionfail' }, volume: 1 }];

  const slider = obj.kind === 'slider' ? obj : null;
  const edgeIndex = event.edgeIndex ?? 0;
  const isSliderEdge = !!slider && (event.kind === 'head' || event.kind === 'edge');
  const edgeSet = isSliderEdge ? slider!.edgeSampleSets[edgeIndex] : undefined;
  const rawSet = isSliderEdge ? (edgeSet?.normalSet || obj.sampleSet) : obj.sampleSet;
  const rawAddition = isSliderEdge ? (edgeSet?.additionSet || rawSet) : obj.additionSet;
  const set = asSet(rawSet);
  const addition = rawAddition === 1 || rawAddition === 2 || rawAddition === 3 ? rawAddition : set;
  const volume = obj.sampleVolume / 100;
  const skin = (sample: string, s: SampleSetId): SoundCue => ({ sample: { type: 'skin', sample, set: s, index: obj.sampleIndex }, volume });

  if (event.kind === 'tick') return [skin('slidertick', set)];

  const hitSound = isSliderEdge ? (slider!.edgeSounds[edgeIndex] ?? 0) : obj.hitSound;
  const cues: SoundCue[] = [];
  // The explicit HitSample filename replaces the base hitnormal sample.
  // LayeredHitSounds still forces that base layer; whistle/finish/clap remain additive.
  if (layered || hitSound === 0 || (hitSound & 1) !== 0) {
    if (obj.customSampleFilename) cues.push({ sample: { type: 'custom', filename: obj.customSampleFilename }, volume });
    else cues.push(skin('hitnormal', set));
  }
  if (hitSound & 2) cues.push(skin('hitwhistle', asSet(addition)));
  if (hitSound & 4) cues.push(skin('hitfinish', asSet(addition)));
  if (hitSound & 8) cues.push(skin('hitclap', asSet(addition)));
  return cues;
}
