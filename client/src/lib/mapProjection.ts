import type { Feature, FeatureCollection, Geometry, Position } from 'geojson';
import type { PathOptions } from 'leaflet';

export type MapProjectionMode = 'globe' | 'flat';

export const WORLD_BASEMAP_TILE_URLS = {
  light: 'https://gisco-services.ec.europa.eu/maps/tiles/OSMBlossomBackground/EPSG3857/{z}/{x}/{y}.png',
  dark: 'https://gisco-services.ec.europa.eu/maps/tiles/OSMDarkGrayBackground/EPSG3857/{z}/{x}/{y}.png',
} as const;

export function adaptCountryStyleForBasemap(
  base: PathOptions,
  opts: {
    isDark: boolean;
    isMarked: boolean;
    isCorrect: boolean;
    isAvailable: boolean;
  },
): PathOptions {
  if (opts.isCorrect) {
    return {
      ...base,
      fillOpacity: 0.78,
      color: opts.isDark ? '#86efac' : base.color,
      weight: 2.2,
      opacity: 1,
    };
  }
  if (opts.isMarked) {
    return {
      ...base,
      fillOpacity: opts.isDark
        ? Math.min(typeof base.fillOpacity === 'number' ? base.fillOpacity : 0.74, 0.66)
        : Math.min(typeof base.fillOpacity === 'number' ? base.fillOpacity : 0.72, 0.58),
      weight: opts.isDark ? 1.8 : 1.7,
      opacity: opts.isDark ? 0.98 : 0.96,
    };
  }
  if (opts.isAvailable) {
    return {
      ...base,
      fillColor: opts.isDark ? '#d9c9a5' : '#decb9f',
      fillOpacity: opts.isDark ? 0.22 : 0.14,
      color: opts.isDark ? '#cbb992' : '#3f3424',
      weight: opts.isDark ? 1.2 : 1.15,
      opacity: opts.isDark ? 0.88 : 0.85,
    };
  }
  return {
    ...base,
    fillColor: opts.isDark ? '#475569' : '#cfc5ad',
    fillOpacity: opts.isDark ? 0.28 : 0.22,
    color: opts.isDark ? '#64748b' : '#756850',
    weight: opts.isDark ? 0.85 : 0.8,
    opacity: opts.isDark ? 0.72 : 0.65,
  };
}

export const MAP_PROJECTION_STORAGE_KEY = 'countrydle-map-projection';

export function canUseGlobeMap(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    const attrs: WebGLContextAttributes = { failIfMajorPerformanceCaveat: true };
    const gl =
      canvas.getContext('webgl2', attrs) ||
      canvas.getContext('webgl', attrs) ||
      canvas.getContext('experimental-webgl', attrs);
    if (!gl || !(gl instanceof WebGLRenderingContext || (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext))) {
      return false;
    }
    const ext = gl.getExtension('WEBGL_lose_context');
    if (ext) {
      ext.loseContext();
    }
    return true;
  } catch {
    return false;
  }
}

export function getInitialProjectionMode(): MapProjectionMode {
  if (typeof window === 'undefined') return 'flat';
  try {
    const saved = window.localStorage.getItem(MAP_PROJECTION_STORAGE_KEY);
    if (saved === 'flat') return 'flat';
    if (saved === 'globe') return canUseGlobeMap() ? 'globe' : 'flat';
  } catch {
    // Ignore storage access errors.
  }
  return canUseGlobeMap() ? 'globe' : 'flat';
}

export function saveProjectionMode(mode: MapProjectionMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MAP_PROJECTION_STORAGE_KEY, mode);
  } catch {
    // Ignore storage access errors.
  }
}

export function shiftGeometryLng(geom: Geometry, offsetLng: number): Geometry {
  const shiftRing = (ring: Position[]): Position[] =>
    ring.map(([lng, lat]) => [lng + offsetLng, lat]);
  if (geom.type === 'Polygon') {
    return { type: 'Polygon', coordinates: geom.coordinates.map(shiftRing) };
  }
  if (geom.type === 'MultiPolygon') {
    return {
      type: 'MultiPolygon',
      coordinates: geom.coordinates.map((poly) => poly.map(shiftRing)),
    };
  }
  return geom;
}

export function wrapWorldFeatureCollection(data: FeatureCollection): FeatureCollection {
  const features: Feature[] = [...data.features];
  for (const feature of data.features) {
    if (!feature.geometry) continue;
    features.push({
      ...feature,
      geometry: shiftGeometryLng(feature.geometry, -360),
    });
    features.push({
      ...feature,
      geometry: shiftGeometryLng(feature.geometry, 360),
    });
  }
  return { type: 'FeatureCollection', features };
}
