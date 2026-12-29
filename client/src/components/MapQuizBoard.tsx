import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { GeoJSON, MapContainer, TileLayer, ZoomControl, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L, { type PathOptions, type PolylineOptions } from 'leaflet';
import type { Feature, FeatureCollection } from 'geojson';
import { Globe, Map as MapIcon, Minus, Plus } from 'lucide-react';
import type { MapQuizRoundAnswer, MapQuizScope } from '../types';
import { useMapData } from '../hooks/useMapData';
import { useMapZoomSync } from '../hooks/useMapZoomSync';
import { createMapRenderer } from '../lib/mapRenderer';
import { trackMapZoom } from '../lib/mapView';
import { bindRegionTooltip, restoreRegionTooltip } from '../lib/mapRegionTooltips';
import { MAP_THEME, MAP_THEME_CSS_VARIABLES } from '../lib/mapTheme';
import { getMapPerfProfile } from '../lib/globeHelpers';
import { EARTH_PAN_BOUNDS, WORLD_SHEET_BOUNDS } from '../lib/mapBounds';
import { MAP_QUIZ_BY_SCOPE } from '../lib/mapQuizCatalog';
import {
  canUseGlobeMap,
  getInitialProjectionMode,
  saveProjectionMode,
  type MapProjectionMode,
} from '../lib/mapProjection';
import { useThemeStore } from '../stores/themeStore';
import MapLoading from './MapLoading';
import MapCartographicTexture from './MapCartographicTexture';
import MapPaperEdge from './MapPaperEdge';
import ParchmentWorldBackdrop from './ParchmentWorldBackdrop';

const MapQuizGlobe = lazy(() => import('./MapQuizGlobe'));

type FeatureLayer = L.Path & { feature?: Feature };
type MapQuizBasemap = 'map' | 'satellite' | 'atlas';

const BASEMAP_STORAGE_KEY = 'map_quiz_basemap_v2';

const ATLAS_HOVER_STYLE: PathOptions = {
  weight: 3.4,
  color: MAP_THEME.controls.strongInk,
  opacity: 1,
  fillColor: MAP_THEME.controls.ink,
  fillOpacity: 0.14,
};

const STREET_MAP_STYLES = {
  available: {
    color: '#1e293b',
    weight: 1.8,
    opacity: 0.9,
    fillColor: '#0f172a',
    fillOpacity: 0.06,
  } satisfies PathOptions,
  green: {
    color: '#14532d',
    weight: 2,
    opacity: 0.95,
    fillColor: '#16a34a',
    fillOpacity: 0.50,
  } satisfies PathOptions,
  red: {
    color: '#7f1d1d',
    weight: 2,
    opacity: 0.95,
    fillColor: '#dc2626',
    fillOpacity: 0.50,
  } satisfies PathOptions,
  correct: {
    color: '#052e16',
    weight: 2.8,
    opacity: 1,
    fillColor: '#22c55e',
    fillOpacity: 0.62,
  } satisfies PathOptions,
  hover: {
    color: '#0f172a',
    weight: 3.8,
    opacity: 1,
    fillColor: '#f59e0b',
    fillOpacity: 0.22,
  } satisfies PathOptions,
};

const DARK_STREET_MAP_STYLES = {
  available: {
    color: '#cbd5e1',
    weight: 1.7,
    opacity: 0.85,
    fillColor: '#94a3b8',
    fillOpacity: 0.08,
  } satisfies PathOptions,
  green: {
    color: '#86efac',
    weight: 2,
    opacity: 0.95,
    fillColor: '#22c55e',
    fillOpacity: 0.44,
  } satisfies PathOptions,
  red: {
    color: '#fca5a5',
    weight: 2,
    opacity: 0.95,
    fillColor: '#ef4444',
    fillOpacity: 0.46,
  } satisfies PathOptions,
  correct: {
    color: '#dcfce7',
    weight: 2.8,
    opacity: 1,
    fillColor: '#22c55e',
    fillOpacity: 0.58,
  } satisfies PathOptions,
  hover: {
    color: '#f8fafc',
    weight: 3.8,
    opacity: 1,
    fillColor: '#fbbf24',
    fillOpacity: 0.22,
  } satisfies PathOptions,
};

const SATELLITE_STYLES = {
  available: {
    color: '#ffffff',
    weight: 1.7,
    opacity: 0.88,
    fillColor: '#0f172a',
    fillOpacity: 0.14,
  } satisfies PathOptions,
  green: {
    color: '#dcfce7',
    weight: 1.8,
    opacity: 0.95,
    fillColor: '#16a34a',
    fillOpacity: 0.56,
  } satisfies PathOptions,
  red: {
    color: '#fee2e2',
    weight: 1.8,
    opacity: 0.95,
    fillColor: '#dc2626',
    fillOpacity: 0.58,
  } satisfies PathOptions,
  correct: {
    color: '#ffffff',
    weight: 2.5,
    opacity: 1,
    fillColor: '#22c55e',
    fillOpacity: 0.68,
  } satisfies PathOptions,
  hover: {
    weight: 3.8,
    color: '#ffffff',
    opacity: 1,
    fillColor: '#fbbf24',
    fillOpacity: 0.22,
  } satisfies PathOptions,
};

function getHoverStyle(basemap: MapQuizBasemap, isDark: boolean): PathOptions {
  if (basemap === 'map') return isDark ? DARK_STREET_MAP_STYLES.hover : STREET_MAP_STYLES.hover;
  if (basemap === 'satellite') return SATELLITE_STYLES.hover;
  return ATLAS_HOVER_STYLE;
}

function readInitialBasemap(): MapQuizBasemap {
  try {
    const saved = localStorage.getItem(BASEMAP_STORAGE_KEY);
    if (saved === 'satellite' || saved === 'atlas' || saved === 'map') return saved;
    return 'map';
  } catch {
    return 'map';
  }
}

interface ScopeMapConfig {
  category: (typeof MAP_QUIZ_BY_SCOPE)[MapQuizScope]['category'];
  geojsonUrl: string;
  center: [number, number];
  zoom: number;
  minZoom: number;
  maxZoom: number;
}

const getScopeConfig = (scope: MapQuizScope): ScopeMapConfig => {
  const entry = MAP_QUIZ_BY_SCOPE[scope];
  return {
    category: entry.category,
    geojsonUrl: entry.geojsonUrl,
    center: entry.center,
    zoom: entry.zoom,
    minZoom: entry.minZoom,
    maxZoom: entry.maxZoom,
  };
};

export interface MapQuizFeedback {
  targetId: number;
  clickedId: number;
  targetName: string;
  clickedName: string;
  correct: boolean;
}

interface MapQuizBoardProps {
  scope: MapQuizScope;
  answers: MapQuizRoundAnswer[];
  feedback: MapQuizFeedback | null;
  isCompleted: boolean;
  disabled?: boolean;
  resetSignal?: number;
  typingSolvedIds?: ReadonlySet<number>;
  typingMissedIds?: ReadonlySet<number>;
  typingHighlightId?: number | null;
  onSelectEntity: (entity: { id: number; name: string }) => void;
  onRetryMap?: () => void;
  className?: string;
}

function MapBoundsController({
  geoJsonData,
  resetSignal,
  highlightEntityId,
}: {
  geoJsonData: FeatureCollection | null;
  resetSignal: number;
  highlightEntityId: number | null;
}) {
  const map = useMap();
  useMapZoomSync(map);
  useEffect(() => trackMapZoom(map), [map]);

  const fitAll = useCallback(() => {
    if (!geoJsonData) return;
    const bounds = L.geoJSON(geoJsonData).getBounds();
    if (bounds.isValid()) {
      const mobile = typeof window !== 'undefined' && window.innerWidth < 768;
      map.fitBounds(bounds, {
        paddingTopLeft: mobile ? [16, 16] : [24, 96],
        paddingBottomRight: mobile ? [16, 56] : [24, 36],
        animate: false,
      });
    }
  }, [geoJsonData, map]);

  useEffect(() => {
    const container = map.getContainer();
    if (!container) return;
    map.invalidateSize();
    fitAll();

    if (typeof ResizeObserver === 'undefined') return;
    let lastWidth = container.clientWidth;
    let lastHeight = container.clientHeight;
    let resizeTimer: number | undefined;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (Math.abs(width - lastWidth) > 3 || Math.abs(height - lastHeight) > 3) {
          lastWidth = width;
          lastHeight = height;
          window.clearTimeout(resizeTimer);
          resizeTimer = window.setTimeout(() => {
            map.invalidateSize({ animate: false });
          }, 100);
        }
      }
    });
    observer.observe(container);
    return () => {
      window.clearTimeout(resizeTimer);
      observer.disconnect();
    };
  }, [map, fitAll]);

  useEffect(() => {
    if (resetSignal > 0) {
      fitAll();
    }
  }, [resetSignal, fitAll]);

  useEffect(() => {
    if (!highlightEntityId || !geoJsonData) return;
    const feature = geoJsonData.features.find(
      (f) => Number(f.properties?.id) === highlightEntityId,
    );
    if (!feature) return;
    const bounds = L.geoJSON(feature).getBounds();
    if (bounds.isValid()) {
      const targetZoom = Math.min(map.getBoundsZoom(bounds, false, L.point(64, 64)), map.getMaxZoom());
      if (targetZoom > map.getZoom()) {
        map.panTo(bounds.getCenter(), { animate: true, duration: 0.35 });
      }
    }
  }, [highlightEntityId, geoJsonData, map]);

  return null;
}

export default function MapQuizBoard({
  scope,
  answers,
  feedback,
  isCompleted,
  disabled = false,
  resetSignal = 0,
  typingSolvedIds,
  typingMissedIds,
  typingHighlightId = null,
  onSelectEntity,
  onRetryMap,
  className,
}: MapQuizBoardProps) {
  const config = getScopeConfig(scope);
  const perf = useMemo(() => getMapPerfProfile(), []);
  const { data: geoJsonData, error: mapError, retry: retryMap } = useMapData(config.geojsonUrl);
  const [map, setMap] = useState<L.Map | null>(null);
  const [renderer] = useState(createMapRenderer);
  const [basemap, setBasemap] = useState<MapQuizBasemap>(readInitialBasemap);
  const canToggleGlobe = useMemo(() => config.category === 'region' && canUseGlobeMap(), [config.category]);
  const [projectionMode, setProjectionMode] = useState<MapProjectionMode>(() =>
    canToggleGlobe ? getInitialProjectionMode() : 'flat',
  );
  const [zoomInNonce, setZoomInNonce] = useState(0);
  const [zoomOutNonce, setZoomOutNonce] = useState(0);
  const [webglFailed, setWebglFailed] = useState(false);
  const useWebGLMap = canToggleGlobe && !webglFailed;
  const activeProjection: MapProjectionMode = useWebGLMap ? projectionMode : 'flat';
  const handleProjectionChange = useCallback((mode: MapProjectionMode) => {
    setProjectionMode(mode);
    saveProjectionMode(mode);
  }, []);
  const handleWebGLError = useCallback(() => {
    setWebglFailed(true);
    setProjectionMode('flat');
  }, []);
  const isDark = useThemeStore((state) => state.theme === 'dark');
  const geoJsonLayerRef = useRef<L.GeoJSON | null>(null);
  const hoverLayerRef = useRef<L.GeoJSON | null>(null);
  const activeHoverLayerRef = useRef<FeatureLayer | null>(null);

  const handleSelectBasemap = useCallback((next: MapQuizBasemap) => {
    setBasemap(next);
    try {
      localStorage.setItem(BASEMAP_STORAGE_KEY, next);
    } catch {
      /* ignore storage failure in private/test environments */
    }
  }, []);

  const visibleRegionNames = useMemo(() => {
    const names = new Set<string>();
    for (const answer of answers) {
      if (answer.target_name) names.add(answer.target_name);
    }
    if (feedback?.targetName) {
      names.add(feedback.targetName);
    }
    if (typingSolvedIds && geoJsonData) {
      for (const feat of geoJsonData.features) {
        const fid = Number(feat.properties?.id);
        const fname = feat.properties?.name;
        if (typeof fname === 'string' && fname && (typingSolvedIds.has(fid) || typingMissedIds?.has(fid))) {
          names.add(fname);
        }
      }
    }
    return Array.from(names);
  }, [answers, feedback, typingSolvedIds, typingMissedIds, geoJsonData]);

  const hideUnlistedTooltips = !isCompleted;

  const stateRef = useRef({
    answers,
    feedback,
    isCompleted,
    disabled,
    onSelectEntity,
    visibleRegionNames,
    hideUnlistedTooltips,
    typingSolvedIds,
    typingMissedIds,
    typingHighlightId,
    basemap,
    isDark,
  });
  useLayoutEffect(() => {
    stateRef.current = {
      answers,
      feedback,
      isCompleted,
      disabled,
      onSelectEntity,
      visibleRegionNames,
      hideUnlistedTooltips,
      typingSolvedIds,
      typingMissedIds,
      typingHighlightId,
      basemap,
      isDark,
    };
  }, [answers, feedback, isCompleted, disabled, onSelectEntity, visibleRegionNames, hideUnlistedTooltips, typingSolvedIds, typingMissedIds, typingHighlightId, basemap, isDark]);

  const getStyleFromState = useCallback(
    (
      feature: Feature | undefined,
      currentAnswers: MapQuizRoundAnswer[],
      currentFeedback: MapQuizFeedback | null,
      solvedSet?: ReadonlySet<number>,
      missedSet?: ReadonlySet<number>,
      highlightId?: number | null,
      currentBasemap: MapQuizBasemap = 'map',
      isDarkMode = false,
    ): PolylineOptions => {
      const palette =
        currentBasemap === 'map'
          ? isDarkMode
            ? DARK_STREET_MAP_STYLES
            : STREET_MAP_STYLES
          : currentBasemap === 'satellite'
            ? SATELLITE_STYLES
            : {
                available: MAP_THEME.countries.available,
                green: MAP_THEME.countries.markers.green,
                red: MAP_THEME.countries.markers.red,
                correct: MAP_THEME.countries.correct,
              };

      const withSmooth = (style: PathOptions): PolylineOptions => ({
        ...style,
        smoothFactor: perf.leafletSmoothFactor,
      });

      const entityId = Number(feature?.properties?.id);
      if (!Number.isFinite(entityId)) return withSmooth(palette.available);

      if (solvedSet !== undefined) {
        if (highlightId !== null && highlightId !== undefined && entityId === highlightId) {
          return withSmooth(palette.correct);
        }
        if (solvedSet.has(entityId)) {
          return withSmooth(palette.green);
        }
        if (missedSet?.has(entityId)) {
          return withSmooth(palette.red);
        }
        return withSmooth(palette.available);
      }

      if (currentFeedback) {
        if (entityId === currentFeedback.targetId) {
          return withSmooth(palette.correct);
        }
        if (!currentFeedback.correct && entityId === currentFeedback.clickedId) {
          return withSmooth(palette.red);
        }
      }

      const prevAnswer = currentAnswers.find((ans) => ans.target_id === entityId);
      if (prevAnswer) {
        return withSmooth(prevAnswer.correct ? palette.green : palette.red);
      }

      return withSmooth(palette.available);
    },
    [perf.leafletSmoothFactor],
  );

  const getStyle = useCallback(
    (feature: Feature | undefined) =>
      getStyleFromState(
        feature,
        stateRef.current.answers,
        stateRef.current.feedback,
        stateRef.current.typingSolvedIds,
        stateRef.current.typingMissedIds,
        stateRef.current.typingHighlightId,
        stateRef.current.basemap,
        stateRef.current.isDark,
      ),
    [getStyleFromState],
  );

  // Separate SVG hover overlay on its own pane above regions so hovering thickens borders visibly
  useEffect(() => {
    if (!map) return;
    const hoverPane = map.getPane('map-quiz-hover') ?? map.createPane('map-quiz-hover');
    hoverPane.style.zIndex = '450';
    hoverPane.style.pointerEvents = 'none';

    const hoverRenderer = L.svg({ padding: 0.5, pane: 'map-quiz-hover' });
    const hoverLayer = L.geoJSON(undefined, {
      pane: 'map-quiz-hover',
      renderer: hoverRenderer,
      interactive: false,
      style: () => getHoverStyle(stateRef.current.basemap, stateRef.current.isDark),
    } as L.GeoJSONOptions & { renderer: L.Renderer }).addTo(map);
    hoverLayerRef.current = hoverLayer;

    const onMapMouseOut = () => {
      hoverLayer.clearLayers();
      if (activeHoverLayerRef.current) {
        const prev = activeHoverLayerRef.current;
        const name = prev.feature?.properties?.name;
        if (typeof name === 'string') {
          restoreRegionTooltip(
            prev,
            name,
            currentVisibleNames(),
          );
        } else {
          prev.closeTooltip?.();
        }
        activeHoverLayerRef.current = null;
      }
    };

    const currentVisibleNames = () => stateRef.current.visibleRegionNames;
    map.on('mouseout', onMapMouseOut);
    return () => {
      map.off('mouseout', onMapMouseOut);
      hoverLayer.remove();
      hoverLayerRef.current = null;
    };
  }, [map]);

  useEffect(() => {
    hoverLayerRef.current?.setStyle(() => getHoverStyle(basemap, isDark));
  }, [basemap, isDark]);

  // Update polygon styles on answer/feedback/typing/basemap/theme change
  useEffect(() => {
    const group = geoJsonLayerRef.current;
    if (!group) return;
    group.eachLayer((item) => {
      const layer = item as FeatureLayer;
      const feature = layer.feature;
      if (!feature) return;
      const entityId = Number(feature.properties?.id);
      layer.setStyle(getStyleFromState(feature, answers, feedback, typingSolvedIds, typingMissedIds, typingHighlightId, basemap, isDark));

      if (
        (feedback && (entityId === feedback.targetId || entityId === feedback.clickedId)) ||
        (typingHighlightId !== null && typingHighlightId !== undefined && entityId === typingHighlightId)
      ) {
        layer.bringToFront();
      }
    });
  }, [answers, feedback, geoJsonData, getStyleFromState, typingSolvedIds, typingMissedIds, typingHighlightId, basemap, isDark]);

  // Update tooltips: label-free during active rounds, revealed on completed/answered polygons
  useEffect(() => {
    const group = geoJsonLayerRef.current;
    if (!group) return;
    group.eachLayer((item) => {
      const layer = item as FeatureLayer;
      const name = layer.feature?.properties?.name;
      if (typeof name !== 'string' || !name) return;
      bindRegionTooltip(layer, name, hideUnlistedTooltips, visibleRegionNames);
    });
  }, [geoJsonData, hideUnlistedTooltips, visibleRegionNames]);

  const onEachFeature = useCallback(
    (feature: Feature, layer: L.Layer) => {
      const entityId = Number(feature.properties?.id);
      const name = String(feature.properties?.name ?? '');

      layer.on({
        click: () => {
          const { disabled: isDisabled, isCompleted: done, onSelectEntity: select } = stateRef.current;
          if (isDisabled || done) return;
          if (Number.isFinite(entityId) && name) {
            select({ id: entityId, name });
          }
        },
        mouseover: (event: L.LeafletMouseEvent) => {
          if (typeof window !== 'undefined' && !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
          const activeLayer = layer as FeatureLayer;
          if (activeHoverLayerRef.current && activeHoverLayerRef.current !== activeLayer) {
            const previous = activeHoverLayerRef.current;
            const previousName = previous.feature?.properties?.name;
            if (typeof previousName === 'string') {
              restoreRegionTooltip(previous, previousName, stateRef.current.visibleRegionNames);
            } else {
              previous.closeTooltip?.();
            }
          }
          activeHoverLayerRef.current = activeLayer;
          if (hoverLayerRef.current) {
            hoverLayerRef.current.clearLayers();
            hoverLayerRef.current.addData(feature);
          }
          activeLayer.openTooltip?.(event.latlng);
        },
        mouseout: () => {
          const activeLayer = layer as FeatureLayer;
          if (name) {
            restoreRegionTooltip(activeLayer, name, stateRef.current.visibleRegionNames);
          } else {
            activeLayer.closeTooltip?.();
          }
          if (activeHoverLayerRef.current === activeLayer) {
            hoverLayerRef.current?.clearLayers();
            activeHoverLayerRef.current = null;
          }
        },
      });

      if (name) {
        bindRegionTooltip(
          layer,
          name,
          stateRef.current.hideUnlistedTooltips,
          stateRef.current.visibleRegionNames,
        );
      }
    },
    [],
  );

  const isFeatureMarked = useCallback(
    (feature: Feature): boolean => {
      const entityId = Number(feature.properties?.id);
      if (!Number.isFinite(entityId)) return false;
      if (typingSolvedIds !== undefined) {
        return (
          typingHighlightId === entityId ||
          typingSolvedIds.has(entityId) ||
          Boolean(typingMissedIds?.has(entityId))
        );
      }
      if (feedback && (entityId === feedback.targetId || entityId === feedback.clickedId)) {
        return true;
      }
      return answers.some((ans) => ans.target_id === entityId);
    },
    [answers, feedback, typingSolvedIds, typingMissedIds, typingHighlightId],
  );

  const handleGlobeSelect = useCallback(
    (entityId: number, entityName: string) => {
      if (disabled || isCompleted) return;
      onSelectEntity({ id: entityId, name: entityName });
    },
    [disabled, isCompleted, onSelectEntity],
  );

  if (!geoJsonData) {
    return (
      <MapLoading
        className={
          className ??
          'border border-[var(--map-frame-border)] rounded-xl shadow-lg h-[400px] md:h-[600px]'
        }
        error={mapError}
        onRetry={onRetryMap ?? retryMap}
      />
    );
  }

  return (
    <div
      className={`w-full overflow-hidden relative ${
        className ??
        'bg-[var(--map-ocean)] border border-[var(--map-frame-border)] rounded-xl shadow-lg h-[400px] md:h-[600px]'
      }`}
      style={MAP_THEME_CSS_VARIABLES as CSSProperties}
    >
      <style>{`
        .leaflet-interactive:focus {
          outline: none;
        }
        .leaflet-interactive:focus-visible {
          outline: 3px solid #f59e0b;
          outline-offset: 2px;
        }
        .leaflet-tooltip {
          pointer-events: none !important;
        }
        .leaflet-top, .leaflet-bottom, .leaflet-control {
          z-index: 1050 !important;
        }
        [data-theme="dark"] .map-quiz-dark-tiles .leaflet-tile-pane {
          filter: brightness(1.08) contrast(1.1);
        }
        [data-theme="dark"] .map-quiz-surface .leaflet-control-zoom a {
          background-color: #161d24;
          border-color: #4c565e;
          color: #ede8dc;
        }
        [data-theme="dark"] .map-quiz-surface .leaflet-control-zoom a:hover,
        [data-theme="dark"] .map-quiz-surface .leaflet-control-zoom a:focus {
          background-color: #232d37;
          color: #ffffff;
        }
        [data-theme="dark"] .map-quiz-surface .leaflet-tooltip {
          color: #ede8dc;
          background-color: #161d24;
          border-color: #4c565e;
          box-shadow: 0 2px 8px rgba(0, 0, 0, 0.45);
        }
      `}</style>

      {useWebGLMap ? (
        <>
          <Suspense fallback={<MapLoading className="h-full w-full" error={false} onRetry={onRetryMap ?? retryMap} />}>
            <MapQuizGlobe
              geoJsonData={geoJsonData}
              center={config.center}
              leafletZoom={config.zoom}
              leafletMinZoom={config.minZoom}
              maxZoom={config.maxZoom}
              basemap={basemap}
              getFeatureStyle={getStyle}
              isFeatureMarked={isFeatureMarked}
              hideUnlistedTooltips={hideUnlistedTooltips}
              visibleRegionNames={visibleRegionNames}
              disabled={disabled || isCompleted}
              resetSignal={resetSignal}
              highlightEntityId={typingHighlightId}
              zoomInNonce={zoomInNonce}
              zoomOutNonce={zoomOutNonce}
              onSelectEntity={handleGlobeSelect}
              onWebGLError={handleWebGLError}
              projectionMode={activeProjection}
            />
          </Suspense>
          <div className="absolute bottom-2 left-2 sm:bottom-3 sm:left-3 z-[600] flex flex-col overflow-hidden rounded border border-app-border/45 bg-app-surface/95 shadow-sm">
            <button
              type="button"
              onClick={() => setZoomInNonce((n) => n + 1)}
              title="Zoom in"
              aria-label="Zoom in"
              className="flex h-8 w-8 items-center justify-center text-app-text hover:bg-app-surface-muted transition-colors cursor-pointer"
            >
              <Plus size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setZoomOutNonce((n) => n + 1)}
              title="Zoom out"
              aria-label="Zoom out"
              className="flex h-8 w-8 items-center justify-center border-t border-app-border/35 text-app-text hover:bg-app-surface-muted transition-colors cursor-pointer"
            >
              <Minus size={15} aria-hidden="true" />
            </button>
          </div>
        </>
      ) : (
        <MapContainer
          key={scope}
        className={
          basemap === 'atlas'
            ? 'antique-map-surface'
            : isDark && basemap === 'map'
              ? 'map-quiz-surface map-quiz-dark-tiles'
              : 'map-quiz-surface'
        }
        center={config.center}
        zoom={config.zoom}
        minZoom={config.minZoom}
        maxZoom={config.maxZoom}
        maxBounds={EARTH_PAN_BOUNDS}
        maxBoundsViscosity={0}
        worldCopyJump={false}
        style={{
          height: '100%',
          width: '100%',
          background:
            basemap === 'map'
              ? isDark
                ? '#1b1f24'
                : '#e8f0f7'
              : basemap === 'satellite'
                ? '#0f172a'
                : MAP_THEME.map.backgroundColor,
        }}
        attributionControl={false}
        zoomControl={false}
        wheelDebounceTime={40}
        wheelPxPerZoomLevel={60}
        zoomSnap={0}
        zoomDelta={0.5}
        doubleClickZoom={!L.Browser.mobile}
        ref={setMap}
        renderer={renderer}
      >
        {basemap === 'map' ? (
          <TileLayer
            key={isDark ? 'map-dark' : 'map-light'}
            url={
              isDark
                ? 'https://gisco-services.ec.europa.eu/maps/tiles/OSMDarkGrayBackground/EPSG3857/{z}/{x}/{y}.png'
                : 'https://gisco-services.ec.europa.eu/maps/tiles/OSMBlossomBackground/EPSG3857/{z}/{x}/{y}.png'
            }
            maxNativeZoom={18}
            maxZoom={18}
            opacity={isDark ? 0.98 : 0.96}
            updateWhenZooming={false}
            updateWhenIdle={perf.isTouch}
            keepBuffer={perf.isTouch ? 1 : 2}
          />
        ) : basemap === 'satellite' ? (
          <TileLayer
            key="satellite"
            url="https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg"
            maxNativeZoom={13}
            maxZoom={18}
            opacity={0.94}
            updateWhenZooming={false}
            updateWhenIdle={perf.isTouch}
            keepBuffer={perf.isTouch ? 1 : 2}
          />
        ) : (
          <ParchmentWorldBackdrop />
        )}

        <GeoJSON
          key={`${scope}-layer`}
          data={geoJsonData}
          style={getStyle}
          onEachFeature={onEachFeature}
          ref={geoJsonLayerRef}
        />

        <MapBoundsController
          geoJsonData={geoJsonData}
          resetSignal={resetSignal}
          highlightEntityId={typingHighlightId}
        />
        <ZoomControl position="bottomleft" />
        {basemap === 'atlas' && (
          <>
            <MapCartographicTexture />
            <MapPaperEdge bounds={WORLD_SHEET_BOUNDS} />
          </>
        )}
      </MapContainer>
      )}

      <div className="absolute bottom-2 right-2 sm:bottom-3 sm:right-3 z-[600] flex flex-col items-end gap-1">
        {canToggleGlobe && (
          <div
            role="group"
            aria-label="Map projection"
            className="inline-flex border border-app-border/45 bg-app-surface/95 shadow-sm text-[10px] sm:text-[11px] font-mono"
          >
            <button
              type="button"
              onClick={() => handleProjectionChange('globe')}
              aria-pressed={activeProjection === 'globe'}
              title="3D globe (flattens as you zoom in)"
              aria-label="Switch to 3D globe"
              className={`inline-flex items-center gap-1 px-2 py-1 sm:px-2.5 transition-colors cursor-pointer ${
                activeProjection === 'globe'
                  ? 'bg-app-accent text-white font-semibold'
                  : 'text-app-text-secondary hover:bg-app-surface-muted hover:text-app-text'
              }`}
            >
              <Globe size={11} aria-hidden="true" />
              <span>3D</span>
            </button>
            <button
              type="button"
              onClick={() => handleProjectionChange('flat')}
              aria-pressed={activeProjection === 'flat'}
              title="2D flat map"
              aria-label="Switch to 2D flat map"
              className={`inline-flex items-center gap-1 border-l border-app-border/35 px-2 py-1 sm:px-2.5 transition-colors cursor-pointer ${
                activeProjection === 'flat'
                  ? 'bg-app-accent text-white font-semibold'
                  : 'text-app-text-secondary hover:bg-app-surface-muted hover:text-app-text'
              }`}
            >
              <MapIcon size={11} aria-hidden="true" />
              <span>2D</span>
            </button>
          </div>
        )}
        <div
          role="group"
          aria-label="Map background style"
          className="inline-flex border border-app-border/45 bg-app-surface/95 shadow-sm text-[10px] sm:text-[11px] font-mono"
        >
          <button
            type="button"
            onClick={() => handleSelectBasemap('map')}
            aria-pressed={basemap === 'map'}
            className={`px-2 py-1 sm:px-2.5 transition-colors cursor-pointer ${
              basemap === 'map'
                ? 'bg-app-accent text-white font-semibold'
                : 'text-app-text-secondary hover:bg-app-surface-muted hover:text-app-text'
            }`}
          >
            Map
          </button>
          <button
            type="button"
            onClick={() => handleSelectBasemap('satellite')}
            aria-pressed={basemap === 'satellite'}
            className={`px-2 py-1 sm:px-2.5 transition-colors cursor-pointer ${
              basemap === 'satellite'
                ? 'bg-app-accent text-white font-semibold'
                : 'text-app-text-secondary hover:bg-app-surface-muted hover:text-app-text'
            }`}
          >
            Satellite
          </button>
          <button
            type="button"
            onClick={() => handleSelectBasemap('atlas')}
            aria-pressed={basemap === 'atlas'}
            className={`px-2 py-1 sm:px-2.5 transition-colors cursor-pointer ${
              basemap === 'atlas'
                ? 'bg-app-accent text-white font-semibold'
                : 'text-app-text-secondary hover:bg-app-surface-muted hover:text-app-text'
            }`}
          >
            Atlas
          </button>
        </div>
        {basemap === 'map' && (
          <span className="max-w-[calc(100vw-5.5rem)] truncate rounded bg-app-surface/90 px-1.5 py-0.5 font-mono text-[8.5px] sm:text-[9px] text-app-text-secondary border border-app-border/25">
            ©{' '}
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-app-text"
            >
              OpenStreetMap contributors
            </a>{' '}
            ·{' '}
            <a
              href="https://ec.europa.eu/eurostat/web/gisco"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-app-text"
            >
              GISCO/Eurostat
            </a>
          </span>
        )}
        {basemap === 'satellite' && (
          <span className="max-w-[calc(100vw-5.5rem)] truncate rounded bg-black/60 px-1.5 py-0.5 font-mono text-[8.5px] sm:text-[9px] text-white/85">
            <a
              href="https://s2maps.eu"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-white"
            >
              Sentinel-2 cloudless
            </a>{' '}
            by{' '}
            <a
              href="https://eox.at"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-white"
            >
              EOX
            </a>{' '}
            (Copernicus)
          </span>
        )}
      </div>
    </div>
  );
}
