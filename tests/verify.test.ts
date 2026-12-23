import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseBeatmap } from '../src/beatmap/parser';
import { decodeTickset, parseEdr } from '../src/replay/odr';
import { droidHitWindows } from '../src/replay/hitwindow';
import { md5 } from '../src/util/md5';

const osuBytes = new Uint8Array(readFileSync(new URL('./fixtures/bang-bang-class-of-09.osu', import.meta.url)));
const edr = new Uint8Array(readFileSync(new URL('./fixtures/bang-bang-rita-summers-mg_andy.edr', import.meta.url)));
const bm = parseBeatmap(new TextDecoder().decode(osuBytes));
const { replay } = parseEdr(edr);
const downs = replay.pointers.flatMap((p) => p.filter((e) => e.type === 'down'));

describe('replay real contra su beatmap (Bang Bang [Class of 09], MG_Andy)', () => {
  it('el MD5 del .osu coincide con el del replay y hay un resultado por objeto', () => {
    expect(md5(osuBytes)).toBe(replay.beatmapMD5);
    expect(replay.objects.length).toBe(bm.hitObjects.length);
  });

  it('los tiempos del replay están en tiempo de beatmap (sin escalar por la velocidad ×1.05)', () => {
    let exact = 0;
    let total = 0;
    bm.hitObjects.forEach((o, i) => {
      const r = replay.objects[i]!;
      if (o.kind === 'spinner' || Math.abs(r.accuracyMs) > 200) return;
      total++;
      if (downs.some((d) => Math.abs(d.time - (o.time + r.accuracyMs)) <= 1)) exact++;
    });
    // Con escala 1.05 el error sería de decenas de ms; aquí todos caen a ≤1 ms (redondeo).
    expect(exact / total).toBeGreaterThan(0.99);
  });

  it('las coordenadas son osu!pixels sin transformar: los 300 caen sobre el círculo', () => {
    const radius = 54.4 - 4.48 * bm.difficulty.cs;
    let inside = 0;
    let total = 0;
    bm.hitObjects.forEach((o, i) => {
      const r = replay.objects[i]!;
      if (o.kind === 'spinner' || r.grade !== 'h300') return;
      const d = downs.find((e) => Math.abs(e.time - (o.time + r.accuracyMs)) <= 1);
      if (!d) return;
      total++;
      if (Math.hypot(d.x - o.pos.x, d.y - o.pos.y) <= radius) inside++;
    });
    expect(total).toBeGreaterThan(300);
    expect(inside / total).toBeGreaterThan(0.75);
  });

  it('las ventanas de hit de droid explican los grados de los círculos', () => {
    const w = droidHitWindows(bm.difficulty.od);
    expect(w).toEqual({ h300: 50, h100: 100, h50: 200 });
    bm.hitObjects.forEach((o, i) => {
      const r = replay.objects[i]!;
      if (o.kind !== 'circle' || r.accuracyMs === 10000) return;
      const a = Math.abs(r.accuracyMs);
      if (r.grade === 'h300') expect(a).toBeLessThan(w.h300);
      else if (r.grade === 'h100') expect(a).toBeLessThan(w.h100);
      else if (r.grade === 'h50') expect(a).toBeLessThan(w.h50);
    });
  });

  it('el tickset tiene un bit por evento de slider (repeticiones + final, sin cabeza)', () => {
    for (const [i, o] of bm.hitObjects.entries()) {
      if (o.kind !== 'slider') continue;
      const r = replay.objects[i]!;
      if (r.tickBits.length === 0) continue;
      expect(r.tickset.slice(0, o.slides).every(Boolean)).toBe(r.grade === 'h300');
      expect(r.tickset.length).toBe(r.tickBits.length * 8);
    }
  });

  it('decodeTickset usa orden de BitSet de Java', () => {
    expect(decodeTickset(new Uint8Array([0b101])).slice(0, 3)).toEqual([true, false, true]);
    // dos bytes: el último byte contiene los primeros 8 eventos
    const t = decodeTickset(new Uint8Array([0b1, 0b10]));
    expect(t[1]).toBe(true);
    expect(t[8]).toBe(true);
  });
});
