import type { LngLatBoundsLike } from 'maplibre-gl';
import type { Feature, FeatureCollection, Geometry, Position } from 'geojson';
import { MAP_THEME } from './mapTheme';

export const DEFAULT_WORLD_CENTER: [number, number] = [12, 22];
export const EOX_SATELLITE_TILE_URL =
  'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg';

export function defaultWorldZoomForSize(width: number, height: number): number {
  const minDim = Math.max(240, Math.min(width, height));
  return Math.max(0.1, Math.min(1.9, Math.log2(minDim / 316)));
}

export function minWorldZoomForSize(width: number, height: number): number {
  return Math.max(0, defaultWorldZoomForSize(width, height) - 0.55);
}

export function minFlatWorldZoomForSize(width: number, _height?: number): number {
  return Math.max(0, Math.min(1.15, Math.log2(Math.max(320, width) / 600)));
}

export function defaultFlatWorldZoomForSize(width: number, height?: number): number {
  return Math.max(0.25, Math.min(1.6, minFlatWorldZoomForSize(width, height) + 0.35));
}

export function regionalZoomForSize(
  width: number,
  height: number,
  leafletZoom: number,
  leafletMinZoom: number,
): { zoom: number; minZoom: number } {
  const minDim = Math.max(280, Math.min(width, height));
  const viewportAdjust = Math.log2(minDim / 740);
  const zoom = Math.max(0.25, Math.min(6.2, leafletZoom - 1.2 + viewportAdjust));
  const floorFromConfig = Math.max(0.1, leafletMinZoom - 1.3 + viewportAdjust * 0.85);
  const minZoom = Math.max(0.1, Math.min(zoom - 0.35, floorFromConfig));
  return { zoom, minZoom };
}

export function getGlobePalette(isDark: boolean) {
  return isDark
    ? {
        backdrop: 'radial-gradient(circle at 50% 50%, #1d2b3a 0%, #121b26 52%, #090e14 100%)',
        ocean: '#1b2633',
        graticule: '#7a8fa6',
        graticuleOpacity: 0.24,
        reference: '#d9be8c',
        referenceOpacity: 0.76,
        hoverFill: '#f8fafc',
        hoverFillOpacity: 0.14,
        hoverStroke: '#f8fafc',
        sky: {
          'sky-color': '#1d2d40',
          'horizon-color': '#56718a',
          'fog-color': '#14202d',
          'sky-horizon-blend': 0.55,
          'horizon-fog-blend': 0.65,
          'fog-ground-blend': 0.35,
          'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.5, 5, 0.18, 6.5, 0],
        },
      }
    : {
        backdrop:
          'radial-gradient(circle at 78% 16%, rgba(255, 252, 240, 0.32) 0%, rgba(255, 252, 240, 0) 36%), linear-gradient(180deg, #6fa8dc 0%, #98c6ea 36%, #c9e2f5 72%, #eaf4fc 100%)',
        ocean: '#dce7ef',
        graticule: '#6e6450',
        graticuleOpacity: 0.24,
        reference: '#7a5f3b',
        referenceOpacity: 0.72,
        hoverFill: MAP_THEME.controls.strongInk,
        hoverFillOpacity: 0.12,
        hoverStroke: MAP_THEME.controls.strongInk,
        sky: {
          'atmosphere-blend': 0,
        },
      };
}

export function buildGraticuleGeoJson(): FeatureCollection {
  const features: Feature[] = [];
  for (const lat of [-60, -30, 30, 60]) {
    const coords: Position[] = [];
    for (let lng = -179.9; lng <= 179.9; lng += 3) {
      coords.push([lng, lat]);
    }
    coords.push([179.9, lat]);
    features.push({
      type: 'Feature',
      properties: { kind: 'lat' },
      geometry: { type: 'LineString', coordinates: coords },
    });
  }
  for (const lng of [-150, -120, -90, -60, -30, 30, 60, 90, 120, 150]) {
    const coords: Position[] = [];
    for (let lat = -82; lat <= 84.6; lat += 2) {
      coords.push([lng, lat]);
    }
    features.push({
      type: 'Feature',
      properties: { kind: 'lon' },
      geometry: { type: 'LineString', coordinates: coords },
    });
  }
  return { type: 'FeatureCollection', features };
}

export function buildReferenceLinesGeoJson(): FeatureCollection {
  const equator: Position[] = [];
  for (let lng = -179.9; lng <= 179.9; lng += 3) {
    equator.push([lng, 0]);
  }
  equator.push([179.9, 0]);
  const primeMeridian: Position[] = [];
  const antiMeridian: Position[] = [];
  for (let lat = -82; lat <= 84.6; lat += 2) {
    primeMeridian.push([0, lat]);
    antiMeridian.push([179.99, lat]);
  }
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { name: 'Equator' },
        geometry: { type: 'LineString', coordinates: equator },
      },
      {
        type: 'Feature',
        properties: { name: 'Prime Meridian' },
        geometry: { type: 'LineString', coordinates: primeMeridian },
      },
      {
        type: 'Feature',
        properties: { name: 'Antimeridian 180' },
        geometry: { type: 'LineString', coordinates: antiMeridian },
      },
    ],
  };
}

function ringBounds(ring: Position[]): [number, number, number, number] {
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const [lng, lat] of ring) {
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }
  return [minLng, minLat, maxLng, maxLat];
}

function ringAreaEstimate(ring: Position[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[i + 1];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) * 0.5;
}

export function featureFocusBounds(geom: Geometry | null | undefined): LngLatBoundsLike | null {
  if (!geom) return null;
  const candidateRings: Position[][] = [];
  if (geom.type === 'Polygon' && geom.coordinates[0]) {
    candidateRings.push(geom.coordinates[0]);
  } else if (geom.type === 'MultiPolygon') {
    for (const poly of geom.coordinates) {
      if (poly[0]) candidateRings.push(poly[0]);
    }
  }
  if (candidateRings.length === 0) return null;

  let best = candidateRings[0];
  let bestArea = ringAreaEstimate(best);
  for (let i = 1; i < candidateRings.length; i++) {
    const area = ringAreaEstimate(candidateRings[i]);
    if (area > bestArea) {
      bestArea = area;
      best = candidateRings[i];
    }
  }
  const [minLng, minLat, maxLng, maxLat] = ringBounds(best);
  if (!Number.isFinite(minLng) || !Number.isFinite(maxLng)) return null;
  return [
    [minLng, minLat],
    [maxLng, maxLat],
  ];
}

export function collectionFocusBounds(geoJson: FeatureCollection): LngLatBoundsLike | null {
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;

  const visitRing = (ring: Position[]) => {
    for (const [lng, lat] of ring) {
      if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
  };

  for (const feature of geoJson.features) {
    const geom = feature.geometry;
    if (!geom) continue;
    if (geom.type === 'Polygon' && geom.coordinates[0]) {
      visitRing(geom.coordinates[0]);
    } else if (geom.type === 'MultiPolygon') {
      for (const poly of geom.coordinates) {
        if (poly[0]) visitRing(poly[0]);
      }
    }
  }

  if (!Number.isFinite(minLng) || !Number.isFinite(maxLng)) return null;
  return [
    [minLng, minLat],
    [maxLng, maxLat],
  ];
}

export function featureCentroidLng(geom: Geometry | null | undefined): number {
  const bounds = featureFocusBounds(geom);
  if (Array.isArray(bounds) && Array.isArray(bounds[0]) && Array.isArray(bounds[1])) {
    return (Number(bounds[0][0]) + Number(bounds[1][0])) * 0.5;
  }
  return 0;
}

export function normalizeGlobeName(name: string): string {
  return name.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
}

export interface GlobeSurfaceCheckMap {
  transform?: {
    // MapLibre's Point class implements { x, y } with extra methods; keep contravariant checks compatible.
    isPointOnMapSurface?: (point: never) => boolean;
  };
  unproject: (point: [number, number]) => { lng: number; lat: number };
  project: (lngLat: { lng: number; lat: number }) => { x: number; y: number };
}

export interface MapPerfProfile {
  isTouch: boolean;
  isLowEnd: boolean;
  globePixelRatio: number;
  globeAntialias: boolean;
  geoJsonTolerance: number;
  geoJsonBuffer: number;
  waveFrameIntervalMs: number;
  leafletSmoothFactor: number;
  leafletCanvasPadding: number;
  leafletCanvasRatio: number;
}

export interface MapPerfOverrides {
  isTouch?: boolean;
  devicePixelRatio?: number;
  hardwareConcurrency?: number;
  deviceMemory?: number;
}

export function getMapPerfProfile(overrides?: MapPerfOverrides): MapPerfProfile {
  const hasWindow = typeof window !== 'undefined';
  const isTouch =
    overrides?.isTouch ??
    (hasWindow
      ? (typeof window.matchMedia === 'function' &&
          window.matchMedia('(hover: none) and (pointer: coarse)').matches) ||
        window.innerWidth < 768
      : false);
  const dpr =
    overrides?.devicePixelRatio ?? (hasWindow ? window.devicePixelRatio || 1 : 1);
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { deviceMemory?: number }) : undefined;
  const cores = overrides?.hardwareConcurrency ?? nav?.hardwareConcurrency;
  const memory = overrides?.deviceMemory ?? nav?.deviceMemory;
  const isLowEnd =
    isTouch &&
    ((typeof cores === 'number' && cores > 0 && cores <= 4) ||
      (typeof memory === 'number' && memory > 0 && memory <= 4));

  return {
    isTouch,
    isLowEnd,
    globePixelRatio: isLowEnd ? Math.min(dpr, 1.25) : isTouch ? Math.min(dpr, 1.5) : Math.min(dpr, 2),
    globeAntialias: !isLowEnd,
    geoJsonTolerance: isTouch ? 0.75 : 0.45,
    geoJsonBuffer: 64,
    waveFrameIntervalMs: isTouch ? 33 : 16,
    leafletSmoothFactor: isTouch ? 1.6 : 1.1,
    leafletCanvasPadding: isTouch ? 0.25 : 0.5,
    leafletCanvasRatio: isTouch ? Math.min(dpr, 1.5) : Math.min(dpr, 2),
  };
}

export function isScreenPointOnGlobe(
  map: GlobeSurfaceCheckMap,
  point: { x: number; y: number },
): boolean {
  if (typeof map.transform?.isPointOnMapSurface === 'function') {
    return Boolean(map.transform.isPointOnMapSurface(point as never));
  }
  const projected = map.project(map.unproject([point.x, point.y]));
  return Math.hypot(projected.x - point.x, projected.y - point.y) <= 4;
}
