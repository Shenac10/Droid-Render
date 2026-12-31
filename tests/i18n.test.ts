import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { EN } from '../src/i18n';

/** Textos que se escriben igual en los dos idiomas o son nombres propios. */
const SAME = /^(DroidRender|Droid|Render|1 · Replay|3 · Skin|Sliders|Spinner|Cursor|Original|Mods|BPM|FPS|Ripples|Aim error|Unstable rate|Storyboard|Parallax|Follow points|Slider merge|Hitsounds|Section-pass \/ Section-fail|Danser|danser|osu!droid|Snaking|Español|English|Score|DPP|▶ \/ ❚❚|−|\+|\d+(\.\d+)?( ?[xs])?|[\d\s.]*)$/;

describe('idioma', () => {
  it('todo texto visible de la página tiene traducción', () => {
    const html = readFileSync('index.html', 'utf8').replace(/<(style|script|head)\b[\s\S]*?<\/\1>/g, '');
    const texts = [
      ...[...html.matchAll(/>([^<>]+)</g)].map((m) => m[1]!),
      ...[...html.matchAll(/(?:title|aria-label|placeholder|data-empty)="([^"]+)"/g)].map((m) => m[1]!),
    ].map((s) => s.trim()).filter((s) => s && !SAME.test(s));
    expect(texts.filter((s) => !(s in EN))).toEqual([]);
  });
});

it('traduce por partes los avisos unidos', async () => {
  globalThis.location = { search: '?lang=en' } as Location;
  vi.resetModules();
  const { tr } = await import('../src/i18n');
  expect(tr('Replay de Ana · velocidad ×1.05 · mods aplicados: HD')).toBe('Replay by Ana · speed ×1.05 · mods applied: HD');
  expect(tr('Exportando · Renderizando fotograma 3 de 9 · 40 %')).toBe('Exporting · Rendering frame 3 of 9 · 40 %');
});
