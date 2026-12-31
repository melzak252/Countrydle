import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import maplibregl, {
  type GeoJSONSource,
  type MapLayerMouseEvent,
  type StyleSpecification,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Feature, FeatureCollection } from 'geojson';
import type { MapInteractionState } from '../lib/mapMarkings';
import {
  buildGraticuleGeoJson,
  buildReferenceLinesGeoJson,
  DEFAULT_WORLD_CENTER,
  defaultWorldZoomForSize,
  defaultFlatWorldZoomForSize,
  featureCentroidLng,
  featureFocusBounds,
  getGlobePalette,
  getMapPerfProfile,
  isScreenPointOnGlobe,
  minFlatWorldZoomForSize,
  minWorldZoomForSize,
  normalizeGlobeName,
  regionalZoomForSize,
} from '../lib/globeHelpers';
import { adaptCountryStyleForBasemap, WORLD_BASEMAP_TILE_URLS, type MapProjectionMode } from '../lib/mapProjection';
import { getCountryFeatureStyle, getRegionFeatureStyle, MAP_THEME } from '../lib/mapTheme';
import { useThemeStore } from '../stores/themeStore';
import GlobeBackdropArt from './GlobeBackdropArt';

interface WorldGlobeMapProps {
  geoJsonData: FeatureCollection;
  eligibleNames?: ReadonlySet<string>;
  featureNameProp?: string;
  useRegionStyle?: boolean;
  initialCenter?: [number, number];
  initialLeafletZoom?: number;
  minLeafletZoom?: number;
  maxZoom?: number;
  interaction: MapInteractionState;
  revealedName?: string;
  showReferenceLines: boolean;
  hideUnlistedTooltips?: boolean;
  visibleRegionNames?: readonly string[];
  onCountryClick?: (name: string) => void;
  resetNonce: number;
  focusCorrectNonce: number;
  zoomInNonce: number;
  zoomOutNonce: number;
  onWebGLError?: () => void;
  interactive?: boolean;
  cameraTarget?: { center: [number, number]; zoom: number; duration?: number } | null;
  projectionMode?: MapProjectionMode;
  projectPointRef?: MutableRefObject<((lngLat: [number, number]) => { x: number; y: number } | null) | null>;
}

interface HoverTooltipState {
  name: string;
  sub: string;
  x: number;
  y: number;
}

interface FeaturePaintState {
  fillColor: string;
  fillOpacity: number;
  strokeColor: string;
  strokeWidth: number;
  strokeOpacity: number;
  isMarked: boolean;
  isAvailable: boolean;
  isCorrect: boolean;
}

function createMarkStripeImage(isDark: boolean): { width: number; height: number; data: Uint8Array } {
  const width = 16;
  const height = 16;
  const data = new Uint8Array(width * height * 4);
  const [r, g, b, a] = isDark ? [148, 197, 173, 100] : [42, 89, 66, 95];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if ((x + y) % 8 < 2) {
        const idx = (y * width + x) * 4;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = a;
      }
    }
  }
  return { width, height, data };
}

function lerpHexColor(fromHex: string, toHex: string, t: number): string {
  if (
    fromHex.length !== 7 ||
    toHex.length !== 7 ||
    fromHex[0] !== '#' ||
    toHex[0] !== '#'
  ) {
    return t < 0.5 ? fromHex : toHex;
  }
  const fr = parseInt(fromHex.slice(1, 3), 16);
  const fg = parseInt(fromHex.slice(3, 5), 16);
  const fb = parseInt(fromHex.slice(5, 7), 16);
  const tr = parseInt(toHex.slice(1, 3), 16);
  const tg = parseInt(toHex.slice(3, 5), 16);
  const tb = parseInt(toHex.slice(5, 7), 16);
  if ([fr, fg, fb, tr, tg, tb].some((v) => Number.isNaN(v))) {
    return t < 0.5 ? fromHex : toHex;
  }
  const r = Math.round(fr + (tr - fr) * t);
  const g = Math.round(fg + (tg - fg) * t);
  const b = Math.round(fb + (tb - fb) * t);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function paintStatesEqual(a: FeaturePaintState, b: FeaturePaintState): boolean {
  return (
    a.fillColor === b.fillColor &&
    Math.abs(a.fillOpacity - b.fillOpacity) < 0.002 &&
    a.strokeColor === b.strokeColor &&
    Math.abs(a.strokeWidth - b.strokeWidth) < 0.01 &&
    Math.abs(a.strokeOpacity - b.strokeOpacity) < 0.002 &&
    a.isMarked === b.isMarked &&
    a.isAvailable === b.isAvailable &&
    a.isCorrect === b.isCorrect
  );
}

function getFeatureName(feature: Feature | undefined, propName: string): string | undefined {
  const val = feature?.properties?.[propName];
  return typeof val === 'string' && val.trim().length > 0 ? val : undefined;
}

function isCorrectFeature(
  feature: Feature | undefined,
  propName: string,
  targetName?: string,
): boolean {
  const name = getFeatureName(feature, propName);
  return Boolean(
    name &&
      targetName &&
      name.localeCompare(targetName, undefined, { sensitivity: 'base' }) === 0,
  );
}

function computeZoomRange(
  width: number,
  height: number,
  initialLeafletZoom?: number,
  minLeafletZoom?: number,
  projectionMode: MapProjectionMode = 'globe',
): { zoom: number; minZoom: number } {
  if (initialLeafletZoom !== undefined && minLeafletZoom !== undefined) {
    const regional = regionalZoomForSize(width, height, initialLeafletZoom, minLeafletZoom);
    return projectionMode === 'flat'
      ? { zoom: regional.zoom, minZoom: Math.max(0, regional.minZoom - 0.5) }
      : regional;
  }
  if (projectionMode === 'flat') {
    return {
      zoom: defaultFlatWorldZoomForSize(width, height),
      minZoom: minFlatWorldZoomForSize(width, height),
    };
  }
  return {
    zoom: defaultWorldZoomForSize(width, height),
    minZoom: minWorldZoomForSize(width, height),
  };
}

function toFeaturePaintState(
  feature: Feature,
  options: {
    eligibleNames?: ReadonlySet<string>;
    featureNameProp: string;
    useRegionStyle: boolean;
    interaction: MapInteractionState;
    isDark: boolean;
    revealedName?: string;
  },
) {
  const { eligibleNames, featureNameProp, useRegionStyle, interaction, isDark, revealedName } = options;
  const rawName = getFeatureName(feature, featureNameProp);
  const normKey = rawName ? normalizeGlobeName(rawName) : '';
  const upperKey = rawName ? rawName.toUpperCase() : '';
  const isAvailable = Boolean(rawName) && (eligibleNames ? eligibleNames.has(normKey) : true);
  const isCorrect = isAvailable && isCorrectFeature(feature, featureNameProp, revealedName);
  const hasManual = isAvailable && Boolean(interaction.entityMarkings[upperKey]);
  const hasAuto =
    isAvailable &&
    interaction.showAutoMarkings !== false &&
    Boolean(interaction.autoEntityMarkings?.[normKey] ?? interaction.autoEntityMarkings?.[upperKey]);

  const base = useRegionStyle
    ? getRegionFeatureStyle(
        rawName,
        interaction.entityMarkings,
        revealedName,
        interaction.autoEntityMarkings,
        interaction.showAutoMarkings !== false,
      )
    : getCountryFeatureStyle(
        feature,
        eligibleNames ?? new Set<string>(),
        interaction.entityMarkings,
        revealedName,
        interaction.autoEntityMarkings,
        interaction.showAutoMarkings !== false,
      );

  const style = adaptCountryStyleForBasemap(base, {
    isDark,
    isAvailable,
    isCorrect,
    isMarked: hasManual || hasAuto,
  });
  return {
    fillColor: typeof style.fillColor === 'string' ? style.fillColor : MAP_THEME.countries.available.fillColor,
    fillOpacity: typeof style.fillOpacity === 'number' ? style.fillOpacity : 0.18,
    strokeColor: typeof style.color === 'string' ? style.color : MAP_THEME.countries.available.color,
    strokeWidth: typeof style.weight === 'number' ? style.weight : 1.15,
    strokeOpacity: typeof style.opacity === 'number' ? style.opacity : 0.85,
    isMarked: hasManual || hasAuto || isCorrect,
    isAvailable,
    isCorrect,
  };
}

export default function WorldGlobeMap({
  geoJsonData,
  eligibleNames,
  featureNameProp = 'SOVEREIGNT',
  useRegionStyle = false,
  initialCenter = DEFAULT_WORLD_CENTER,
  initialLeafletZoom,
  minLeafletZoom,
  maxZoom = 9.5,
  interaction,
  revealedName,
  showReferenceLines,
  hideUnlistedTooltips = false,
  visibleRegionNames,
  onCountryClick,
  resetNonce,
  focusCorrectNonce,
  zoomInNonce,
  zoomOutNonce,
  onWebGLError,
  interactive = true,
  cameraTarget = null,
  projectionMode = 'globe',
  projectPointRef,
}: WorldGlobeMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const mapReadyRef = useRef(false);
  const hoveredIdsRef = useRef<number[]>([]);
  const hoveredKeyRef = useRef<string | null>(null);
  const prevPaintRef = useRef<Map<number, FeaturePaintState>>(new Map());
  const prevAutoRef = useRef<Record<string, string>>({});
  const prevShowAutoRef = useRef<boolean>(interaction.showAutoMarkings !== false);
  const animRafRef = useRef<number | null>(null);
  const lastResetNonceRef = useRef(resetNonce);
  const lastFocusNonceRef = useRef(focusCorrectNonce);
  const lastZoomInNonceRef = useRef(zoomInNonce);
  const lastZoomOutNonceRef = useRef(zoomOutNonce);
  const [tooltip, setTooltip] = useState<HoverTooltipState | null>(null);
  const [isGlobeZoomedOut, setIsGlobeZoomedOut] = useState(true);
  const perf = useMemo(() => getMapPerfProfile(), []);
  const theme = useThemeStore((state) => state.theme);
  const isDark = theme === 'dark';
  const palette = getGlobePalette(isDark);

  const visibleNameSet = useMemo(
    () => new Set((visibleRegionNames ?? []).map((name) => normalizeGlobeName(name))),
    [visibleRegionNames],
  );

  const indexedGeoJson = useMemo<FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: geoJsonData.features.map((feature, idx) => ({
        ...feature,
        id: idx + 1,
      })),
    }),
    [geoJsonData],
  );

  const featureIdsByName = useMemo(() => {
    const map = new Map<string, number[]>();
    for (const feature of indexedGeoJson.features) {
      const name = getFeatureName(feature, featureNameProp);
      if (!name || typeof feature.id !== 'number') continue;
      const key = normalizeGlobeName(name);
      const list = map.get(key);
      if (list) {
        list.push(feature.id);
      } else {
        map.set(key, [feature.id]);
      }
    }
    return map;
  }, [indexedGeoJson, featureNameProp]);

  const initialGeoJsonRef = useRef(indexedGeoJson);
  const initialDarkRef = useRef(isDark);
  const initialCenterRef = useRef(initialCenter);
  const initialZoomConfigRef = useRef({ initialLeafletZoom, minLeafletZoom, maxZoom });
  const initialInteractiveRef = useRef(interactive);
  const initialProjectionRef = useRef<MapProjectionMode>(projectionMode);
  const graticuleGeoJson = useMemo(() => buildGraticuleGeoJson(), []);
  const referenceLinesGeoJson = useMemo(() => buildReferenceLinesGeoJson(), []);

  const currentRef = useRef({
    eligibleNames,
    featureNameProp,
    useRegionStyle,
    initialCenter,
    initialLeafletZoom,
    minLeafletZoom,
    interaction,
    revealedName,
    onCountryClick,
    onWebGLError,
    cameraTarget,
    projectionMode,
    projectPointRef,
    showReferenceLines,
    hideUnlistedTooltips,
    visibleNameSet,
    indexedGeoJson,
    featureIdsByName,
    isDark,
  });
  useLayoutEffect(() => {
    currentRef.current = {
      eligibleNames,
      featureNameProp,
      useRegionStyle,
      initialCenter,
      initialLeafletZoom,
      minLeafletZoom,
      interaction,
      revealedName,
      onCountryClick,
      onWebGLError,
      cameraTarget,
      projectionMode,
      projectPointRef,
      showReferenceLines,
      hideUnlistedTooltips,
      visibleNameSet,
      indexedGeoJson,
      featureIdsByName,
      isDark,
    };
  }, [
    eligibleNames,
    featureNameProp,
    useRegionStyle,
    initialCenter,
    initialLeafletZoom,
    minLeafletZoom,
    interaction,
    revealedName,
    onCountryClick,
    onWebGLError,
    cameraTarget,
    projectionMode,
    projectPointRef,
    showReferenceLines,
    hideUnlistedTooltips,
    visibleNameSet,
    indexedGeoJson,
    featureIdsByName,
    isDark,
  ]);

  const applyAllFeatureStates = (map: maplibregl.Map, animate = false) => {
    const {
      indexedGeoJson: data,
      eligibleNames: eligible,
      featureNameProp: propName,
      useRegionStyle: regionStyle,
      interaction: inter,
      revealedName: revealed,
      isDark: darkMode,
    } = currentRef.current;

    if (animRafRef.current !== null) {
      cancelAnimationFrame(animRafRef.current);
      animRafRef.current = null;
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const prevMap = prevPaintRef.current;
    const nextShowAuto = inter.showAutoMarkings !== false;
    const nextAuto = nextShowAuto ? (inter.autoEntityMarkings ?? {}) : {};
    const prevShowAuto = prevShowAutoRef.current;
    const prevAuto = prevAutoRef.current;
    const shouldAnimate = animate && !prefersReducedMotion && prevMap.size > 0;

    if (!shouldAnimate) {
      const nextMap = new Map<number, FeaturePaintState>();
      for (let i = 0; i < data.features.length; i++) {
        const feature = data.features[i];
        const id = feature.id;
        if (typeof id !== 'number') continue;
        const nextState = toFeaturePaintState(feature, {
          eligibleNames: eligible,
          featureNameProp: propName,
          useRegionStyle: regionStyle,
          interaction: inter,
          isDark: darkMode,
          revealedName: revealed,
        });
        map.setFeatureState({ source: 'countries', id }, { ...nextState });
        nextMap.set(id, nextState);
      }
      prevPaintRef.current = nextMap;
      prevAutoRef.current = { ...(inter.autoEntityMarkings ?? {}) };
      prevShowAutoRef.current = nextShowAuto;
      return;
    }

    const entries: Array<{
      id: number;
      from: FeaturePaintState;
      to: FeaturePaintState;
      lng: number;
      kind: 'in' | 'out';
      delayMs: number;
      durationMs: number;
      lastOpacity: number;
      lastT: number;
      done: boolean;
    }> = [];
    for (let i = 0; i < data.features.length; i++) {
      const feature = data.features[i];
      const id = feature.id;
      if (typeof id !== 'number') continue;
      const to = toFeaturePaintState(feature, {
        eligibleNames: eligible,
        featureNameProp: propName,
        useRegionStyle: regionStyle,
        interaction: inter,
        isDark: darkMode,
        revealedName: revealed,
      });
      const from = prevMap.get(id);
      const rawName = getFeatureName(feature, propName);
      const normKey = rawName ? normalizeGlobeName(rawName) : '';
      const upperKey = rawName ? rawName.toUpperCase() : '';
      const hasManual = Boolean(rawName && inter.entityMarkings[upperKey]);
      const isCorrect = isCorrectFeature(feature, propName, revealed);
      const nextAutoColor = normKey ? (nextAuto[normKey] ?? nextAuto[upperKey]) : undefined;
      const prevAutoColor = prevShowAuto && normKey ? (prevAuto[normKey] ?? prevAuto[upperKey]) : undefined;
      const isNewAutoMark = !hasManual && !isCorrect && Boolean(nextAutoColor) && nextAutoColor !== prevAutoColor;
      const isUnhighlight = Boolean(from) && from!.isMarked && !to.isMarked;

      if (!from || (!isNewAutoMark && !isUnhighlight) || paintStatesEqual(from, to)) {
        map.setFeatureState({ source: 'countries', id }, { ...to });
        prevMap.set(id, to);
        continue;
      }
      entries.push({
        id,
        from,
        to,
        lng: featureCentroidLng(feature.geometry),
        kind: isUnhighlight ? 'out' : 'in',
        delayMs: 0,
        durationMs: isUnhighlight ? 320 : 400,
        lastOpacity: from.fillOpacity,
        lastT: 0,
        done: false,
      });
    }

    prevAutoRef.current = { ...(inter.autoEntityMarkings ?? {}) };
    prevShowAutoRef.current = nextShowAuto;

    if (entries.length === 0) return;

    const inEntries = entries.filter((e) => e.kind === 'in');
    const outEntries = entries.filter((e) => e.kind === 'out');

    if (inEntries.length === 1) {
      inEntries[0].durationMs = 420;
    } else if (inEntries.length > 1) {
      inEntries.sort((a, b) => a.lng - b.lng);
      const totalStaggerMs = Math.min(2600, (inEntries.length - 1) * 160);
      for (let idx = 0; idx < inEntries.length; idx++) {
        inEntries[idx].delayMs = (idx / (inEntries.length - 1)) * totalStaggerMs;
      }
    }

    if (outEntries.length > 1) {
      outEntries.sort((a, b) => a.lng - b.lng);
      const totalOutStaggerMs = Math.min(620, (outEntries.length - 1) * 26);
      for (let idx = 0; idx < outEntries.length; idx++) {
        outEntries[idx].delayMs = (idx / (outEntries.length - 1)) * totalOutStaggerMs;
      }
    }

    const startTime = performance.now();
    let lastFrameNow = 0;
    const step = (now: number) => {
      if (!mapReadyRef.current) {
        animRafRef.current = null;
        return;
      }
      if (lastFrameNow !== 0 && now - lastFrameNow < perf.waveFrameIntervalMs) {
        animRafRef.current = requestAnimationFrame(step);
        return;
      }
      lastFrameNow = now;
      const elapsed = now - startTime;
      let pending = false;

      for (const entry of entries) {
        if (entry.done) continue;
        const localElapsed = elapsed - entry.delayMs;
        if (localElapsed <= 0) {
          pending = true;
          continue;
        }
        const t = Math.min(1, localElapsed / entry.durationMs);
        const eased = 1 - Math.pow(1 - t, 2.2);

        let frameState: FeaturePaintState;
        if (t >= 1) {
          frameState = entry.to;
          entry.done = true;
        } else if (entry.to.isMarked) {
          const startFillOp = entry.from.isMarked
            ? Math.min(entry.from.fillOpacity, 0.14)
            : 0;
          const startStrokeOp = entry.from.isMarked
            ? Math.min(entry.from.strokeOpacity, 0.35)
            : 0.15;
          frameState = {
            fillColor: entry.to.fillColor,
            fillOpacity: startFillOp + (entry.to.fillOpacity - startFillOp) * eased,
            strokeColor: entry.to.strokeColor,
            strokeWidth: entry.to.strokeWidth,
            strokeOpacity: startStrokeOp + (entry.to.strokeOpacity - startStrokeOp) * eased,
            isMarked: true,
            isAvailable: entry.to.isAvailable,
            isCorrect: entry.to.isCorrect,
          };
        } else {
          frameState = {
            fillColor: lerpHexColor(entry.from.fillColor, entry.to.fillColor, eased),
            fillOpacity: entry.from.fillOpacity + (entry.to.fillOpacity - entry.from.fillOpacity) * eased,
            strokeColor: lerpHexColor(entry.from.strokeColor, entry.to.strokeColor, eased),
            strokeWidth: entry.from.strokeWidth + (entry.to.strokeWidth - entry.from.strokeWidth) * eased,
            strokeOpacity: entry.from.strokeOpacity + (entry.to.strokeOpacity - entry.from.strokeOpacity) * eased,
            isMarked: true,
            isAvailable: entry.to.isAvailable,
            isCorrect: entry.to.isCorrect,
          };
        }

        if (
          entry.done ||
          t - entry.lastT >= 0.05 ||
          Math.abs(frameState.fillOpacity - entry.lastOpacity) >= 0.025
        ) {
          entry.lastOpacity = frameState.fillOpacity;
          entry.lastT = t;
          map.setFeatureState({ source: 'countries', id: entry.id }, { ...frameState });
          prevMap.set(entry.id, frameState);
        }
        if (!entry.done) pending = true;
      }

      if (pending) {
        animRafRef.current = requestAnimationFrame(step);
      } else {
        animRafRef.current = null;
      }
    };

    animRafRef.current = requestAnimationFrame(step);
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const initWidth = container.clientWidth || window.innerWidth;
    const initHeight = container.clientHeight || window.innerHeight;
    const { zoom: initialZoom, minZoom: initialMinZoom } = computeZoomRange(
      initWidth,
      initHeight,
      initialZoomConfigRef.current.initialLeafletZoom,
      initialZoomConfigRef.current.minLeafletZoom,
      initialProjectionRef.current,
    );
    const initialPalette = getGlobePalette(initialDarkRef.current);
    const initIsFlat = initialProjectionRef.current === 'flat';
    const style: StyleSpecification = {
      version: 8,
      projection: { type: initIsFlat ? 'mercator' : 'globe' },
      sky: (initIsFlat ? { 'atmosphere-blend': 0 } : initialPalette.sky) as NonNullable<StyleSpecification['sky']>,
      sources: {
        'basemap-light': {
          type: 'raster',
          tiles: [WORLD_BASEMAP_TILE_URLS.light],
          tileSize: 256,
          maxzoom: 18,
        },
        'basemap-dark': {
          type: 'raster',
          tiles: [WORLD_BASEMAP_TILE_URLS.dark],
          tileSize: 256,
          maxzoom: 18,
        },
        graticule: { type: 'geojson', data: graticuleGeoJson, maxzoom: 6, tolerance: 1, buffer: 32 },
        referenceLines: { type: 'geojson', data: referenceLinesGeoJson, maxzoom: 6, tolerance: 1, buffer: 32 },
        countries: {
          type: 'geojson',
          data: initialGeoJsonRef.current,
          maxzoom: perf.isTouch ? 8 : 10,
          tolerance: perf.geoJsonTolerance,
          buffer: perf.geoJsonBuffer,
        },
      },
      layers: [
        {
          id: 'ocean-bg',
          type: 'background',
          paint: { 'background-color': initialPalette.ocean },
        },
        {
          id: 'basemap-light-layer',
          type: 'raster',
          source: 'basemap-light',
          layout: { visibility: initialDarkRef.current ? 'none' : 'visible' },
          paint: { 'raster-opacity': 0.96, 'raster-fade-duration': 0 },
        },
        {
          id: 'basemap-dark-layer',
          type: 'raster',
          source: 'basemap-dark',
          layout: { visibility: initialDarkRef.current ? 'visible' : 'none' },
          paint: {
            'raster-opacity': 0.96,
            'raster-fade-duration': 0,
            'raster-brightness-min': 0.16,
            'raster-brightness-max': 1.0,
            'raster-contrast': 0.08,
            'raster-saturation': 0.12,
          },
        },
        {
          id: 'graticule-lines',
          type: 'line',
          source: 'graticule',
          paint: {
            'line-color': initialPalette.graticule,
            'line-width': 0.8,
            'line-opacity': initialPalette.graticuleOpacity,
          },
        },
        {
          id: 'countries-fill',
          type: 'fill',
          source: 'countries',
          paint: {
            'fill-color': ['coalesce', ['feature-state', 'fillColor'], '#d9c9a5'],
            'fill-opacity': [
              'case',
              ['boolean', ['feature-state', 'isCorrect'], false],
              0,
              ['coalesce', ['feature-state', 'fillOpacity'], 0.18],
            ],
          },
        },
        {
          id: 'countries-correct-fill',
          type: 'fill',
          source: 'countries',
          paint: {
            'fill-color': ['coalesce', ['feature-state', 'fillColor'], MAP_THEME.countries.correct.fillColor],
            'fill-opacity': [
              'case',
              ['boolean', ['feature-state', 'isCorrect'], false],
              ['coalesce', ['feature-state', 'fillOpacity'], 0.78],
              0,
            ],
          },
        },
        ...(perf.isTouch
          ? []
          : [
              {
                id: 'countries-hover-fill',
                type: 'fill' as const,
                source: 'countries',
                paint: {
                  'fill-color': initialPalette.hoverFill,
                  'fill-opacity': ['case', ['boolean', ['feature-state', 'hovered'], false], initialPalette.hoverFillOpacity, 0] as maplibregl.ExpressionSpecification,
                },
              },
            ]),
        {
          id: 'countries-line',
          type: 'line',
          source: 'countries',
          paint: {
            'line-color': ['coalesce', ['feature-state', 'strokeColor'], MAP_THEME.countries.available.color],
            'line-width': ['coalesce', ['feature-state', 'strokeWidth'], 1.15],
            'line-opacity': ['coalesce', ['feature-state', 'strokeOpacity'], 0.9],
          },
        },
        {
          id: 'countries-marked-line',
          type: 'line',
          source: 'countries',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': ['coalesce', ['feature-state', 'strokeColor'], MAP_THEME.countries.available.color],
            'line-width': ['coalesce', ['feature-state', 'strokeWidth'], 1.5],
            'line-opacity': [
              'case',
              [
                'all',
                ['boolean', ['feature-state', 'isMarked'], false],
                ['!', ['boolean', ['feature-state', 'isCorrect'], false]],
              ],
              ['coalesce', ['feature-state', 'strokeOpacity'], 0.95],
              0,
            ],
          },
        },
        ...(perf.isTouch
          ? []
          : [
              {
                id: 'countries-hover-line',
                type: 'line' as const,
                source: 'countries',
                layout: { 'line-join': 'round' as const, 'line-cap': 'round' as const },
                paint: {
                  'line-color': initialPalette.hoverStroke,
                  'line-width': 2.3,
                  'line-opacity': ['case', ['boolean', ['feature-state', 'hovered'], false], 1, 0] as maplibregl.ExpressionSpecification,
                },
              },
            ]),
        {
          id: 'countries-correct-line',
          type: 'line',
          source: 'countries',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': ['coalesce', ['feature-state', 'strokeColor'], MAP_THEME.countries.correct.color],
            'line-width': ['coalesce', ['feature-state', 'strokeWidth'], 2.2],
            'line-opacity': [
              'case',
              ['boolean', ['feature-state', 'isCorrect'], false],
              ['coalesce', ['feature-state', 'strokeOpacity'], 1],
              0,
            ],
          },
        },
        {
          id: 'reference-lines',
          type: 'line',
          source: 'referenceLines',
          layout: { visibility: currentRef.current.showReferenceLines ? 'visible' : 'none' },
          paint: {
            'line-color': initialPalette.reference,
            'line-width': 1.35,
            'line-opacity': initialPalette.referenceOpacity,
            'line-dasharray': [5, 5],
          },
        },
      ],
    };

    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container,
        style,
        center: initialCenterRef.current,
        zoom: initialZoom,
        minZoom: initialMinZoom,
        maxZoom: initialZoomConfigRef.current.maxZoom,
        interactive: initialInteractiveRef.current,
        pixelRatio: perf.globePixelRatio,
        fadeDuration: 0,
        renderWorldCopies: true,
        pitchWithRotate: false,
        dragRotate: false,
        touchPitch: false,
        attributionControl: false,
        canvasContextAttributes: {
          antialias: perf.globeAntialias,
          powerPreference: perf.isTouch ? 'default' : 'high-performance',
        },
      });
    } catch {
      currentRef.current.onWebGLError?.();
      return;
    }

    mapRef.current = map;
    mapReadyRef.current = false;

    const canvas = map.getCanvas();
    const handleContextLost = (event: Event) => {
      event.preventDefault();
      currentRef.current.onWebGLError?.();
    };
    canvas.addEventListener('webglcontextlost', handleContextLost, false);

    map.on('error', (event) => {
      if (event?.error && /webgl/i.test(String(event.error.message || event.error))) {
        currentRef.current.onWebGLError?.();
      }
    });

    const isFinePointer = () =>
      typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

    const clearHover = () => {
      if (hoveredIdsRef.current.length > 0 && mapReadyRef.current) {
        for (const hid of hoveredIdsRef.current) {
          map.setFeatureState({ source: 'countries', id: hid }, { hovered: false });
        }
      }
      hoveredIdsRef.current = [];
      hoveredKeyRef.current = null;
      setTooltip(null);
      map.getCanvas().style.cursor = initialInteractiveRef.current
        ? currentRef.current.interaction.isMarkMode
          ? 'crosshair'
          : 'grab'
        : 'default';
    };

    map.on('load', () => {
      mapReadyRef.current = true;
      if (currentRef.current.projectPointRef) {
        currentRef.current.projectPointRef.current = (lngLat: [number, number]) => {
          const m = mapRef.current;
          if (!m || !mapReadyRef.current) return null;
          const pt = m.project(lngLat);
          if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return null;
          return { x: pt.x, y: pt.y };
        };
      }
      if (!initialInteractiveRef.current) {
        map.getCanvas().style.cursor = 'default';
      } else if (currentRef.current.interaction.isMarkMode) {
        map.getCanvas().style.cursor = 'crosshair';
      }
      if (!map.hasImage('mark-mode-stripes-light')) {
        map.addImage('mark-mode-stripes-light', createMarkStripeImage(false));
      }
      if (!map.hasImage('mark-mode-stripes-dark')) {
        map.addImage('mark-mode-stripes-dark', createMarkStripeImage(true));
      }
      if (!map.getLayer('countries-mark-mode-pattern')) {
        map.addLayer(
          {
            id: 'countries-mark-mode-pattern',
            type: 'fill',
            source: 'countries',
            layout: {
              visibility: currentRef.current.interaction.isMarkMode ? 'visible' : 'none',
            },
            paint: {
              'fill-pattern': currentRef.current.isDark
                ? 'mark-mode-stripes-dark'
                : 'mark-mode-stripes-light',
              'fill-opacity': [
                'case',
                [
                  'all',
                  ['boolean', ['feature-state', 'isAvailable'], false],
                  ['!', ['boolean', ['feature-state', 'isMarked'], false]],
                ],
                0.85,
                0,
              ],
            },
          },
          'countries-line',
        );
      }
      if (currentRef.current.cameraTarget) {
        map.jumpTo({
          center: currentRef.current.cameraTarget.center,
          zoom: currentRef.current.cameraTarget.zoom,
        });
      }
      setIsGlobeZoomedOut(map.getZoom() < 4.4);
      map.setLayoutProperty(
        'reference-lines',
        'visibility',
        currentRef.current.showReferenceLines ? 'visible' : 'none',
      );
      applyAllFeatureStates(map);
    });

    const handleZoom = () => {
      const zoomedOut = map.getZoom() < 4.4;
      setIsGlobeZoomedOut((prev) => (prev === zoomedOut ? prev : zoomedOut));
    };
    map.on('zoomend', handleZoom);
    map.on('zoomstart', clearHover);

    const isEligible = (name: string) =>
      currentRef.current.eligibleNames
        ? currentRef.current.eligibleNames.has(normalizeGlobeName(name))
        : true;

    const handleClick = (event: MapLayerMouseEvent) => {
      if (currentRef.current.projectionMode === 'globe' && !isScreenPointOnGlobe(map, event.point)) return;
      const feature = event.features?.[0];
      const name = getFeatureName(feature, currentRef.current.featureNameProp);
      if (!name) return;
      if (!isEligible(name) || isCorrectFeature(feature, currentRef.current.featureNameProp, currentRef.current.revealedName)) {
        return;
      }
      currentRef.current.interaction.handleEntityMapClick(name.toUpperCase(), false);
      currentRef.current.onCountryClick?.(name);
      setTooltip(null);
    };

    const handleContextMenu = (event: MapLayerMouseEvent) => {
      event.preventDefault();
      if (currentRef.current.projectionMode === 'globe' && !isScreenPointOnGlobe(map, event.point)) return;
      const feature = event.features?.[0];
      const name = getFeatureName(feature, currentRef.current.featureNameProp);
      if (!name) return;
      if (!isEligible(name) || isCorrectFeature(feature, currentRef.current.featureNameProp, currentRef.current.revealedName)) {
        return;
      }
      currentRef.current.interaction.handleEntityMapClick(name.toUpperCase(), true);
    };

    const handleMouseMove = (event: MapLayerMouseEvent) => {
      if (!isFinePointer()) return;
      if (currentRef.current.projectionMode === 'globe' && !isScreenPointOnGlobe(map, event.point)) {
        clearHover();
        return;
      }
      const feature = event.features?.[0];
      const name = getFeatureName(feature, currentRef.current.featureNameProp);
      if (!feature || !name || !isEligible(name)) {
        clearHover();
        return;
      }

      const hoverKey = normalizeGlobeName(name);
      if (hoveredKeyRef.current !== hoverKey) {
        if (hoveredIdsRef.current.length > 0 && mapReadyRef.current) {
          for (const hid of hoveredIdsRef.current) {
            map.setFeatureState({ source: 'countries', id: hid }, { hovered: false });
          }
        }
        const nextIds =
          currentRef.current.featureIdsByName.get(hoverKey) ??
          (typeof feature.id === 'number' ? [feature.id] : []);
        hoveredKeyRef.current = hoverKey;
        hoveredIdsRef.current = nextIds;
        if (mapReadyRef.current) {
          for (const nid of nextIds) {
            map.setFeatureState({ source: 'countries', id: nid }, { hovered: true });
          }
        }
      }

      map.getCanvas().style.cursor = currentRef.current.interaction.isMarkMode ? 'crosshair' : 'pointer';
      if (
        currentRef.current.hideUnlistedTooltips &&
        !currentRef.current.visibleNameSet.has(hoverKey)
      ) {
        setTooltip(null);
        return;
      }
      const admin = feature.properties?.ADMIN;
      const hasDistinctAdmin = typeof admin === 'string' && admin.trim().length > 0 && admin !== name;
      setTooltip({
        name: hasDistinctAdmin ? admin : name,
        sub: hasDistinctAdmin ? ` (${name})` : '',
        x: event.point.x,
        y: event.point.y,
      });
    };

    const handleMapMouseMove = (event: maplibregl.MapMouseEvent) => {
      if (currentRef.current.projectionMode === 'globe' && !isScreenPointOnGlobe(map, event.point)) {
        clearHover();
      }
    };

    if (initialInteractiveRef.current) {
      map.on('click', 'countries-fill', handleClick);
      map.on('contextmenu', 'countries-fill', handleContextMenu);
      if (!perf.isTouch) {
        map.on('mousemove', 'countries-fill', handleMouseMove);
        map.on('mousemove', handleMapMouseMove);
        map.on('mouseleave', 'countries-fill', clearHover);
      }
      map.on('dragstart', clearHover);
    }

    let lastWidth = initWidth;
    let lastHeight = initHeight;
    let resizeTimer: number | undefined;
    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver((entries) => {
            for (const entry of entries) {
              const { width, height } = entry.contentRect;
              if (Math.abs(width - lastWidth) > 3 || Math.abs(height - lastHeight) > 3) {
                const crossedBreakpoint = (lastWidth >= 768) !== (width >= 768);
                lastWidth = width;
                lastHeight = height;
                window.clearTimeout(resizeTimer);
                resizeTimer = window.setTimeout(() => {
                  map.resize();
                  const { zoom: nextZoom, minZoom: nextMinZoom } = computeZoomRange(
                    width,
                    height,
                    currentRef.current.initialLeafletZoom,
                    currentRef.current.minLeafletZoom,
                    currentRef.current.projectionMode,
                  );
                  map.setMinZoom(nextMinZoom);
                  if (crossedBreakpoint && map.getZoom() < 4.4) {
                    map.setZoom(nextZoom);
                  }
                }, 80);
              }
            }
          })
        : null;
    observer?.observe(container);

    return () => {
      window.clearTimeout(resizeTimer);
      if (animRafRef.current !== null) {
        cancelAnimationFrame(animRafRef.current);
        animRafRef.current = null;
      }
      prevPaintRef.current = new Map();
      observer?.disconnect();
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      if (currentRef.current.projectPointRef) {
        currentRef.current.projectPointRef.current = null;
      }
      mapReadyRef.current = false;
      hoveredIdsRef.current = [];
      hoveredKeyRef.current = null;
      mapRef.current = null;
      map.remove();
    };
  }, [graticuleGeoJson, referenceLinesGeoJson]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    const src = map.getSource('countries') as GeoJSONSource | undefined;
    if (src) {
      src.setData(indexedGeoJson);
      applyAllFeatureStates(map);
    }
  }, [indexedGeoJson]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    applyAllFeatureStates(map, true);
  }, [
    interaction.entityMarkings,
    interaction.autoEntityMarkings,
    interaction.showAutoMarkings,
    revealedName,
    eligibleNames,
    featureNameProp,
    useRegionStyle,
  ]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    if (map.getLayer('reference-lines')) {
      map.setLayoutProperty('reference-lines', 'visibility', showReferenceLines ? 'visible' : 'none');
    }
  }, [showReferenceLines]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    if (map.getLayer('countries-mark-mode-pattern')) {
      map.setLayoutProperty(
        'countries-mark-mode-pattern',
        'visibility',
        interaction.isMarkMode ? 'visible' : 'none',
      );
    }
    if (initialInteractiveRef.current) {
      map.getCanvas().style.cursor = interaction.isMarkMode ? 'crosshair' : 'grab';
    }
  }, [interaction.isMarkMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    const nextPalette = getGlobePalette(isDark);
    if (map.getLayer('basemap-light-layer')) {
      map.setLayoutProperty('basemap-light-layer', 'visibility', isDark ? 'none' : 'visible');
    }
    if (map.getLayer('basemap-dark-layer')) {
      map.setLayoutProperty('basemap-dark-layer', 'visibility', isDark ? 'visible' : 'none');
    }
    if (map.getLayer('ocean-bg')) {
      map.setPaintProperty('ocean-bg', 'background-color', nextPalette.ocean);
    }
    if (map.getLayer('graticule-lines')) {
      map.setPaintProperty('graticule-lines', 'line-color', nextPalette.graticule);
      map.setPaintProperty('graticule-lines', 'line-opacity', nextPalette.graticuleOpacity);
    }
    if (map.getLayer('reference-lines')) {
      map.setPaintProperty('reference-lines', 'line-color', nextPalette.reference);
      map.setPaintProperty('reference-lines', 'line-opacity', nextPalette.referenceOpacity);
    }
    if (map.getLayer('countries-hover-fill')) {
      map.setPaintProperty('countries-hover-fill', 'fill-color', nextPalette.hoverFill);
      map.setPaintProperty('countries-hover-fill', 'fill-opacity', [
        'case',
        ['boolean', ['feature-state', 'hovered'], false],
        nextPalette.hoverFillOpacity,
        0,
      ]);
    }
    if (map.getLayer('countries-hover-line')) {
      map.setPaintProperty('countries-hover-line', 'line-color', nextPalette.hoverStroke);
    }
    if (map.getLayer('countries-mark-mode-pattern')) {
      map.setPaintProperty(
        'countries-mark-mode-pattern',
        'fill-pattern',
        isDark ? 'mark-mode-stripes-dark' : 'mark-mode-stripes-light',
      );
    }
    if (typeof map.setSky === 'function') {
      const nextSky =
        currentRef.current.projectionMode === 'flat' ? { 'atmosphere-blend': 0 } : nextPalette.sky;
      map.setSky(nextSky as NonNullable<StyleSpecification['sky']>);
    }
    applyAllFeatureStates(map, false);
  }, [isDark]);

  useEffect(() => {
    const map = mapRef.current;
    const container = containerRef.current;
    if (!map || !mapReadyRef.current || !container) return;
    const isFlat = projectionMode === 'flat';
    if (typeof map.setProjection === 'function') {
      map.setProjection({ type: isFlat ? 'mercator' : 'globe' });
    }
    if (typeof map.setSky === 'function') {
      const nextSky = isFlat ? { 'atmosphere-blend': 0 } : getGlobePalette(isDark).sky;
      map.setSky(nextSky as NonNullable<StyleSpecification['sky']>);
    }
    const { minZoom: nextMinZoom } = computeZoomRange(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight,
      currentRef.current.initialLeafletZoom,
      currentRef.current.minLeafletZoom,
      projectionMode,
    );
    map.setMinZoom(nextMinZoom);
    if (map.getZoom() < nextMinZoom) {
      map.easeTo({ zoom: nextMinZoom, duration: 250 });
    }
  }, [projectionMode, isDark]);

  const focusFeature = (targetName: string) => {
    const map = mapRef.current;
    if (!map) return;
    const feature = indexedGeoJson.features.find((item) =>
      isCorrectFeature(item, currentRef.current.featureNameProp, targetName),
    );
    const bounds = featureFocusBounds(feature?.geometry);
    if (!bounds) return;
    map.fitBounds(bounds, {
      padding: { top: 80, bottom: 130, left: 60, right: 60 },
      maxZoom: 5.8,
      duration: 850,
    });
  };

  useEffect(() => {
    if (resetNonce === lastResetNonceRef.current) return;
    lastResetNonceRef.current = resetNonce;
    const map = mapRef.current;
    const container = containerRef.current;
    if (!map || !container) return;
    const { zoom: nextZoom } = computeZoomRange(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight,
      currentRef.current.initialLeafletZoom,
      currentRef.current.minLeafletZoom,
      currentRef.current.projectionMode,
    );
    map.easeTo({
      center: currentRef.current.initialCenter,
      zoom: nextZoom,
      duration: 550,
    });
  }, [resetNonce]);

  useEffect(() => {
    if (focusCorrectNonce === lastFocusNonceRef.current) return;
    lastFocusNonceRef.current = focusCorrectNonce;
    if (revealedName) {
      focusFeature(revealedName);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusCorrectNonce]);

  useEffect(() => {
    if (zoomInNonce === lastZoomInNonceRef.current) return;
    lastZoomInNonceRef.current = zoomInNonce;
    mapRef.current?.zoomIn({ duration: 240 });
  }, [zoomInNonce]);

  useEffect(() => {
    if (zoomOutNonce === lastZoomOutNonceRef.current) return;
    lastZoomOutNonceRef.current = zoomOutNonce;
    mapRef.current?.zoomOut({ duration: 240 });
  }, [zoomOutNonce]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current || !cameraTarget) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    map.easeTo({
      center: cameraTarget.center,
      zoom: cameraTarget.zoom,
      duration: prefersReduced ? 0 : (cameraTarget.duration ?? 900),
      essential: true,
    });
  }, [cameraTarget]);

  useEffect(() => {
    if (interaction.isGameOver && revealedName && initialInteractiveRef.current) {
      focusFeature(revealedName);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interaction.isGameOver, revealedName]);

  return (
    <div
      className="globe-map-surface relative h-full w-full max-w-full overflow-hidden"
      style={{
        background: projectionMode === 'flat' ? palette.ocean : palette.backdrop,
      }}
    >
      <GlobeBackdropArt isDark={isDark} visible={projectionMode === 'globe' && isGlobeZoomedOut} />
      <div
        ref={containerRef}
        className="relative z-10 h-full w-full"
        aria-label={
          projectionMode === 'flat'
            ? 'Interactive 2D flat map.'
            : 'Interactive 3D globe map. Zoom in to flatten into a regional map.'
        }
      />
      {tooltip && (
        <div
          className="pointer-events-none absolute z-[1060] whitespace-nowrap rounded-sm border border-[var(--map-control-border)] bg-[var(--map-control-bg)] px-2 py-1 text-xs text-[var(--map-control-strong-ink)] shadow-sm"
          style={{
            left: Math.min(tooltip.x + 12, (containerRef.current?.clientWidth || 300) - 160),
            top: Math.max(tooltip.y - 32, 8),
          }}
        >
          <strong>{tooltip.name}</strong>
          {tooltip.sub}
        </div>
      )}
    </div>
  );
}
