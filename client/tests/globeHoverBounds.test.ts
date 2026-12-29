import { expect, test } from 'bun:test';
import { isScreenPointOnGlobe } from '../src/lib/globeHelpers';

test('isScreenPointOnGlobe prefers transform.isPointOnMapSurface when available', () => {
  const onGlobe = {
    transform: { isPointOnMapSurface: () => true },
    unproject: () => ({ lng: 0, lat: 0 }),
    project: () => ({ x: 999, y: 999 }),
  };
  const offGlobe = {
    transform: { isPointOnMapSurface: () => false },
    unproject: () => ({ lng: 0, lat: 0 }),
    project: () => ({ x: 100, y: 100 }),
  };

  expect(isScreenPointOnGlobe(onGlobe, { x: 100, y: 100 })).toBe(true);
  expect(isScreenPointOnGlobe(offGlobe, { x: 100, y: 100 })).toBe(false);
});

test('isScreenPointOnGlobe falls back to project(unproject) round-trip tolerance', () => {
  const clampedOffGlobe = {
    unproject: () => ({ lng: 10, lat: 20 }),
    project: () => ({ x: 120, y: 100 }),
  };
  const onSurface = {
    unproject: () => ({ lng: 10, lat: 20 }),
    project: () => ({ x: 101.5, y: 98.5 }),
  };

  expect(isScreenPointOnGlobe(onSurface, { x: 100, y: 100 })).toBe(true);
  expect(isScreenPointOnGlobe(clampedOffGlobe, { x: 100, y: 100 })).toBe(false);
});
