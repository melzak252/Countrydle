
import { Suspense, lazy, useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback, type CSSProperties } from 'react';
import { MapContainer, GeoJSON, TileLayer, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { useUSStatesGameStore, type MapMarkerColor } from '../stores/gameStore';
import { useThemeStore } from '../stores/themeStore';
import L, { type PathOptions } from 'leaflet';
import type { Feature, FeatureCollection } from 'geojson';
import { Bot, Check, Eraser, Globe, Home, Map as MapIcon, Minus, Plus } from 'lucide-react';
import type { MapInteractionState } from '../lib/mapMarkings';
import { useMapData } from '../hooks/useMapData';
import { useMapZoomSync } from '../hooks/useMapZoomSync';
import MapLoading from './MapLoading';
import { focusMapBounds, resetMapView, trackMapZoom } from '../lib/mapView';
import { createMapRenderer } from '../lib/mapRenderer';
import {
  bindMapRegionHintAccessibility,
  bindRegionTooltip,
  getRegionHint,
  restoreRegionTooltip,
  routeMapRegionActivation,
} from '../lib/mapRegionTooltips';
import { normalizeMapRegionName } from '../lib/mapGameMode';
import { getRegionFeatureStyle, MAP_THEME, MAP_THEME_CSS_VARIABLES } from '../lib/mapTheme';
import {
  adaptCountryStyleForBasemap,
  canUseGlobeMap,
  getInitialProjectionMode,
  saveProjectionMode,
  WORLD_BASEMAP_TILE_URLS,
  type MapProjectionMode,
} from '../lib/mapProjection';
import { US_STATES_PAN_BOUNDS } from '../lib/mapBounds';

const WorldGlobeMap = lazy(() => import('./WorldGlobeMap'));

const DARK_MAP_CONTROL_CSS_VARS = {
  '--map-control-bg': 'rgba(20, 29, 39, 0.92)',
  '--map-control-active': '#2a3b4e',
  '--map-control-hover': '#223142',
  '--map-control-ink': '#cbd5e1',
  '--map-control-strong-ink': '#f8fafc',
  '--map-control-muted-ink': '#8fa1b5',
  '--map-control-border': '#38495c',
  '--map-control-strong-border': '#5a738d',
  '--map-control-focus': '#6ea8fe',
} as const;

const US_MARKER_COLORS: { color: MapMarkerColor; label: string }[] = [
  { color: 'green', label: 'Green marker' },
  { color: 'red', label: 'Red marker' },
  { color: 'blue', label: 'Blue marker' },
  { color: 'orange', label: 'Orange marker' },
];

type FeatureLayer = L.Path & { feature?: Feature };
const EMPTY_REGION_NAMES: readonly string[] = [];

const EMPTY_REGION_HINTS: Readonly<Record<string, string>> = {};

interface USStatesMapProps {
  correctStateName?: string;
  className?: string;
  onStateClick?: (name: string) => void;
  hideUnlistedTooltips?: boolean;
  visibleRegionNames?: readonly string[];
  showMapToolbar?: boolean;
  onRetryMap?: () => void;
  regionHints?: Readonly<Record<string, string>>;
  activeHintName?: string | null;
  onHintOpen?: (name: string) => void;
  onHintClose?: (name: string) => void;
}

function MapController({ correctName, geoJsonData, isGameOver }: { correctName?: string, geoJsonData: FeatureCollection | null, isGameOver: boolean }) {
  const map = useMap();
  useMapZoomSync(map);
  useEffect(() => trackMapZoom(map), [map]);

  useEffect(() => {
    const container = map.getContainer();
    if (!container) return;
    map.invalidateSize();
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
  }, [map]);

  useEffect(() => {
    if (isGameOver && correctName && geoJsonData) {
      const correctFeature = geoJsonData.features.find((f) =>
        f.properties?.name.toUpperCase() === correctName.toUpperCase()
      );

      if (correctFeature) {
        const layer = L.geoJSON(correctFeature);
        const bounds = layer.getBounds();
        if (bounds.isValid()) {
            focusMapBounds(map, bounds);
        }
      }
    }
  }, [isGameOver, correctName, geoJsonData, map]);

  return null;
}

export default function USStatesMap({ correctStateName, className }: USStatesMapProps) {
  const state = useUSStatesGameStore();
  return <ControlledUSStatesMap className={className}
    correctStateName={correctStateName || state.correctEntity?.name}
    interaction={{
      entityMarkings: state.entityMarkings,
      autoEntityMarkings: state.autoEntityMarkings,
      showAutoMarkings: state.showAutoMarkings,
      onToggleAutoMarkings: state.toggleAutoMarkings,
      activeMarkerColor: state.activeMarkerColor,
      setActiveMarkerColor: state.setActiveMarkerColor,
      handleEntityMapClick: state.handleEntityMapClick,
      clearMapMarkings: state.clearMapMarkings,
      isGameOver: !!state.gameState?.is_game_over,
    }} />;
}

export function ControlledUSStatesMap({
  correctStateName,
  className,
  onStateClick,
  interaction,
  hideUnlistedTooltips = false,
  visibleRegionNames = EMPTY_REGION_NAMES,
  regionHints = EMPTY_REGION_HINTS,
  activeHintName = null,
  onHintOpen,
  onHintClose,
  showMapToolbar = true,
  onRetryMap,
}: USStatesMapProps & { interaction: MapInteractionState }) {
  const { data: rawGeoJsonData, error: mapError, retry: retryMap } = useMapData('/us-states.geojson');
  // Exclude antimeridian-wrapping Aleutian islands (< -180° or > 0°) so all states sit cleanly inside the frame.
  const geoJsonData = useMemo<FeatureCollection | null>(() => {
    if (!rawGeoJsonData) return null;
    return {
      ...rawGeoJsonData,
      features: rawGeoJsonData.features.map((feature) => {
        if (feature.geometry?.type !== 'MultiPolygon') return feature;
        const filtered = feature.geometry.coordinates.filter((poly) =>
          poly[0]?.every(([lng]) => lng >= -180 && lng <= 0),
        );
        return {
          ...feature,
          geometry: { ...feature.geometry, coordinates: filtered },
        };
      }),
    };
  }, [rawGeoJsonData]);
  const [map, setMap] = useState<L.Map | null>(null);
  const [renderer] = useState(createMapRenderer);
  
  
  const {
    entityMarkings,
    autoEntityMarkings,
    showAutoMarkings = true,
    activeMarkerColor,
    setActiveMarkerColor,
    clearMapMarkings,
    isGameOver,
  } = interaction;
  const revealedName = isGameOver ? correctStateName : undefined;
  // Leaflet retains handlers from layer creation; refs keep them on the current props.
  const isDark = useThemeStore((state) => state.theme === 'dark');
  const hasRegionHints = Object.keys(regionHints).length > 0;
  const canToggleGlobe = useMemo(() => !hasRegionHints && canUseGlobeMap(), [hasRegionHints]);
  const [projectionMode, setProjectionMode] = useState<MapProjectionMode>(() =>
    canToggleGlobe ? getInitialProjectionMode() : 'flat',
  );
  const [resetNonce, setResetNonce] = useState(0);
  const [focusCorrectNonce, setFocusCorrectNonce] = useState(0);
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

  const current = useRef({
    interaction,
    revealedName,
    onStateClick,
    hideUnlistedTooltips,
    visibleRegionNames,
    regionHints,
    activeHintName,
    onHintOpen,
    onHintClose,
    isDark,
  });
  useLayoutEffect(() => {
    current.current = {
      interaction,
      revealedName,
      onStateClick,
      hideUnlistedTooltips,
      visibleRegionNames,
      regionHints,
      activeHintName,
      onHintOpen,
      onHintClose,
      isDark,
    };
  }, [
    interaction,
    revealedName,
    onStateClick,
    hideUnlistedTooltips,
    visibleRegionNames,
    regionHints,
    activeHintName,
    onHintOpen,
    onHintClose,
    isDark,
  ]);
  const geoJsonLayerRef = useRef<L.GeoJSON | null>(null);
  const activeHoverLayerRef = useRef<FeatureLayer | null>(null);
  const lastHintLatLngRef = useRef<L.LatLng | null>(null);
  const hintAccessibilityCleanup = useRef(new WeakMap<L.Layer, () => void>());
  const bindHintAccessibility = useCallback((layer: FeatureLayer, name: string) => {
    const existingCleanup = hintAccessibilityCleanup.current.get(layer);
    if (!current.current.hideUnlistedTooltips) {
      existingCleanup?.();
      hintAccessibilityCleanup.current.delete(layer);
      return;
    }

    const attach = () => {
      const path = layer.getElement();
      if (!path) return;
      hintAccessibilityCleanup.current.get(layer)?.();
      const hint = getRegionHint(name, current.current.regionHints);
      const cleanup = bindMapRegionHintAccessibility(
        path,
        name,
        hint,
        (regionName) => {
          current.current.onHintOpen?.(regionName);
          layer.openTooltip?.();
        },
        (regionName) => {
          current.current.onHintClose?.(regionName);
          layer.closeTooltip?.();
        },
      );
      hintAccessibilityCleanup.current.set(layer, cleanup);
    };

    if (layer.getElement()) attach();
    else layer.once('add', attach);
  }, []);


  const getStyleFromState = useCallback((
    feature: Feature | undefined,
    markings: Record<string, MapMarkerColor>,
    currentCorrect?: string,
    autoMarkings?: Record<string, MapMarkerColor>,
    showAuto = true,
    darkMode = false,
  ): PathOptions => {
    const rawName = feature?.properties?.name;
    const base = getRegionFeatureStyle(rawName, markings, currentCorrect, autoMarkings, showAuto);
    const upperKey = typeof rawName === 'string' ? rawName.toUpperCase() : '';
    const normKey = typeof rawName === 'string' ? normalizeMapRegionName(rawName) : '';
    const isCorrect = Boolean(currentCorrect && rawName && upperKey === currentCorrect.toUpperCase());
    const hasManual = Boolean(upperKey && markings[upperKey]);
    const hasAuto = Boolean(showAuto && (autoMarkings?.[normKey] ?? autoMarkings?.[upperKey]));
    return adaptCountryStyleForBasemap(base, {
      isDark: darkMode,
      isAvailable: Boolean(rawName),
      isCorrect,
      isMarked: hasManual || hasAuto,
    });
  }, []);

  const getStyle = useCallback((feature: Feature | undefined) => (
    getStyleFromState(
      feature,
      current.current.interaction.entityMarkings,
      current.current.revealedName,
      current.current.interaction.autoEntityMarkings,
      current.current.interaction.showAutoMarkings !== false,
      current.current.isDark,
    )
  ), [getStyleFromState]);
  const hoverLayerRef = useRef<L.GeoJSON | null>(null);
  useEffect(() => {
    if (!map) return;
    const hoverRenderer = L.svg({ padding: 0.5 });
    const dark = current.current.isDark;
    const hoverLayer = L.geoJSON(undefined, {
      renderer: hoverRenderer,
      interactive: false,
      style: {
        weight: 2,
        color: dark ? '#f8fafc' : MAP_THEME.controls.strongInk,
        fillColor: dark ? '#f8fafc' : MAP_THEME.controls.ink,
        fillOpacity: dark ? 0.14 : 0.12,
      },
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
            current.current.visibleRegionNames,
            getRegionHint(name, current.current.regionHints),
            current.current.activeHintName,
          );
        }
        else prev.closeTooltip?.();
        activeHoverLayerRef.current = null;
      }
    };
    map.on('mouseout', onMapMouseOut);
    return () => {
      map.off('mouseout', onMapMouseOut);
      hoverLayer.remove();
      hoverLayerRef.current = null;
    };
  }, [map]);

  useEffect(() => {
    hoverLayerRef.current?.setStyle({
      weight: 2,
      color: isDark ? '#f8fafc' : MAP_THEME.controls.strongInk,
      fillColor: isDark ? '#f8fafc' : MAP_THEME.controls.ink,
      fillOpacity: isDark ? 0.14 : 0.12,
    });
  }, [isDark]);

  useEffect(() => {
    if (geoJsonLayerRef.current) {
      geoJsonLayerRef.current.eachLayer((item) => {
        const layer = item as FeatureLayer;
        const feature = layer.feature;
        if (feature) {
          const newStyle = getStyleFromState(
            feature,
            entityMarkings,
            revealedName,
            autoEntityMarkings,
            showAutoMarkings,
            isDark,
          );
          layer.setStyle(newStyle);

          if (revealedName && feature.properties?.name.toUpperCase() === revealedName.toUpperCase()) {
            layer.bringToFront();
          }
        }
      });
    }
  }, [entityMarkings, autoEntityMarkings, showAutoMarkings, revealedName, geoJsonData, isDark, getStyleFromState]);
  useEffect(() => {
    geoJsonLayerRef.current?.eachLayer((item) => {
      const layer = item as FeatureLayer;
      const name = layer.feature?.properties?.name;
      if (typeof name !== 'string') return;
      const hint = getRegionHint(name, regionHints);
      bindRegionTooltip(layer, name, hideUnlistedTooltips, visibleRegionNames, hint);
      bindHintAccessibility(layer, name);
      if (hint && activeHintName && normalizeMapRegionName(activeHintName) === normalizeMapRegionName(name)) {
        layer.openTooltip?.(lastHintLatLngRef.current ?? undefined);
      } else if (hint) {
        layer.closeTooltip?.();
      }
    });
  }, [geoJsonData, hideUnlistedTooltips, visibleRegionNames, regionHints, activeHintName, bindHintAccessibility]);

  const onEachFeature = (feature: Feature, layer: L.Layer) => {
    const name = feature.properties?.name;

    layer.on({
      click: (event: L.LeafletMouseEvent) => {
        if (typeof name !== 'string') return;
        routeMapRegionActivation(
          name,
          current.current.visibleRegionNames,
          (regionName) => {
            if (!getRegionHint(regionName, current.current.regionHints)) return;
            lastHintLatLngRef.current = event.latlng;
            current.current.onHintOpen?.(regionName);
            layer.openTooltip?.(event.latlng);
          },
          (regionName) => {
            if (current.current.activeHintName) {
              current.current.onHintClose?.(current.current.activeHintName);
            }
            current.current.interaction.handleEntityMapClick(regionName.toUpperCase(), false);
            current.current.onStateClick?.(regionName);
          },
        );
      },
      contextmenu: (event: L.LeafletMouseEvent) => {
        event.originalEvent?.preventDefault?.();
        if (typeof name === 'string') current.current.interaction.handleEntityMapClick(name.toUpperCase(), true);
      },
      mouseover: (event: L.LeafletMouseEvent) => {
        if (typeof window !== 'undefined' && !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
        const activeLayer = layer as FeatureLayer;
        if (activeHoverLayerRef.current && activeHoverLayerRef.current !== activeLayer) {
          const previous = activeHoverLayerRef.current;
          const previousName = previous.feature?.properties?.name;
          if (typeof previousName === 'string') {
            restoreRegionTooltip(
              previous,
              previousName,
              current.current.visibleRegionNames,
              getRegionHint(previousName, current.current.regionHints),
              current.current.activeHintName,
            );
          } else {
            previous.closeTooltip?.();
          }
        }
        activeHoverLayerRef.current = activeLayer;
        if (hoverLayerRef.current) {
          hoverLayerRef.current.clearLayers();
          hoverLayerRef.current.addData(feature);
          hoverLayerRef.current.bringToFront();
        }
        activeLayer.openTooltip?.(event.latlng);
      },
      mouseout: () => {
        const activeLayer = layer as FeatureLayer;
        if (typeof name === 'string') {
          restoreRegionTooltip(
            activeLayer,
            name,
            current.current.visibleRegionNames,
            getRegionHint(name, current.current.regionHints),
            current.current.activeHintName,
          );
        } else {
          activeLayer.closeTooltip?.();
        }
        if (activeHoverLayerRef.current === activeLayer) {
          hoverLayerRef.current?.clearLayers();
          activeHoverLayerRef.current = null;
        }
      },
    });

    if (typeof name === 'string') {
      const featureLayer = layer as FeatureLayer;
      bindRegionTooltip(
        layer,
        name,
        current.current.hideUnlistedTooltips,
        current.current.visibleRegionNames,
        getRegionHint(name, current.current.regionHints),
      );
      bindHintAccessibility(featureLayer, name);
    }
  };

  const handleZoomToCorrect = () => {
    if (useWebGLMap) {
      setFocusCorrectNonce((n) => n + 1);
      return;
    }
    const targetName = revealedName;
    
    if (map && targetName && geoJsonData) {
      const correctFeature = geoJsonData.features.find((f) =>
        f.properties?.name.toUpperCase() === targetName.toUpperCase()
      );

      if (correctFeature) {
        const layer = L.geoJSON(correctFeature);
        const bounds = layer.getBounds();
        if (bounds.isValid()) {
            focusMapBounds(map, bounds);
        }
      }
    }
  };

  const isMobileViewport = typeof window !== 'undefined' && window.innerWidth < 768;
  const defaultCenter: [number, number] = isMobileViewport ? [38.5, -96.5] : [46, -124];
  const defaultZoom = isMobileViewport ? 2.4 : 3.4;

  const handleZoomIn = () => {
    if (useWebGLMap) {
      setZoomInNonce((n) => n + 1);
      return;
    }
    map?.zoomIn();
  };

  const handleZoomOut = () => {
    if (useWebGLMap) {
      setZoomOutNonce((n) => n + 1);
      return;
    }
    map?.zoomOut();
  };

  const handleReset = () => {
    if (useWebGLMap) {
      setResetNonce((n) => n + 1);
      return;
    }
    if (map) resetMapView(map, defaultCenter, defaultZoom);
  };

  if (!geoJsonData) {
    return <MapLoading className={className ?? 'border border-[var(--map-frame-border)] rounded-xl shadow-lg h-[400px] md:h-[600px]'} error={mapError} onRetry={onRetryMap ?? retryMap} />;
  }

  const utilBtnBase = 'flex h-8 w-8 items-center justify-center transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--map-control-focus)]';

  return (
    <div
      className={`us-states-map-theme w-full overflow-hidden relative ${className ? className : 'bg-[var(--map-ocean)] border border-[var(--map-frame-border)] rounded-xl shadow-lg h-[400px] md:h-[600px]'}`}
      style={{
        ...MAP_THEME_CSS_VARIABLES,
        ...(isDark ? DARK_MAP_CONTROL_CSS_VARS : {}),
      } as CSSProperties}
    >
      <style>{`
        .us-states-map-theme .leaflet-interactive:focus {
            outline: none;
        }
        .us-states-map-theme .leaflet-interactive:focus-visible {
            outline: 3px solid #f59e0b;
            outline-offset: 2px;
        }
        .us-states-map-theme .leaflet-tooltip {
            pointer-events: none !important;
        }
        .us-states-map-theme .leaflet-top,
        .us-states-map-theme .leaflet-bottom,
        .us-states-map-theme .leaflet-control {
            z-index: 1050 !important;
        }
        [data-theme="dark"] .world-flat-dark-tiles .leaflet-tile-pane {
            filter: brightness(1.26) contrast(1.06);
        }
      `}</style>

      {/* Unified top-left control dock */}
      <div
        className="absolute top-2.5 left-2.5 md:top-3 md:left-3 z-[1050] flex flex-col items-start gap-1.5 max-w-[calc(100%-1.25rem)]"
        aria-label="Map controls"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <div
            role="group"
            aria-label="Zoom controls"
            className="flex items-center overflow-hidden rounded border border-[var(--map-control-border)] bg-[var(--map-control-bg)] shadow-sm backdrop-blur-sm"
          >
            <button
              type="button"
              onClick={handleZoomIn}
              title="Zoom in"
              aria-label="Zoom in"
              className={`${utilBtnBase} text-[var(--map-control-ink)] hover:bg-[var(--map-control-hover)] hover:text-[var(--map-control-strong-ink)]`}
            >
              <Plus size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleZoomOut}
              title="Zoom out"
              aria-label="Zoom out"
              className={`${utilBtnBase} border-l border-[var(--map-control-border)] text-[var(--map-control-ink)] hover:bg-[var(--map-control-hover)] hover:text-[var(--map-control-strong-ink)]`}
            >
              <Minus size={15} aria-hidden="true" />
            </button>
          </div>

          {canToggleGlobe && (
            <div
              role="group"
              aria-label="Map projection"
              className="flex items-center overflow-hidden rounded border border-[var(--map-control-border)] bg-[var(--map-control-bg)] shadow-sm backdrop-blur-sm"
            >
              <button
                type="button"
                onClick={() => handleProjectionChange('globe')}
                aria-pressed={activeProjection === 'globe'}
                title="3D globe (flattens as you zoom in)"
                aria-label="Switch to 3D globe"
                className={`flex h-8 items-center justify-center gap-1 px-2 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--map-control-focus)] ${
                  activeProjection === 'globe'
                    ? 'bg-[var(--map-control-active)] text-[var(--map-control-strong-ink)]'
                    : 'text-[var(--map-control-muted-ink)] hover:bg-[var(--map-control-hover)] hover:text-[var(--map-control-ink)]'
                }`}
              >
                <Globe size={13} aria-hidden="true" />
                <span>3D</span>
              </button>
              <button
                type="button"
                onClick={() => handleProjectionChange('flat')}
                aria-pressed={activeProjection === 'flat'}
                title="2D flat map"
                aria-label="Switch to 2D flat map"
                className={`flex h-8 items-center justify-center gap-1 border-l border-[var(--map-control-border)] px-2 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--map-control-focus)] ${
                  activeProjection === 'flat'
                    ? 'bg-[var(--map-control-active)] text-[var(--map-control-strong-ink)]'
                    : 'text-[var(--map-control-muted-ink)] hover:bg-[var(--map-control-hover)] hover:text-[var(--map-control-ink)]'
                }`}
              >
                <MapIcon size={13} aria-hidden="true" />
                <span>2D</span>
              </button>
            </div>
          )}

          <div
            role="group"
            aria-label="Map tools"
            className="flex items-center overflow-hidden rounded border border-[var(--map-control-border)] bg-[var(--map-control-bg)] shadow-sm backdrop-blur-sm"
          >
            <button
              type="button"
              onClick={handleReset}
              title="Reset view"
              aria-label="Reset view"
              className={`${utilBtnBase} text-[var(--map-control-ink)] hover:bg-[var(--map-control-hover)] hover:text-[var(--map-control-strong-ink)]`}
            >
              <Home size={14} aria-hidden="true" />
            </button>
            {showMapToolbar && interaction.onToggleAutoMarkings && (
              <button
                type="button"
                onClick={interaction.onToggleAutoMarkings}
                title={showAutoMarkings ? 'Hide bot coloring' : 'Show bot coloring'}
                aria-label={showAutoMarkings ? 'Hide bot coloring' : 'Show bot coloring'}
                aria-pressed={showAutoMarkings}
                className={`${utilBtnBase} border-l border-[var(--map-control-border)] ${
                  showAutoMarkings
                    ? 'bg-[var(--map-control-active)] text-[var(--map-control-strong-ink)]'
                    : 'text-[var(--map-control-muted-ink)] hover:bg-[var(--map-control-hover)] hover:text-[var(--map-control-ink)]'
                }`}
              >
                <Bot size={14} aria-hidden="true" />
              </button>
            )}
            {showMapToolbar && !isGameOver && (
              <button
                type="button"
                onClick={clearMapMarkings}
                title="Clear all markings"
                aria-label="Clear all markings"
                className={`${utilBtnBase} border-l border-[var(--map-control-border)] text-[var(--map-control-ink)] hover:bg-[var(--map-control-hover)] hover:text-[var(--map-control-strong-ink)] md:hidden`}
              >
                <Eraser size={14} aria-hidden="true" />
              </button>
            )}
            {revealedName && (
              <button
                type="button"
                onClick={handleZoomToCorrect}
                className={`${utilBtnBase} border-l border-[var(--map-control-border)] bg-emerald-600 text-white hover:bg-emerald-700`}
                title="Zoom to correct state"
                aria-label="Zoom to correct state"
              >
                <Check size={15} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {showMapToolbar && !isGameOver && (
          <div
            role="group"
            aria-label="Map markers"
            className="hidden md:flex items-center gap-0.5 rounded border border-[var(--map-control-border)] bg-[var(--map-control-bg)] p-0.5 shadow-sm backdrop-blur-sm"
          >
            {US_MARKER_COLORS.map(({ color, label }) => {
              const selected = activeMarkerColor === color;
              const swatch = MAP_THEME.countries.markers[color].fillColor;
              return (
                <button
                  key={color}
                  type="button"
                  onClick={() => setActiveMarkerColor(color)}
                  aria-label={label}
                  aria-pressed={selected}
                  title={label}
                  className={`flex h-7 w-7 items-center justify-center rounded-sm transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[var(--map-control-active)] ring-1 ring-[var(--map-control-strong-border)]'
                      : 'hover:bg-[var(--map-control-hover)]'
                  }`}
                >
                  <span className="h-3 w-3 rounded-full" style={{ backgroundColor: swatch }} />
                </button>
              );
            })}
            <button
              type="button"
              onClick={clearMapMarkings}
              title="Clear all markings"
              aria-label="Clear all markings"
              className="flex h-7 w-7 items-center justify-center border-l border-[var(--map-control-border)] pl-0.5 text-[var(--map-control-ink)] hover:bg-[var(--map-control-hover)] hover:text-[var(--map-control-strong-ink)] transition-colors cursor-pointer"
            >
              <Eraser size={13} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {useWebGLMap ? (
        <Suspense fallback={<MapLoading className="h-full w-full" error={false} onRetry={onRetryMap ?? retryMap} />}>
          <WorldGlobeMap
            geoJsonData={geoJsonData}
            featureNameProp="name"
            useRegionStyle={true}
            initialCenter={[-106, 42]}
            initialLeafletZoom={3.4}
            minLeafletZoom={2.4}
            maxZoom={11}
            interaction={interaction}
            revealedName={revealedName}
            showReferenceLines={false}
            hideUnlistedTooltips={hideUnlistedTooltips}
            visibleRegionNames={visibleRegionNames}
            onCountryClick={onStateClick}
            resetNonce={resetNonce}
            focusCorrectNonce={focusCorrectNonce}
            zoomInNonce={zoomInNonce}
            zoomOutNonce={zoomOutNonce}
            onWebGLError={handleWebGLError}
            projectionMode={activeProjection}
          />
        </Suspense>
      ) : (
        <MapContainer
          className={isDark ? 'world-flat-dark-tiles' : 'map-quiz-surface'}
          center={defaultCenter}
          zoom={defaultZoom}
          zoomControl={false}
          style={{ height: '100%', width: '100%', background: isDark ? '#1b2633' : '#dce7ef' }}
          minZoom={isMobileViewport ? 2 : 3}
          maxZoom={11}
          maxBounds={US_STATES_PAN_BOUNDS}
        maxBoundsViscosity={0}
        worldCopyJump={false}
        attributionControl={false}
        wheelDebounceTime={40}
        wheelPxPerZoomLevel={60}
        zoomSnap={0}
        zoomDelta={0.5}
        doubleClickZoom={!L.Browser.mobile}
        ref={setMap}
        renderer={renderer}
      >
        <TileLayer
          key={isDark ? 'us-dark' : 'us-light'}
          url={isDark ? WORLD_BASEMAP_TILE_URLS.dark : WORLD_BASEMAP_TILE_URLS.light}
          maxNativeZoom={18}
          maxZoom={18}
          opacity={0.96}
        />

        <GeoJSON
          data={geoJsonData}
          style={getStyle}
          onEachFeature={onEachFeature}
          ref={geoJsonLayerRef}
        />

        <MapController correctName={revealedName} geoJsonData={geoJsonData} isGameOver={isGameOver} />
      </MapContainer>
      )}
    </div>
  );
}
