import { describe, expect, it } from 'vitest';
import { approachPreempt, circleRadius, parseBeatmap } from '../src/beatmap/parser';
import { buildSliderPath } from '../src/beatmap/slider';

const OSU = `osu file format v14

[General]
AudioFilename: audio.mp3

[Metadata]
Title:Test
Artist:Me
Creator:Me
Version:Easy

[Difficulty]
HPDrainRate:5
CircleSize:4
OverallDifficulty:7
ApproachRate:9
SliderMultiplier:1.4
SliderTickRate:1

[Events]
0,0,"bg.jpg",0,0

[TimingPoints]
0,500,4,2,0,60,1,0
2000,-50,4,2,0,60,0,0

[Colours]
Combo1 : 10,20,30
Combo2 : 40,50,60

[HitObjects]
100,100,1000,5,0
200,100,1500,1,0
300,100,2000,6,0,L|400:100,1,100
256,192,4000,12,0,6000
`;

describe('parseBeatmap', () => {
  const bm = parseBeatmap(OSU);

  it('lee metadata y dificultad', () => {
    expect(bm.title).toBe('Test');
    expect(bm.audioFilename).toBe('audio.mp3');
    expect(bm.difficulty.cs).toBe(4);
    expect(bm.difficulty.ar).toBe(9);
    expect(bm.background).toBe('bg.jpg');
  });

  it('lee objetos y combos', () => {
    expect(bm.hitObjects.map((o) => o.kind)).toEqual(['circle', 'circle', 'slider', 'spinner']);
    expect(bm.hitObjects.map((o) => o.comboNumber)).toEqual([1, 2, 1, 1]);
    // el primero y el slider (bit 4 + sin skip) inician combos; colores rotan entre 2
    expect(bm.hitObjects[0]!.colorIndex).toBe(0);
    expect(bm.hitObjects[2]!.colorIndex).toBe(1);
  });

  it('calcula la duración del slider con SV heredado', () => {
    const s = bm.hitObjects[2]!;
    if (s.kind !== 'slider') throw new Error('no es slider');
    // velocidad = 100*1.4*2 = 280 px/beat; 100px => 100/280 beats * 500ms
    expect(s.slideDuration).toBeCloseTo((100 / 280) * 500, 5);
    expect(s.endTime).toBeCloseTo(2000 + (100 / 280) * 500, 5);
    expect(s.path.length).toBeCloseTo(100, 5);
  });

  it('lee el endTime del spinner', () => {
    const sp = bm.hitObjects[3]!;
    expect(sp.kind).toBe('spinner');
    expect(sp.endTime).toBe(6000);
  });

  it('desde v8 el SV no cambia la separación en tiempo de los ticks', () => {
    const slider = parseBeatmap(OSU.replace('L|400:100,1,100', 'L|600:100,1,300')).hitObjects[2]!;
    if (slider.kind !== 'slider') throw new Error('no es slider');
    expect(slider.tickTimes).toHaveLength(1);
    expect(slider.tickTimes[0]).toBeCloseTo(2500, 5);
  });

  it('calcula ticks y lee sonidos/sample sets de cada borde del slider', () => {
    const custom = parseBeatmap(OSU.replace(/osu file format v\d+/, 'osu file format v7').replace(
      'L|400:100,1,100',
      'L|600:100,2,300,0|2|4,1:2|2:3|3:1',
    ));
    const slider = custom.hitObjects[2]!;
    if (slider.kind !== 'slider') throw new Error('no es slider');
    expect(slider.tickTimes).toHaveLength(4);
    // En la segunda span el slider vuelve: sus ticks se reflejan desde el final.
    const duration = slider.slideDuration;
    expect(slider.tickTimes[0]).toBeCloseTo(2250, 5);
    expect(slider.tickTimes[1]).toBeCloseTo(2500, 5);
    expect(slider.tickTimes[2]).toBeCloseTo(2000 + duration + (duration - 500), 5);
    expect(slider.tickTimes[3]).toBeCloseTo(2000 + duration + (duration - 250), 5);
    expect(slider.repeatTimes).toHaveLength(1);
    expect(slider.edgeSounds).toEqual([0, 2, 4]);
    expect(slider.edgeSampleSets).toEqual([
      { normalSet: 1, additionSet: 2 },
      { normalSet: 2, additionSet: 3 },
      { normalSet: 3, additionSet: 1 },
    ]);
  });

  it('lee flags de hitsound y sets de muestra del objeto', () => {
    const custom = parseBeatmap(OSU.replace(
      '100,100,1000,5,0',
      '100,100,1000,5,14,0:3:2:70:',
    ));
    const circle = custom.hitObjects[0]!;
    expect(circle.hitSound).toBe(14); // whistle + finish + clap
    expect(circle.sampleSet).toBe(2);
    expect(circle.additionSet).toBe(3);
    expect(circle.sampleIndex).toBe(2);
  });


  it('hereda el hitsound del slider cuando edgeSounds está vacío', () => {
    const custom = parseBeatmap(OSU.replace(
      '300,100,2000,6,0,L|400:100,1,100',
      '300,100,2000,6,2,L|400:100,1,100,,,0:0:0:0:',
    ));
    const slider = custom.hitObjects[2]!;
    if (slider.kind !== 'slider') throw new Error('no es slider');
    expect(slider.edgeSounds).toEqual([2, 2]);
  });


  it('respeta el volumen heredado de timing points y el volumen explícito del objeto', () => {
    const source = OSU
      .replace('0,500,4,2,0,60,1,0', '0,500,4,2,0,35,1,0')
      .replace('100,100,1000,5,0', '100,100,1000,5,0,0:0:0:0:')
      .replace('200,100,1500,1,0', '200,100,1500,1,0,0:0:0:72:');
    const custom = parseBeatmap(source);
    expect(custom.hitObjects[0]!.sampleVolume).toBe(35);
    expect(custom.hitObjects[1]!.sampleVolume).toBe(72);
  });

  it('conserva el nombre de una muestra personalizada del HitSample', () => {
    const custom = parseBeatmap(OSU.replace(
      '100,100,1000,5,0',
      '100,100,1000,5,2,0:0:0:65:custom/hit-finish.wav',
    ));
    expect(custom.hitObjects[0]!.customSampleFilename).toBe('custom/hit-finish.wav');
    expect(custom.hitObjects[0]!.sampleVolume).toBe(65);
  });

  it('usa General.SampleSet cuando el timing point deja el sample set en 0', () => {
    const custom = parseBeatmap(OSU.replace('AudioFilename: audio.mp3', 'AudioFilename: audio.mp3\nSampleSet: Soft').replace('0,500,4,2,0,60,1,0', '0,500,4,0,0,60,1,0'));
    expect(custom.defaultSampleSet).toBe(2);
    expect(custom.hitObjects[0]!.sampleSet).toBe(2);
  });
});

describe('fórmulas de dificultad', () => {
  it('preempt', () => {
    expect(approachPreempt(5)).toBe(1200);
    expect(approachPreempt(10)).toBe(450);
    expect(approachPreempt(0)).toBe(1800);
  });
  it('radio', () => {
    expect(circleRadius(4)).toBeCloseTo(36.48, 5);
  });
});

describe('sliders', () => {
  it('lineal con longitud recortada', () => {
    const p = buildSliderPath('L', [{ x: 0, y: 0 }, { x: 200, y: 0 }], 100);
    expect(p.length).toBeCloseTo(100, 5);
    expect(p.positionAt(0.5).x).toBeCloseTo(50, 5);
  });

  it('extiende si pixelLength es mayor', () => {
    const p = buildSliderPath('L', [{ x: 0, y: 0 }, { x: 50, y: 0 }], 100);
    expect(p.length).toBeCloseTo(100, 5);
    expect(p.positionAt(1).x).toBeCloseTo(100, 5);
  });

  it('perfect circle pasa por el punto medio', () => {
    // semicírculo de radio 50 centrado en (50,0): (0,0) -> (50,50) -> (100,0)
    const len = Math.PI * 50;
    const p = buildSliderPath('P', [{ x: 0, y: 0 }, { x: 50, y: 50 }, { x: 100, y: 0 }], len);
    const mid = p.positionAt(0.5);
    expect(mid.x).toBeCloseTo(50, 0);
    expect(mid.y).toBeCloseTo(50, 0);
    expect(p.length).toBeCloseTo(len, 3);
  });

  it('perfect circle colineal cae a bezier recto', () => {
    const p = buildSliderPath('P', [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 }], 100);
    expect(p.positionAt(0.5).y).toBeCloseTo(0, 5);
    expect(p.length).toBeCloseTo(100, 3);
  });

  it('bezier con ancla roja se parte en segmentos', () => {
    const p = buildSliderPath(
      'B',
      [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }],
      200,
    );
    expect(p.positionAt(0.5).x).toBeCloseTo(100, 3);
    expect(p.positionAt(0.5).y).toBeCloseTo(0, 3);
    expect(p.positionAt(1).y).toBeCloseTo(100, 3);
  });

  it('catmull genera un camino continuo', () => {
    const p = buildSliderPath('C', [{ x: 0, y: 0 }, { x: 50, y: 30 }, { x: 100, y: 0 }], 90);
    expect(p.length).toBeCloseTo(90, 3);
    expect(p.points.length).toBeGreaterThan(10);
  });
});
