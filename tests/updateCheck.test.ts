import { describe, expect, it } from 'vitest';
import { isNewer } from '../src/updateCheck';

describe('aviso de actualización', () => {
  it('compara versiones por número', () => {
    expect(isNewer('v0.100.0', '0.99.0')).toBe(true);
    expect(isNewer('v0.62.0', '0.62.0')).toBe(false);
    expect(isNewer('v0.61.0', '0.62.0')).toBe(false);
  });
});
