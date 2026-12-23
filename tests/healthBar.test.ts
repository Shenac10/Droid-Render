import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseBeatmap } from '../src/beatmap/parser';
import { parseEdr } from '../src/replay/odr';
import { applyModsToMap, computeModEffects } from '../src/replay/mods';
import { buildStatTimeline, hpAt } from '../src/replay/gameplayStats';
import { EPIC_CUTOFF, fillTint, healthBarState, smoothedFill } from '../src/engine/healthBar';

const base = parseBeatmap(readFileSync(new URL('./fixtures/bang-bang-class-of-09.osu', import.meta.url), 'utf8'));
const { replay } = parseEdr(new Uint8Array(readFileSync(new URL('./fixtures/bang-bang-rita-summers-mg_andy.edr', import.meta.url))));
const fx = computeModEffects(base.difficulty, replay.mods);
const map = applyModsToMap(base, fx);
const tl = buildStatTimeline(map, replay, replay.mods, fx);

describe('línea de tiempo de HP (StatisticV2 + drenaje)', () => {
  it('empieza en 1 y se mantiene siempre en [0, 1]', () => {
    expect(hpAt(tl, -1e9)).toBe(1);
    for (let t = 0; t < 200000; t += 250) {
      const hp = hpAt(tl, t);
      expect(hp).toBeGreaterThanOrEqual(0);
      expect(hp).toBeLessThanOrEqual(1);
    }
  });

  it('un replay que no suspendió termina con HP > 0', () => {
    expect(tl.final.hp).toBeGreaterThan(0);
  });

  it('registra un onNoteHit por círculo, slider y spinner con resultado, en orden cronológico', () => {
    const judged = replay.objects.filter((o, i) => i < map.hitObjects.length && o.grade !== 'unknown').length;
    expect(tl.noteHits.length).toBe(judged);
    for (let i = 1; i < tl.noteHits.length; i++) expect(tl.noteHits[i]!.time).toBeGreaterThanOrEqual(tl.noteHits[i - 1]!.time);
    for (const h of tl.noteHits) expect(h.hp).toBeGreaterThanOrEqual(0);
  });

  it('el HP baja con el drenaje entre golpes y sube con un 300', () => {
    const hit = tl.hpGainTimes[Math.floor(tl.hpGainTimes.length / 2)]!;
    expect(hpAt(tl, hit + 0.001)).toBeGreaterThanOrEqual(hpAt(tl, hit - 0.001));
  });
});

describe('estado de la barra de vida (HUDHealthBar)', () => {
  const hit = tl.noteHits[Math.floor(tl.noteHits.length / 3)]!;

  it('se oculta durante los descansos del beatmap y no fuera de ellos', () => {
    const b = map.breaks[0]!;
    expect(healthBarState(tl, (b.start + b.end) / 2, fx.rate, map.breaks).visible).toBe(false);
    expect(healthBarState(tl, b.end + 1, fx.rate, map.breaks).visible).toBe(true);
    expect(healthBarState(tl, b.start - 1, fx.rate, map.breaks).visible).toBe(true);
  });

  it('bulge: 1,4 en el golpe y vuelve a 1 a los 0,2 s (tiempo real)', () => {
    const s0 = healthBarState(tl, hit.time, fx.rate, []);
    expect(s0.bulge).toBeCloseTo(1.4, 9);
    const sEnd = healthBarState(tl, hit.time + 200 * fx.rate + 1, fx.rate, []);
    expect(sEnd.bulge).toBeLessThan(1.4);
    const sLate = healthBarState(tl, hit.time + 400 * fx.rate, fx.rate, []);
    // Puede haber otro golpe posterior; solo exigimos que nunca supere 1,4 ni baje de 1.
    expect(sLate.bulge).toBeGreaterThanOrEqual(1);
    expect(sLate.bulge).toBeLessThanOrEqual(1.4);
  });

  it('destello: dura 0,12 s, es aditivo (épico) solo con hp ≥ 0,5 y crece hasta 2× / 1,6×', () => {
    const s = healthBarState(tl, hit.time, fx.rate, []);
    expect(s.explode).not.toBeNull();
    expect(s.explode!.alpha).toBeCloseTo(1, 9);
    expect(s.explode!.scale).toBeCloseTo(1, 9);
    expect(s.explode!.epic).toBe(hit.hp >= EPIC_CUTOFF);
    const half = healthBarState(tl, hit.time + 60 * fx.rate, fx.rate, []);
    if (half.explode) {
      expect(half.explode.alpha).toBeCloseTo(0.5, 6);
      expect(half.explode.scale).toBeCloseTo(1 + ((half.explode.epic ? 2 : 1.6) - 1) * 0.5, 6);
    }
  });

  it('el relleno suavizado converge al HP cuando no hay cambios y es determinista', () => {
    const quiet = hit.time + 5; // el drenaje es lento: el relleno sigue al HP muy de cerca
    const a = smoothedFill(tl, quiet + 3000, fx.rate);
    const b = smoothedFill(tl, quiet + 3000, fx.rate);
    expect(a).toBe(b);
    expect(Math.abs(a - hpAt(tl, quiet + 3000))).toBeLessThan(0.05);
  });

  it('el relleno no salta de golpe: tras una caída de HP va por detrás del HP real y lo alcanza', () => {
    const drop = tl.noteHits.find((h, i) => i > 0 && h.hp < hpAt(tl, h.time - 1) - 0.03);
    expect(drop).toBeDefined(); // el replay de prueba tiene fallos/100 que bajan el HP más de 3 puntos
    const justAfter = drop!.time + 1;
    expect(smoothedFill(tl, justAfter, fx.rate)).toBeGreaterThan(hpAt(tl, justAfter));
    // Con el HP quieto, el relleno converge (el siguiente cambio puede estar lejos; se prueba en un tramo sin golpes).
    const next = tl.noteHits.find((h) => h.time > drop!.time + 1500);
    if (next) {
      const probe = Math.min(next.time - 1, drop!.time + 1000);
      const gap = Math.abs(smoothedFill(tl, probe, fx.rate) - hpAt(tl, probe));
      expect(gap).toBeLessThan(0.1);
    }
  });

  it('color del relleno (applyFillColor): rojo bajo 0,2, negro→blanco hasta 0,5, blanco después', () => {
    expect(fillTint(0)).toEqual({ r: 1, gb: 0 });
    expect(fillTint(0.2 - 1e-9).r).toBeCloseTo(0, 6);
    expect(fillTint(0.2)).toEqual({ r: 0.4, gb: 0.4 });
    expect(fillTint(0.5)).toEqual({ r: 1, gb: 1 });
    expect(fillTint(1)).toEqual({ r: 1, gb: 1 });
  });
});
