import { expect, it } from 'vitest';
import { fieldZoom } from '../src/engine/fieldZoom';

it('solo aleja el campo cuando algún dedo se sale de la pantalla', () => {
  expect(fieldZoom({ x: 256, y: 192 }, 1.5, 1280, 720)).toBe(1);
  const zoom = fieldZoom({ x: 497, y: 237 }, 1.5, 1280, 720);
  expect(640 - 497 * 1.5 * zoom).toBeGreaterThan(0);
  expect(fieldZoom({ x: 5000, y: 0 }, 1.5, 1280, 720)).toBe(0.7);
});
