import { zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { readLayered } from '../../src/audio/mixCore';

const zip = (entries: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, new TextEncoder().encode(v)])));

describe('configuración de hitsounds por skin', () => {
  it('usa Utils.layeredHitSounds de skin.json cuando existe', async () => {
    const bytes = zip({
      'skin.ini': '[General]\nLayeredHitSounds: 1',
      'skin.json': JSON.stringify({ Utils: { layeredHitSounds: false } }),
    });
    await expect(readLayered(bytes, true)).resolves.toBe(false);
  });

  it('no deja que skin.ini contradiga a un skin.json que omite la opción', async () => {
    const bytes = zip({
      'skin.ini': '[General]\nLayeredHitSounds: 0',
      'skin.json': JSON.stringify({ Utils: {} }),
    });
    await expect(readLayered(bytes, false)).resolves.toBe(true);
  });

  it('usa LayeredHitSounds de skin.ini como fallback', async () => {
    const bytes = zip({ 'skin.ini': '[General]\nLayeredHitSounds: 0' });
    await expect(readLayered(bytes, true)).resolves.toBe(false);
  });

  it('conserva el valor predeterminado cuando no hay configuración', async () => {
    await expect(readLayered(zip({}), true)).resolves.toBe(true);
  });
});
