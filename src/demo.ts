/** Mapa de demostración generado en código (sin audio) para probar el playback sin archivos. */
export function demoBeatmapText(): string {
  const lines: string[] = [];
  const beat = 500;
  let t = 1500;
  let combo = 0;
  for (let i = 0; i < 48; i++) {
    const ang = i * 0.55;
    const x = Math.round(256 + 180 * Math.cos(ang) * (0.6 + 0.4 * Math.sin(i * 0.21)));
    const y = Math.round(192 + 130 * Math.sin(ang * 1.3));
    const newCombo = combo % 6 === 0 ? 4 : 0;
    combo++;
    if (i % 7 === 3) {
      const x2 = Math.round(Math.min(500, Math.max(10, x + 120 * Math.cos(ang + 1))));
      const y2 = Math.round(Math.min(370, Math.max(10, y + 120 * Math.sin(ang + 1))));
      const slides = i % 14 === 3 ? 2 : 1;
      lines.push(`${x},${y},${t},${2 | newCombo},0,L|${x2}:${y2},${slides},120`);
      t += beat * 2 * slides;
    } else if (i % 11 === 8) {
      const mx = Math.round(Math.min(480, Math.max(30, x + 60)));
      const my = Math.round(Math.min(350, Math.max(30, y - 70)));
      const ex = Math.round(Math.min(500, Math.max(10, x + 110)));
      const ey = Math.round(Math.min(370, Math.max(10, y + 10)));
      lines.push(`${x},${y},${t},${2 | newCombo},0,P|${mx}:${my}|${ex}:${ey},1,170`);
      t += beat * 2;
    } else {
      lines.push(`${x},${y},${t},${1 | newCombo},0`);
      t += beat;
    }
  }
  lines.push(`256,192,${t},${8 | 4},0,${t + 1500}`);

  return `osu file format v14

[General]
AudioFilename: none.mp3

[Metadata]
Title:Demo DroidRender
Artist:DroidRender
Creator:DroidRender
Version:Demo

[Difficulty]
HPDrainRate:5
CircleSize:4
OverallDifficulty:8
ApproachRate:9
SliderMultiplier:1.4
SliderTickRate:1

[TimingPoints]
0,${beat},4,2,0,60,1,0

[HitObjects]
${lines.join('\n')}
`;
}
