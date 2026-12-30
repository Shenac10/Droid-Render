import { BeatmapDecoder, ModUtil } from '@rian8337/osu-base';
import { expect, it } from 'vitest';
import { buildStrain } from '../src/replay/strain';

it('calcula aim, speed y reading', () => {
  const notes = Array.from({ length: 300 }, (_, i) => `${64 + (i % 5) * 90},${64 + (i % 3) * 110},${1000 + i * 120},1,0,0:0:0:0:`).join('\n');
  const map = new BeatmapDecoder().decode(`osu file format v14\n\n[Difficulty]\nHPDrainRate:5\nCircleSize:4\nOverallDifficulty:8\nApproachRate:9\nSliderMultiplier:1.4\nSliderTickRate:1\n\n[TimingPoints]\n0,480,4,2,0,50,1,0\n\n[HitObjects]\n${notes}\n`).result;
  const s = buildStrain(map, ModUtil.deserializeMods([]));
  for (const v of [s!.aim, s!.speed, s!.reading]) expect(Math.max(...v)).toBeGreaterThan(0);
});
