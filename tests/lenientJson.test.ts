import { describe, expect, it } from 'vitest';
import { parseLenientJson } from '../src/util/lenientJson';
import { parseSkinConfiguration } from '../src/engine/skin';

describe('skin.json tolerante', () => {
  it('ignora una llave sobrante al final', () => {
    const cfg = parseSkinConfiguration(null, '{"ComboColor":{"forceOverride":true,"colors":["#969696"]}}\n}');
    expect(cfg.comboColors).toEqual([0x969696]);
  });
  it('admite comentarios y comas finales sin tocar las cadenas', () => {
    expect(parseLenientJson('\uFEFF{ // a\n "u": "http://x,}", /* b */ "l": [1, 2,], }')).toEqual({ u: 'http://x,}', l: [1, 2] });
  });
  it('sigue rechazando un JSON roto', () => {
    expect(() => parseSkinConfiguration(null, '{"a":')).toThrow('skin.json');
  });
});
