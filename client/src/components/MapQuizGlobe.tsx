import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import maplibregl, {
  type GeoJSONSource,
  type MapLayerMouseEvent,
  type StyleSpecification,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { PathOptions } from 'leaflet';
import type { Feature, FeatureCollection } from 'geojson';
import {
  buildGraticuleGeoJson,
  collectionFocusBounds,
  EOX_SATELLITE_TILE_URL,
  featureFocusBounds,
  getGlobePalette,
  getMapPerfProfile,
  isScreenPointOnGlobe,
  normalizeGlobeName,
  regionalZoomForSize,
} from '../lib/globeHelpers';
import { WORLD_BASEMAP_TILE_URLS, type MapProjectionMode } from '../lib/mapProjection';
import { MAP_THEME } from '../lib/mapTheme';
import { useThemeStore } from '../stores/themeStore';
import GlobeBackdropArt from './GlobeBackdropArt';

type QuizBasemap = 'map' | 'satellite' | 'atlas';

interface MapQuizGlobeProps {
  geoJsonData: FeatureCollection;
  center: [number, number]; // [lat, lng]
  leafletZoom: number;
  leafletMinZoom: number;
  maxZoom: number;
  basemap: QuizBasemap;
  getFeatureStyle: (feature: Feature) => PathOptions;
  isFeatureMarked: (feature: Feature) => boolean;
  hideUnlistedTooltips: boolean;
  visibleRegionNames: readonly string[];
  disabled: boolean;
  resetSignal: number;
  highlightEntityId?: number | null;
  zoomInNonce: number;
  zoomOutNonce: number;
  onSelectEntity?: (entityId: number, entityName: string) => void;
  onWebGLError?: () => void;
  projectionMode?: MapProjectionMode;
}

interface HoverTooltipState {
  name: string;
  x: number;
  y: number;
}

interface RegionPaintState {
  fillColor: string;
  fillOpacity: number;
  strokeColor: string;
  strokeWidth: number;
  strokeOpacity: number;
  isMarked: boolean;
}

function regionPaintEqual(a: RegionPaintState, b: RegionPaintState): boolean {
  return (
    a.fillColor === b.fillColor &&
    Math.abs(a.fillOpacity - b.fillOpacity) < 0.002 &&
    a.strokeColor === b.strokeColor &&
    Math.abs(a.strokeWidth - b.strokeWidth) < 0.01 &&
    Math.abs(a.strokeOpacity - b.strokeOpacity) < 0.002 &&
    a.isMarked === b.isMarked
  );
}

function oceanColorFor(basemap: QuizBasemap, isDark: boolean): string {
  if (basemap === 'satellite') return '#0f172a';
  if (basemap === 'atlas') return isDark ? '#1b2633' : MAP_THEME.map.backgroundColor;
  return isDark ? '#1b2633' : '#dce7ef';
}

function hoverColorsFor(basemap: QuizBasemap, isDark: boolean) {
  if (basemap === 'satellite') {
    return { fill: '#facc15', fillOpacity: 0.24, stroke: '#fef08a' };
  }
  if (isDark) {
    return { fill: '#f8fafc', fillOpacity: 0.16, stroke: '#f8fafc' };
  }
  return { fill: '#0f172a', fillOpacity: 0.14, stroke: '#0f172a' };
}

export default function MapQuizGlobe({
  geoJsonData,
  center,
  leafletZoom,
  leafletMinZoom,
  maxZoom,
  basemap,
  getFeatureStyle,
  isFeatureMarked,
  hideUnlistedTooltips,
  visibleRegionNames,
  disabled,
  resetSignal,
  highlightEntityId = null,
  zoomInNonce,
  zoomOutNonce,
  onSelectEntity,
  onWebGLError,
  projectionMode = 'globe',
}: MapQuizGlobeProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const mapReadyRef = useRef(false);
  const hoveredIdRef = useRef<number | null>(null);
  const prevPaintRef = useRef<Map<number, RegionPaintState>>(new Map());
  const animRafRef = useRef<number | null>(null);
  const lastResetRef = useRef(resetSignal);
  const lastZoomInRef = useRef(zoomInNonce);
  const lastZoomOutRef = useRef(zoomOutNonce);
  const [tooltip, setTooltip] = useState<HoverTooltipState | null>(null);
  const [isGlobeZoomedOut, setIsGlobeZoomedOut] = useState(true);
  const perf = useMemo(() => getMapPerfProfile(), []);
  const isDark = useThemeStore((state) => state.theme === 'dark');
  const palette = getGlobePalette(isDark);

  const visibleNameSet = useMemo(
    () => new Set(visibleRegionNames.map((n) => normalizeGlobeName(n))),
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

  const graticuleGeoJson = useMemo(() => buildGraticuleGeoJson(), []);
  const initialGeoJsonRef = useRef(indexedGeoJson);
  const initialDarkRef = useRef(isDark);
  const initialBasemapRef = useRef(basemap);
  const initialCenterLngLatRef = useRef<[number, number]>([center[1], center[0]]);
  const initialZoomConfigRef = useRef({ leafletZoom, leafletMinZoom, maxZoom });
  const initialProjectionRef = useRef<MapProjectionMode>(projectionMode);

  const currentRef = useRef({
    indexedGeoJson,
    center,
    leafletZoom,
    leafletMinZoom,
    basemap,
    isDark,
    getFeatureStyle,
    isFeatureMarked,
    hideUnlistedTooltips,
    visibleNameSet,
    disabled,
    onSelectEntity,
    onWebGLError,
    projectionMode,
  });
  useLayoutEffect(() => {
    currentRef.current = {
      indexedGeoJson,
      center,
      leafletZoom,
      leafletMinZoom,
      basemap,
      isDark,
      getFeatureStyle,
      isFeatureMarked,
      hideUnlistedTooltips,
      visibleNameSet,
      disabled,
      onSelectEntity,
      onWebGLError,
      projectionMode,
    };
  }, [
    indexedGeoJson,
    center,
    leafletZoom,
    leafletMinZoom,
    basemap,
    isDark,
    getFeatureStyle,
    isFeatureMarked,
    hideUnlistedTooltips,
    visibleNameSet,
    disabled,
    onSelectEntity,
    onWebGLError,
    projectionMode,
  ]);

  const applyAllFeatureStates = (map: maplibregl.Map, animate = false) => {
    const { indexedGeoJson: data, getFeatureStyle: styleFn, isFeatureMarked: markedFn } = currentRef.current;

    if (animRafRef.current !== null) {
      cancelAnimationFrame(animRafRef.current);
      animRafRef.current = null;
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const prevMap = prevPaintRef.current;
    const shouldAnimate = animate && !prefersReducedMotion && prevMap.size > 0;

    const toPaint = (feature: Feature): RegionPaintState => {
      const st = styleFn(feature);
      return {
        fillColor: typeof st.fillColor === 'string' ? st.fillColor : '#0f172a',
        fillOpacity: typeof st.fillOpacity === 'number' ? st.fillOpacity : 0.08,
        strokeColor: typeof st.color === 'string' ? st.color : '#1e293b',
        strokeWidth: typeof st.weight === 'number' ? st.weight : 1.5,
        strokeOpacity: typeof st.opacity === 'number' ? st.opacity : 0.9,
        isMarked: markedFn(feature),
      };
    };

    if (!shouldAnimate) {
      const nextMap = new Map<number, RegionPaintState>();
      for (const feature of data.features) {
        if (typeof feature.id !== 'number') continue;
        const nextState = toPaint(feature);
        map.setFeatureState({ source: 'regions', id: feature.id }, { ...nextState });
        nextMap.set(feature.id, nextState);
      }
      prevPaintRef.current = nextMap;
      return;
    }

    const entries: Array<{ id: number; from: RegionPaintState; to: RegionPaintState }> = [];
    for (const feature of data.features) {
      if (typeof feature.id !== 'number') continue;
      const to = toPaint(feature);
      const from = prevMap.get(feature.id);
      if (!from || (!from.isMarked && !to.isMarked)) {
        map.setFeatureState({ source: 'regions', id: feature.id }, { ...to });
        prevMap.set(feature.id, to);
        continue;
      }
      if (regionPaintEqual(from, to)) continue;
      entries.push({ id: feature.id, from, to });
    }

    if (entries.length === 0) return;

    const durationMs = 520;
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
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - t, 2.2);
      for (const entry of entries) {
        let frameState: RegionPaintState;
        if (t >= 1) {
          frameState = entry.to;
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
          };
        } else {
          frameState = {
            fillColor: entry.from.fillColor,
            fillOpacity: entry.from.fillOpacity + (entry.to.fillOpacity - entry.from.fillOpacity) * eased,
            strokeColor: entry.from.strokeColor,
            strokeWidth: entry.from.strokeWidth + (entry.to.strokeWidth - entry.from.strokeWidth) * eased,
            strokeOpacity: entry.from.strokeOpacity + (entry.to.strokeOpacity - entry.from.strokeOpacity) * eased,
            isMarked: true,
          };
        }
        map.setFeatureState({ source: 'regions', id: entry.id }, { ...frameState });
        prevMap.set(entry.id, frameState);
      }
      if (t < 1) {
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

    const initW = container.clientWidth || window.innerWidth;
    const initH = container.clientHeight || window.innerHeight;
    const { zoom: initialZoom, minZoom: baseMinZoom } = regionalZoomForSize(
      initW,
      initH,
      initialZoomConfigRef.current.leafletZoom,
      initialZoomConfigRef.current.leafletMinZoom,
    );
    const initIsFlat = initialProjectionRef.current === 'flat';
    const initialMinZoom = initIsFlat ? Math.max(0, baseMinZoom - 0.5) : baseMinZoom;
    const initialPalette = getGlobePalette(initialDarkRef.current);
    const initBasemap = initialBasemapRef.current;
    const initDark = initialDarkRef.current;
    const initHover = hoverColorsFor(initBasemap, initDark);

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
        'basemap-satellite': {
          type: 'raster',
          tiles: [EOX_SATELLITE_TILE_URL],
          tileSize: 256,
          maxzoom: 13,
        },
        graticule: { type: 'geojson', data: graticuleGeoJson, maxzoom: 6, tolerance: 1, buffer: 32 },
        regions: {
          type: 'geojson',
          data: initialGeoJsonRef.current,
          maxzoom: Math.min(13, Math.ceil(initialZoomConfigRef.current.maxZoom)),
          tolerance: perf.isTouch ? 0.6 : 0.375,
          buffer: perf.geoJsonBuffer,
        },
      },
      layers: [
        {
          id: 'ocean-bg',
          type: 'background',
          paint: { 'background-color': oceanColorFor(initBasemap, initDark) },
        },
        {
          id: 'basemap-light-layer',
          type: 'raster',
          source: 'basemap-light',
          layout: { visibility: initBasemap === 'map' && !initDark ? 'visible' : 'none' },
          paint: { 'raster-opacity': 0.96, 'raster-fade-duration': 0 },
        },
        {
          id: 'basemap-dark-layer',
          type: 'raster',
          source: 'basemap-dark',
          layout: { visibility: initBasemap === 'map' && initDark ? 'visible' : 'none' },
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
          id: 'basemap-satellite-layer',
          type: 'raster',
          source: 'basemap-satellite',
          layout: { visibility: initBasemap === 'satellite' ? 'visible' : 'none' },
          paint: { 'raster-opacity': 0.96, 'raster-fade-duration': 0 },
        },
        {
          id: 'graticule-lines',
          type: 'line',
          source: 'graticule',
          layout: { visibility: initBasemap === 'atlas' ? 'visible' : 'none' },
          paint: {
            'line-color': initialPalette.graticule,
            'line-width': 0.75,
            'line-opacity': initialPalette.graticuleOpacity,
          },
        },
        {
          id: 'regions-fill',
          type: 'fill',
          source: 'regions',
          paint: {
            'fill-color': ['coalesce', ['feature-state', 'fillColor'], '#0f172a'],
            'fill-opacity': ['coalesce', ['feature-state', 'fillOpacity'], 0.08],
          },
        },
        ...(perf.isTouch
          ? []
          : [
              {
                id: 'regions-hover-fill',
                type: 'fill' as const,
                source: 'regions',
                paint: {
                  'fill-color': initHover.fill,
                  'fill-opacity': ['case', ['boolean', ['feature-state', 'hovered'], false], initHover.fillOpacity, 0] as maplibregl.ExpressionSpecification,
                },
              },
            ]),
        {
          id: 'regions-line',
          type: 'line',
          source: 'regions',
          paint: {
            'line-color': ['coalesce', ['feature-state', 'strokeColor'], '#1e293b'],
            'line-width': ['coalesce', ['feature-state', 'strokeWidth'], 1.5],
            'line-opacity': ['coalesce', ['feature-state', 'strokeOpacity'], 0.9],
          },
        },
        {
          id: 'regions-marked-line',
          type: 'line',
          source: 'regions',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': ['coalesce', ['feature-state', 'strokeColor'], '#1e293b'],
            'line-width': ['coalesce', ['feature-state', 'strokeWidth'], 2],
            'line-opacity': [
              'case',
              ['boolean', ['feature-state', 'isMarked'], false],
              ['coalesce', ['feature-state', 'strokeOpacity'], 0.95],
              0,
            ],
          },
        },
        ...(perf.isTouch
          ? []
          : [
              {
                id: 'regions-hover-line',
                type: 'line' as const,
                source: 'regions',
                layout: { 'line-join': 'round' as const, 'line-cap': 'round' as const },
                paint: {
                  'line-color': initHover.stroke,
                  'line-width': 2.6,
                  'line-opacity': ['case', ['boolean', ['feature-state', 'hovered'], false], 1, 0] as maplibregl.ExpressionSpecification,
                },
              },
            ]),
      ],
    };

    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container,
        style,
        center: initialCenterLngLatRef.current,
        zoom: initialZoom,
        minZoom: initialMinZoom,
        maxZoom: initialZoomConfigRef.current.maxZoom,
        pixelRatio: perf.globePixelRatio,
        fadeDuration: 0,
        renderWorldCopies: true,
        pitchWithRotate: false,
        dragRotate: false,
        touchPitch: false,
        attributionControl: false,
        canvasContextAttributes: { antialias: perf.globeAntialias },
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
      if (hoveredIdRef.current !== null && mapReadyRef.current) {
        map.setFeatureState({ source: 'regions', id: hoveredIdRef.current }, { hovered: false });
        hoveredIdRef.current = null;
      }
      setTooltip(null);
      map.getCanvas().style.cursor = 'grab';
    };

    map.on('load', () => {
      mapReadyRef.current = true;
      setIsGlobeZoomedOut(map.getZoom() < 4.4);
      applyAllFeatureStates(map);
      const fitBounds = collectionFocusBounds(currentRef.current.indexedGeoJson);
      if (fitBounds) {
        map.fitBounds(fitBounds, {
          padding: { top: 44, bottom: 44, left: 44, right: 44 },
          maxZoom: initialZoom + 0.35,
          duration: 0,
        });
      }
    });

    const handleZoom = () => {
      const zoomedOut = map.getZoom() < 4.4;
      setIsGlobeZoomedOut((prev) => (prev === zoomedOut ? prev : zoomedOut));
    };
    map.on('zoomend', handleZoom);
    map.on('zoomstart', clearHover);
    map.on('dragstart', clearHover);

    const handleClick = (event: MapLayerMouseEvent) => {
      if (currentRef.current.disabled) return;
      if (currentRef.current.projectionMode === 'globe' && !isScreenPointOnGlobe(map, event.point)) return;
      const feature = event.features?.[0];
      const entityId = Number(feature?.properties?.id);
      const name = typeof feature?.properties?.name === 'string' ? feature.properties.name : '';
      if (Number.isFinite(entityId) && name) {
        currentRef.current.onSelectEntity?.(entityId, name);
      }
    };

    const handleMouseMove = (event: MapLayerMouseEvent) => {
      if (!isFinePointer()) return;
      if (currentRef.current.projectionMode === 'globe' && !isScreenPointOnGlobe(map, event.point)) {
        clearHover();
        return;
      }
      const feature = event.features?.[0];
      const name = typeof feature?.properties?.name === 'string' ? feature.properties.name : '';
      if (!feature || !name) {
        clearHover();
        return;
      }
      const id = typeof feature.id === 'number' ? feature.id : null;
      if (hoveredIdRef.current !== id) {
        if (hoveredIdRef.current !== null && mapReadyRef.current) {
          map.setFeatureState({ source: 'regions', id: hoveredIdRef.current }, { hovered: false });
        }
        hoveredIdRef.current = id;
        if (id !== null && mapReadyRef.current) {
          map.setFeatureState({ source: 'regions', id }, { hovered: true });
        }
      }
      map.getCanvas().style.cursor = currentRef.current.disabled ? 'grab' : 'pointer';
      if (
        !currentRef.current.hideUnlistedTooltips ||
        currentRef.current.visibleNameSet.has(normalizeGlobeName(name))
      ) {
        const maxW = container.clientWidth || 300;
        setTooltip({ name, x: Math.min(event.point.x + 12, maxW - 160), y: Math.max(event.point.y - 32, 8) });
      } else {
        setTooltip(null);
      }
    };

    const handleMapMouseMove = (event: maplibregl.MapMouseEvent) => {
      if (currentRef.current.projectionMode === 'globe' && !isScreenPointOnGlobe(map, event.point)) {
        clearHover();
      }
    };

    map.on('click', 'regions-fill', handleClick);
    if (!perf.isTouch) {
      map.on('mousemove', 'regions-fill', handleMouseMove);
      map.on('mousemove', handleMapMouseMove);
      map.on('mouseleave', 'regions-fill', clearHover);
    }

    let lastW = initW;
    let lastH = initH;
    let resizeTimer: number | undefined;
    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver((entries) => {
            for (const entry of entries) {
              const { width, height } = entry.contentRect;
              if (Math.abs(width - lastW) > 3 || Math.abs(height - lastH) > 3) {
                lastW = width;
                lastH = height;
                window.clearTimeout(resizeTimer);
                resizeTimer = window.setTimeout(() => {
                  map.resize();
                  const { minZoom: baseMin } = regionalZoomForSize(
                    width,
                    height,
                    currentRef.current.leafletZoom,
                    currentRef.current.leafletMinZoom,
                  );
                  map.setMinZoom(currentRef.current.projectionMode === 'flat' ? Math.max(0, baseMin - 0.5) : baseMin);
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
      mapReadyRef.current = false;
      hoveredIdRef.current = null;
      mapRef.current = null;
      map.remove();
    };
  }, [graticuleGeoJson]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    const src = map.getSource('regions') as GeoJSONSource | undefined;
    if (src) {
      src.setData(indexedGeoJson);
      applyAllFeatureStates(map);
    }
  }, [indexedGeoJson]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    applyAllFeatureStates(map, false);
  }, [getFeatureStyle, isFeatureMarked]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    const nextPalette = getGlobePalette(isDark);
    const nextHover = hoverColorsFor(basemap, isDark);

    if (map.getLayer('ocean-bg')) {
      map.setPaintProperty('ocean-bg', 'background-color', oceanColorFor(basemap, isDark));
    }
    if (map.getLayer('basemap-light-layer')) {
      map.setLayoutProperty('basemap-light-layer', 'visibility', basemap === 'map' && !isDark ? 'visible' : 'none');
    }
    if (map.getLayer('basemap-dark-layer')) {
      map.setLayoutProperty('basemap-dark-layer', 'visibility', basemap === 'map' && isDark ? 'visible' : 'none');
    }
    if (map.getLayer('basemap-satellite-layer')) {
      map.setLayoutProperty('basemap-satellite-layer', 'visibility', basemap === 'satellite' ? 'visible' : 'none');
    }
    if (map.getLayer('graticule-lines')) {
      map.setLayoutProperty('graticule-lines', 'visibility', basemap === 'atlas' ? 'visible' : 'none');
      map.setPaintProperty('graticule-lines', 'line-color', nextPalette.graticule);
      map.setPaintProperty('graticule-lines', 'line-opacity', nextPalette.graticuleOpacity);
    }
    if (map.getLayer('regions-hover-fill')) {
      map.setPaintProperty('regions-hover-fill', 'fill-color', nextHover.fill);
      map.setPaintProperty('regions-hover-fill', 'fill-opacity', [
        'case',
        ['boolean', ['feature-state', 'hovered'], false],
        nextHover.fillOpacity,
        0,
      ]);
    }
    if (map.getLayer('regions-hover-line')) {
      map.setPaintProperty('regions-hover-line', 'line-color', nextHover.stroke);
    }
    if (typeof map.setSky === 'function') {
      const nextSky =
        currentRef.current.projectionMode === 'flat' ? { 'atmosphere-blend': 0 } : nextPalette.sky;
      map.setSky(nextSky as NonNullable<StyleSpecification['sky']>);
    }
    applyAllFeatureStates(map, false);
  }, [basemap, isDark]);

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
    const { minZoom: baseMin } = regionalZoomForSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight,
      currentRef.current.leafletZoom,
      currentRef.current.leafletMinZoom,
    );
    const nextMinZoom = isFlat ? Math.max(0, baseMin - 0.5) : baseMin;
    map.setMinZoom(nextMinZoom);
    if (map.getZoom() < nextMinZoom) {
      map.easeTo({ zoom: nextMinZoom, duration: 250 });
    }
  }, [projectionMode, isDark]);

  useEffect(() => {
    if (resetSignal === lastResetRef.current) return;
    lastResetRef.current = resetSignal;
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    const fitBounds = collectionFocusBounds(indexedGeoJson);
    if (fitBounds) {
      map.fitBounds(fitBounds, {
        padding: { top: 44, bottom: 44, left: 44, right: 44 },
        duration: 450,
      });
    } else {
      map.easeTo({ center: [center[1], center[0]], duration: 450 });
    }
  }, [resetSignal, indexedGeoJson, center]);

  useEffect(() => {
    if (!highlightEntityId) return;
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    const feature = indexedGeoJson.features.find(
      (item) => Number(item.properties?.id) === highlightEntityId,
    );
    const bounds = featureFocusBounds(feature?.geometry);
    if (bounds) {
      map.fitBounds(bounds, {
        padding: { top: 64, bottom: 64, left: 64, right: 64 },
        maxZoom: Math.max(leafletZoom, 6),
        duration: 500,
      });
    }
  }, [highlightEntityId, indexedGeoJson, leafletZoom]);

  useEffect(() => {
    if (zoomInNonce === lastZoomInRef.current) return;
    lastZoomInRef.current = zoomInNonce;
    mapRef.current?.zoomIn({ duration: 240 });
  }, [zoomInNonce]);

  useEffect(() => {
    if (zoomOutNonce === lastZoomOutRef.current) return;
    lastZoomOutRef.current = zoomOutNonce;
    mapRef.current?.zoomOut({ duration: 240 });
  }, [zoomOutNonce]);

  return (
    <div
      className="globe-map-surface relative h-full w-full max-w-full overflow-hidden"
      style={{
        background:
          projectionMode === 'flat'
            ? oceanColorFor(basemap, isDark)
            : basemap === 'satellite' && !isDark
              ? 'radial-gradient(circle at 50% 50%, #1d2b3a 0%, #121b26 52%, #090e14 100%)'
              : palette.backdrop,
      }}
    >
      <GlobeBackdropArt isDark={isDark || basemap === 'satellite'} visible={projectionMode === 'globe' && isGlobeZoomedOut} />
      <div
        ref={containerRef}
        className="relative z-10 h-full w-full"
        aria-label="Interactive 3D regional quiz globe"
      />
      {tooltip && (
        <div
          className="pointer-events-none absolute z-[1060] whitespace-nowrap rounded-sm border border-app-border/40 bg-app-surface/95 px-2 py-1 text-xs font-medium text-app-text shadow-sm"
          style={{
            left: tooltip.x,
            top: tooltip.y,
          }}
        >
          {tooltip.name}
        </div>
      )}
    </div>
  );
}
