import { expect, test } from 'bun:test';
import { defaultFlatWorldZoomForSize, getMapPerfProfile, minFlatWorldZoomForSize } from '../src/lib/globeHelpers';

test('getMapPerfProfile uses high-quality settings on fine-pointer desktop', () => {
  const profile = getMapPerfProfile({
    isTouch: false,
    devicePixelRatio: 3,
    hardwareConcurrency: 12,
    deviceMemory: 16,
  });
  expect(profile.isTouch).toBe(false);
  expect(profile.isLowEnd).toBe(false);
  expect(profile.globePixelRatio).toBe(2);
  expect(profile.globeAntialias).toBe(true);
  expect(profile.geoJsonTolerance).toBe(0.45);
  expect(profile.waveFrameIntervalMs).toBe(16);
  expect(profile.leafletSmoothFactor).toBe(1.1);
  expect(profile.leafletCanvasPadding).toBe(0.5);
  expect(profile.leafletCanvasRatio).toBe(2);
});

test('getMapPerfProfile caps DPR, canvas padding, and wave fps on standard touch devices', () => {
  const profile = getMapPerfProfile({
    isTouch: true,
    devicePixelRatio: 3,
    hardwareConcurrency: 8,
    deviceMemory: 8,
  });
  expect(profile.isTouch).toBe(true);
  expect(profile.isLowEnd).toBe(false);
  expect(profile.globePixelRatio).toBe(1.5);
  expect(profile.globeAntialias).toBe(true);
  expect(profile.geoJsonTolerance).toBe(0.75);
  expect(profile.waveFrameIntervalMs).toBe(33);
  expect(profile.leafletSmoothFactor).toBe(1.6);
  expect(profile.leafletCanvasPadding).toBe(0.25);
  expect(profile.leafletCanvasRatio).toBe(1.5);
});

test('getMapPerfProfile disables antialias and lowers DPR further on low-end mobile devices', () => {
  const profile = getMapPerfProfile({
    isTouch: true,
    devicePixelRatio: 2.5,
    hardwareConcurrency: 4,
    deviceMemory: 4,
  });
  expect(profile.isTouch).toBe(true);
  expect(profile.isLowEnd).toBe(true);
  expect(profile.globePixelRatio).toBe(1.25);
  expect(profile.globeAntialias).toBe(false);
  expect(profile.waveFrameIntervalMs).toBe(33);
  expect(profile.leafletCanvasPadding).toBe(0.25);
  expect(profile.leafletCanvasRatio).toBe(1.5);
});

test('flat world zoom helpers allow full world zoom-out on mobile and desktop', () => {
  expect(minFlatWorldZoomForSize(390)).toBe(0);
  expect(defaultFlatWorldZoomForSize(390)).toBeCloseTo(0.35, 5);
  expect(minFlatWorldZoomForSize(1280)).toBeLessThanOrEqual(1.15);
  expect(defaultFlatWorldZoomForSize(1280)).toBeLessThanOrEqual(1.6);
  expect(defaultFlatWorldZoomForSize(1280)).toBeGreaterThan(minFlatWorldZoomForSize(1280));
});
