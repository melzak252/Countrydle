import { Suspense, lazy, useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback, type CSSProperties } from 'react';

import { MapContainer, GeoJSON, Polyline, TileLayer, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { useGameStore } from '../stores/gameStore';
import { useThemeStore } from '../stores/themeStore';
import L, { type PathOptions, type PolylineOptions } from 'leaflet';
import type { Feature, FeatureCollection } from 'geojson';
import type { MapMarkerColor } from '../stores/gameStore';
import { Bot, Check, Compass, Eraser, Globe, Home, Map as MapIcon, Minus, Plus } from 'lucide-react';
import type { MapInteractionState } from '../lib/mapMarkings';
import { isCountryAvailable } from '../lib/countryEligibility';
import { useMapData } from '../hooks/useMapData';
import { useMapZoomSync } from '../hooks/useMapZoomSync';
import MapLoading from './MapLoading';
import { focusMapBounds, resetMapView, trackMapZoom } from '../lib/mapView';
import { createMapRenderer } from '../lib/mapRenderer';
import { getCountryFeatureStyle, MAP_THEME, MAP_THEME_CSS_VARIABLES } from '../lib/mapTheme';
import { EARTH_PAN_BOUNDS, WORLD_SHEET_BOUNDS } from '../lib/mapBounds';
import {
  adaptCountryStyleForBasemap,
  canUseGlobeMap,
  getInitialProjectionMode,
  saveProjectionMode,
  WORLD_BASEMAP_TILE_URLS,
  wrapWorldFeatureCollection,
  type MapProjectionMode,
} from '../lib/mapProjection';
import { featureCentroidLng, getMapPerfProfile } from '../lib/globeHelpers';
import MapCartographicTexture from './MapCartographicTexture';
import MapPaperEdge from './MapPaperEdge';

const WorldGlobeMap = lazy(() => import('./WorldGlobeMap'));

type FeatureLayer = L.Path & { feature?: Feature };

function countryNameKey(name: string): string {
  return name.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
}

function isCorrectCountryFeature(feature: Feature | undefined, targetName?: string) {
  const name = feature?.properties?.SOVEREIGNT;
  return typeof name === 'string' && !!targetName
    && name.localeCompare(targetName, undefined, { sensitivity: 'base' }) === 0;
}

const EQUATOR_COORDINATES: [number, number][] = [
  [0, -180],
  [0, 180],
];

const WORLD_EQUATOR_COORDINATES: [number, number][] = [
  [0, -540],
  [0, 540],
];

const MERIDIAN_LATITUDES = [-58, -45, -30, -15, 0, 15, 30, 45, 60, 75, 84.6];
const PRIME_MERIDIAN_LINES: [number, number][][] = [
  [[-58, 0], [84.6, 0]],
];
const WORLD_PRIME_MERIDIAN_LINES: [number, number][][] = [
  [[-58, -540], [84.6, -540]],
  [[-58, -360], [84.6, -360]],
  [[-58, -180], [84.6, -180]],
  [[-58, 0], [84.6, 0]],
  [[-58, 180], [84.6, 180]],
  [[-58, 360], [84.6, 360]],
  [[-58, 540], [84.6, 540]],
];
const GRATICULE_LINES: [number, number][][] = [
  ...[-150, -120, -90, -60, -30, 30, 60, 90, 120, 150].map(longitude =>
    MERIDIAN_LATITUDES.map(latitude => [latitude, longitude] as [number, number])
  ),
  ...[-30, 30, 60].map(latitude =>
    Array.from({ length: 25 }, (_, index) => [latitude, -180 + index * 15] as [number, number])
  ),
];
const WORLD_GRATICULE_LINES: [number, number][][] = [
  ...Array.from({ length: 37 }, (_, i) => -540 + i * 30)
    .filter(longitude => longitude % 180 !== 0)
    .map(longitude =>
      MERIDIAN_LATITUDES.map(latitude => [latitude, longitude] as [number, number])
    ),
  ...[-30, 30, 60].map(latitude =>
    Array.from({ length: 73 }, (_, index) => [latitude, -540 + index * 15] as [number, number])
  ),
];


const REFERENCE_LABEL_ICON = L.divIcon({
  className: 'map-reference-label',
  html: `<span class="font-mono text-xs leading-4 select-none pointer-events-none" style="color:${MAP_THEME.referenceLabel}">0°</span>`,
  iconSize: [20, 16],
  iconAnchor: [0, 0],
});

function ReferenceLineLabels() {
  const map = useMap();

  useEffect(() => {
    const labels = Array.from({ length: 5 }, () => L.marker([0, 0], {
      icon: REFERENCE_LABEL_ICON,
      interactive: false,
      keyboard: false,
      opacity: 0,
    }).addTo(map));

    let rafId: number | null = null;
    const update = () => {
      const { x: width, y: height } = map.getSize();
      const longitude = 0;
      const crossing = map.latLngToContainerPoint([0, longitude]);
      const meridianVisible = crossing.x >= 0 && crossing.x <= width;
      const equatorVisible = crossing.y >= 0 && crossing.y <= height;
      const labelX = crossing.x + 32 <= width - 12 ? crossing.x + 12 : crossing.x - 32;
      const labelY = crossing.y >= 36 ? crossing.y - 24 : crossing.y + 8;

      const place = (index: number, x: number, y: number, visible: boolean) => {
        const label = labels[index];
        if (!visible) {
          label.setOpacity(0);
          return;
        }
        label.setLatLng(map.containerPointToLatLng([x, y]));
        label.setOpacity(1);
      };

      const bounds = map.getBounds();
      // Leave room for the status bar and question dock over the map.
      place(0, labelX, 52, meridianVisible && bounds.getNorth() <= 85);
      place(1, labelX, height - 160, meridianVisible && bounds.getSouth() >= -85);
      place(2, 12, labelY, equatorVisible && bounds.getWest() >= -180);
      place(3, width - 32, labelY, equatorVisible && bounds.getEast() <= 180);
      place(4, labelX, labelY, meridianVisible && equatorVisible
        && crossing.x > 52 && crossing.x < width - 52
        && crossing.y > 100 && crossing.y < height - 184);
    };

    const scheduleUpdate = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        update();
      });
    };

    update();
    map.on('move zoom resize', scheduleUpdate);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      map.off('move zoom resize', scheduleUpdate);
      labels.forEach((label) => label.remove());
    };
  }, [map]);

  return null;
}

const GRATICULE_STYLE: PathOptions = {
  color: MAP_THEME.graticule.color,
  weight: 0.7,
  opacity: MAP_THEME.graticule.opacity,
  interactive: false,
};

const REFERENCE_LINE_STYLE: PathOptions = {
  color: MAP_THEME.referenceLines.color,
  weight: 1.2,
  opacity: MAP_THEME.referenceLines.opacity,
  dashArray: '5, 7',
  interactive: false,
};

interface MapBoxProps {
  correctCountryName?: string;
  className?: string;
  onCountryCode?: (code: string | undefined) => void;
  center?: [number, number];
  zoom?: number;
  minZoom?: number;
  maxZoom?: number;
  onCountryClick?: (name: string) => void;
  geoJsonUrl?: string;
  eligibleCountries: readonly { name: string }[];
  countryMode?: string;
  hideMarkerControls?: boolean;
}

const MARKER_COLOR_CONFIGS: { color: MapMarkerColor; label: string }[] = [
  { color: 'green', label: 'Green marker' },
  { color: 'red', label: 'Red marker' },
  { color: 'blue', label: 'Blue marker' },
  { color: 'orange', label: 'Orange marker' },
];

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

interface MapControlsProps {
  correctCountryName?: string;
  geoJsonData: FeatureCollection | null;
  map: L.Map | null;
  interaction: MapInteractionState;
  defaultCenter?: [number, number];
  defaultZoom?: number;
  showReferenceLines?: boolean;
  onToggleReferenceLines?: () => void;
  canToggleProjection?: boolean;
  useWebGLMap?: boolean;
  projectionMode?: MapProjectionMode;
  onProjectionChange?: (mode: MapProjectionMode) => void;
  onResetGlobe?: () => void;
  onFocusCorrectGlobe?: () => void;
  onZoomInGlobe?: () => void;
  onZoomOutGlobe?: () => void;
  hideMarkerControls?: boolean;
}
function MapControls({
  correctCountryName,
  geoJsonData,
  map,
  interaction,
  defaultCenter,
  defaultZoom,
  showReferenceLines,
  onToggleReferenceLines,
  canToggleProjection = false,
  useWebGLMap = false,
  projectionMode = 'flat',
  onProjectionChange,
  onResetGlobe,
  onFocusCorrectGlobe,
  onZoomInGlobe,
  onZoomOutGlobe,
  hideMarkerControls = false,
}: MapControlsProps) {
  const { isGameOver, activeMarkerColor, setActiveMarkerColor, clearMapMarkings } = interaction;

  const handleZoomIn = () => {
    if (useWebGLMap) {
      onZoomInGlobe?.();
      return;
    }
    map?.zoomIn();
  };

  const handleZoomOut = () => {
    if (useWebGLMap) {
      onZoomOutGlobe?.();
      return;
    }
    map?.zoomOut();
  };

  const handleZoomToCorrect = () => {
    if (useWebGLMap) {
      onFocusCorrectGlobe?.();
      return;
    }
    if (map && correctCountryName && geoJsonData) {
      const correctFeature = geoJsonData.features.find(feature => isCorrectCountryFeature(feature, correctCountryName));

      if (correctFeature) {
        const layer = L.geoJSON(correctFeature);
        const bounds = layer.getBounds();
        if (bounds.isValid()) {
          focusMapBounds(map, bounds);
        }
      }
    }
  };

  const handleResetView = () => {
    if (useWebGLMap) {
      onResetGlobe?.();
      return;
    }
    if (map && defaultCenter) {
      resetMapView(map, defaultCenter, defaultZoom ?? 2);
    }
  };

  const utilBtnBase =
    'flex h-8 w-8 items-center justify-center transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--map-control-focus)]';

  return (
    <div
      className="absolute top-2.5 left-2.5 md:top-3 md:left-3 z-[1050] flex flex-col items-start gap-1.5 max-w-[calc(100%-1.25rem)]"
      aria-label="Map controls"
    >
      {/* Row 1: Zoom, 3D/2D swap, and Utility actions */}
      <div className="flex flex-wrap items-center gap-1.5">
        <div
          role="group"
          aria-label="Zoom controls"
          className="flex items-center overflow-hidden rounded border border-[var(--map-control-border)] bg-[var(--map-control-bg)] shadow-sm backdrop-blur-sm"
        >
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              handleZoomIn();
            }}
            title="Zoom in"
            aria-label="Zoom in"
            className={`${utilBtnBase} text-[var(--map-control-ink)] hover:bg-[var(--map-control-hover)] hover:text-[var(--map-control-strong-ink)]`}
          >
            <Plus size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              handleZoomOut();
            }}
            title="Zoom out"
            aria-label="Zoom out"
            className={`${utilBtnBase} border-l border-[var(--map-control-border)] text-[var(--map-control-ink)] hover:bg-[var(--map-control-hover)] hover:text-[var(--map-control-strong-ink)]`}
          >
            <Minus size={15} aria-hidden="true" />
          </button>
        </div>

        {canToggleProjection && onProjectionChange && (
          <div
            role="group"
            aria-label="Map projection"
            className="flex items-center overflow-hidden rounded border border-[var(--map-control-border)] bg-[var(--map-control-bg)] shadow-sm backdrop-blur-sm"
          >
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                onProjectionChange('globe');
              }}
              aria-pressed={projectionMode === 'globe'}
              title="3D globe (flattens as you zoom in)"
              aria-label="Switch to 3D globe"
              className={`flex h-8 items-center justify-center gap-1 px-2 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--map-control-focus)] ${
                projectionMode === 'globe'
                  ? 'bg-[var(--map-control-active)] text-[var(--map-control-strong-ink)]'
                  : 'text-[var(--map-control-muted-ink)] hover:bg-[var(--map-control-hover)] hover:text-[var(--map-control-ink)]'
              }`}
            >
              <Globe size={13} aria-hidden="true" />
              <span>3D</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                onProjectionChange('flat');
              }}
              aria-pressed={projectionMode === 'flat'}
              title="2D flat map"
              aria-label="Switch to 2D flat map"
              className={`flex h-8 items-center justify-center gap-1 border-l border-[var(--map-control-border)] px-2 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--map-control-focus)] ${
                projectionMode === 'flat'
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
          {defaultCenter && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                handleResetView();
              }}
              title="Reset view"
              aria-label="Reset view"
              className={`${utilBtnBase} text-[var(--map-control-ink)] hover:bg-[var(--map-control-hover)] hover:text-[var(--map-control-strong-ink)]`}
            >
              <Home size={14} aria-hidden="true" />
            </button>
          )}
          {onToggleReferenceLines && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                onToggleReferenceLines();
              }}
              title={showReferenceLines
                ? 'Hide Equator, 0° & 180° meridian lines'
                : 'Show Equator, 0° & 180° meridian lines'}
              aria-label="Toggle Equator, Prime Meridian, and 180° lines"
              aria-pressed={showReferenceLines}
              className={`${utilBtnBase} border-l border-[var(--map-control-border)] ${
                showReferenceLines
                  ? 'bg-[var(--map-control-active)] text-[var(--map-control-strong-ink)]'
                  : 'text-[var(--map-control-muted-ink)] hover:bg-[var(--map-control-hover)] hover:text-[var(--map-control-ink)]'
              }`}
            >
              <Compass size={14} aria-hidden="true" />
            </button>
          )}
          {!hideMarkerControls && interaction.onToggleAutoMarkings && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                interaction.onToggleAutoMarkings?.();
              }}
              title={interaction.showAutoMarkings !== false ? 'Hide bot coloring' : 'Show bot coloring'}
              aria-label={interaction.showAutoMarkings !== false ? 'Hide bot coloring' : 'Show bot coloring'}
              aria-pressed={interaction.showAutoMarkings !== false}
              className={`${utilBtnBase} border-l border-[var(--map-control-border)] ${
                interaction.showAutoMarkings !== false
                  ? 'bg-[var(--map-control-active)] text-[var(--map-control-strong-ink)]'
                  : 'text-[var(--map-control-muted-ink)] hover:bg-[var(--map-control-hover)] hover:text-[var(--map-control-ink)]'
              }`}
            >
              <Bot size={14} aria-hidden="true" />
            </button>
          )}
          {!hideMarkerControls && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                clearMapMarkings();
              }}
              title="Clear all map markings"
              aria-label="Clear all map markings"
              className={`${utilBtnBase} md:hidden border-l border-[var(--map-control-border)] text-[var(--map-control-muted-ink)] hover:bg-[var(--map-control-hover)] hover:text-[var(--map-control-strong-ink)]`}
            >
              <Eraser size={14} aria-hidden="true" />
            </button>
          )}
          {isGameOver && correctCountryName && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                handleZoomToCorrect();
              }}
              title="Zoom to correct country"
              aria-label="Zoom to correct country"
              className={`${utilBtnBase} border-l border-[var(--map-correct-edge)] bg-[var(--map-correct-fill)] text-white hover:bg-[var(--map-correct-hover)]`}
            >
              <Check size={15} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Row 2 (Desktop): Marker colors & Clear */}
      {!hideMarkerControls && (
      <div
        role="toolbar"
        aria-label="Map markings"
        className="hidden md:flex items-center gap-0.5 rounded border border-[var(--map-control-border)] bg-[var(--map-control-bg)] px-1 py-0.5 shadow-sm backdrop-blur-sm"
      >
        {MARKER_COLOR_CONFIGS.map(({ color, label }) => {
          const isActive = activeMarkerColor === color;
          return (
            <button
              key={color}
              type="button"
              onClick={() => setActiveMarkerColor(color)}
              className={`flex h-7 w-7 items-center justify-center rounded-sm transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--map-control-focus)] ${
                isActive ? 'bg-[var(--map-control-active)]' : 'hover:bg-[var(--map-control-hover)]'
              }`}
              title={label}
              aria-label={label}
              aria-pressed={isActive}
            >
              <span
                className={`h-3 w-3 rounded-full transition-opacity ${
                  isActive ? 'opacity-100' : 'opacity-75 hover:opacity-100'
                }`}
                style={{
                  backgroundColor: MAP_THEME.countries.markers[color].fillColor,
                  boxShadow: isActive
                    ? '0 0 0 2px var(--map-control-bg), 0 0 0 3px var(--map-control-strong-border)'
                    : undefined,
                }}
                aria-hidden="true"
              />
            </button>
          );
        })}
        <div className="mx-0.5 h-4 w-px bg-[var(--map-control-border)]" aria-hidden="true" />
        <button
          type="button"
          onClick={clearMapMarkings}
          className="flex h-7 w-7 items-center justify-center rounded-sm text-[var(--map-control-muted-ink)] transition-colors hover:bg-[var(--map-control-hover)] hover:text-[var(--map-control-strong-ink)] cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--map-control-focus)]"
          title="Clear all map markings"
          aria-label="Clear all map markings"
        >
          <Eraser size={14} aria-hidden="true" />
        </button>
      </div>
      )}
    </div>
  );
}

function MapController({
  correctCountryName,
  geoJsonData,
  isGameOver,
}: {
  correctCountryName?: string;
  geoJsonData: FeatureCollection | null;
  isGameOver: boolean;
}) {
  const map = useMap();
  useMapZoomSync(map);
  useEffect(() => trackMapZoom(map), [map]);

  // Keep Leaflet viewport and tiles updated when container size changes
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
        // Ignore micro-subpixel shifts during pan/zoom transforms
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
    if (isGameOver && correctCountryName && geoJsonData) {
      // Find the feature for the correct country
      const correctFeature = geoJsonData.features.find(feature => isCorrectCountryFeature(feature, correctCountryName));

      if (correctFeature) {
        const layer = L.geoJSON(correctFeature);
        const bounds = layer.getBounds();
        if (bounds.isValid()) {
            focusMapBounds(map, bounds);
        }
      }
    }
  }, [isGameOver, correctCountryName, geoJsonData, map]);

  return null;
}

export default function MapBox({ correctCountryName, className, onCountryCode }: Omit<MapBoxProps, 'eligibleCountries'>) {
  const state = useGameStore();
  return <ControlledMapBox className={className} onCountryCode={onCountryCode}
    eligibleCountries={state.entities}
    correctCountryName={correctCountryName || state.correctEntity?.name}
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



export function ControlledMapBox({
  correctCountryName,
  className,
  onCountryCode,
  interaction,
  center = [16, 12],
  zoom = 3.2,
  minZoom = 2.7,
  maxZoom = 10,
  onCountryClick,
  geoJsonUrl = '/countries_50m.geojson',
  eligibleCountries,
  countryMode,
  hideMarkerControls = false,
}: MapBoxProps & { interaction: MapInteractionState }) {
  const targetUrl = geoJsonUrl || '/countries_50m.geojson';
  const isWorldMap = targetUrl === '/countries_50m.geojson';
  const perf = useMemo(() => getMapPerfProfile(), []);
  const canToggleGlobe = useMemo(() => canUseGlobeMap(), []);
  const isDark = useThemeStore((state) => state.theme === 'dark');
  const { data: geoJsonData, error: mapError, retry: retryMap } = useMapData(targetUrl);
  const [map, setMap] = useState<L.Map | null>(null);
  const [renderer] = useState(createMapRenderer);
  const [showReferenceLines, setShowReferenceLines] = useState<boolean>(true);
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
  const fallbackMinZoom = isWorldMap && !useWebGLMap ? (perf.isTouch ? 1 : 1.8) : minZoom;
  const fallbackZoom = isWorldMap && !useWebGLMap ? (perf.isTouch ? 1.5 : 2.3) : zoom;
  const handleProjectionChange = useCallback((mode: MapProjectionMode) => {
    setProjectionMode(mode);
    saveProjectionMode(mode);
  }, []);
  const handleWebGLError = useCallback(() => {
    setWebglFailed(true);
    setProjectionMode('flat');
  }, []);
  const leafletGeoJsonData = useMemo(
    () => (!geoJsonData ? null : !useWebGLMap && isWorldMap ? wrapWorldFeatureCollection(geoJsonData) : geoJsonData),
    [geoJsonData, isWorldMap, useWebGLMap],
  );
  const graticuleLines = isWorldMap ? WORLD_GRATICULE_LINES : GRATICULE_LINES;
  const equatorCoords = isWorldMap ? WORLD_EQUATOR_COORDINATES : EQUATOR_COORDINATES;
  const primeMeridianLines = isWorldMap ? WORLD_PRIME_MERIDIAN_LINES : PRIME_MERIDIAN_LINES;
  const { entityMarkings, autoEntityMarkings, showAutoMarkings = true, isGameOver, isMarkMode = false } = interaction;
  const eligibleNames = useMemo(() => new Set(eligibleCountries
    .filter(country => isCountryAvailable(country.name, countryMode))
    .map(country => countryNameKey(country.name))), [eligibleCountries, countryMode]);
  const revealedName = isGameOver && correctCountryName && eligibleNames.has(countryNameKey(correctCountryName))
    ? correctCountryName
    : undefined;
  const featuresByCountryKey = useMemo(() => {
    const map = new Map<string, Feature[]>();
    if (!leafletGeoJsonData) return map;
    for (const feature of leafletGeoJsonData.features) {
      const sov = feature.properties?.SOVEREIGNT;
      if (typeof sov !== 'string' || !sov.trim()) continue;
      const key = countryNameKey(sov);
      const list = map.get(key);
      if (list) {
        list.push(feature);
      } else {
        map.set(key, [feature]);
      }
    }
    return map;
  }, [leafletGeoJsonData]);
  // Leaflet retains handlers from layer creation; refs keep them on the current props.
  const current = useRef({ interaction, revealedName, onCountryClick, eligibleNames, isDark, isWorldMap, featuresByCountryKey });
  useLayoutEffect(() => {
    current.current = { interaction, revealedName, onCountryClick, eligibleNames, isDark, isWorldMap, featuresByCountryKey };
  }, [interaction, revealedName, onCountryClick, eligibleNames, isDark, isWorldMap, featuresByCountryKey]);
  const geoJsonLayerRef = useRef<L.GeoJSON | null>(null);
  const activeHoverLayerRef = useRef<FeatureLayer | null>(null);

  const computeStyle = useCallback((
    feature: Feature | undefined,
    eligible: ReadonlySet<string>,
    manual: MapInteractionState['entityMarkings'],
    revealed: string | undefined,
    auto: MapInteractionState['autoEntityMarkings'],
    showAuto: boolean,
    darkMode: boolean,
    useBasemap: boolean,
    markMode = false,
  ): PolylineOptions => {
    const base = getCountryFeatureStyle(feature, eligible, manual, revealed, auto, showAuto);
    if (!useBasemap) return { ...base, smoothFactor: perf.leafletSmoothFactor };
    const rawName = feature?.properties?.SOVEREIGNT;
    const isAvailable = typeof rawName === 'string' && eligible.has(countryNameKey(rawName));
    const isCorrect = isAvailable && isCorrectCountryFeature(feature, revealed);
    const normKey = typeof rawName === 'string' ? countryNameKey(rawName) : '';
    const upperKey = typeof rawName === 'string' ? rawName.toUpperCase() : '';
    const hasManual = isAvailable && Boolean(manual[upperKey]);
    const hasAuto = isAvailable && showAuto && Boolean(auto?.[normKey] ?? auto?.[upperKey]);
    const isUnmarkedInMarkMode = markMode && isAvailable && !hasManual && !hasAuto && !isCorrect;
    const adapted = adaptCountryStyleForBasemap(base, {
      isDark: darkMode,
      isAvailable,
      isCorrect,
      isMarked: hasManual || hasAuto,
    });
    return {
      ...adapted,
      ...(isUnmarkedInMarkMode
        ? {
            dashArray: '4 3',
            opacity: Math.max(typeof adapted.opacity === 'number' ? adapted.opacity : 0.85, 0.92),
          }
        : { dashArray: undefined }),
      smoothFactor: perf.leafletSmoothFactor,
    };
  }, [perf.leafletSmoothFactor]);

  const getStyle = useCallback((feature: Feature | undefined) => (
    computeStyle(
      feature,
      current.current.eligibleNames,
      current.current.interaction.entityMarkings,
      current.current.revealedName,
      current.current.interaction.autoEntityMarkings,
      current.current.interaction.showAutoMarkings !== false,
      current.current.isDark,
      true,
      Boolean(current.current.interaction.isMarkMode),
    )
  ), [computeStyle]);

  const hoverLayerRef = useRef<L.GeoJSON | null>(null);

  // Dedicated lightweight SVG overlay for hover so pointer moves don't repaint the entire L.Canvas.
  useEffect(() => {
    if (!map || perf.isTouch) return;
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
        activeHoverLayerRef.current.closeTooltip?.();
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
    const hoverLayer = hoverLayerRef.current;
    if (!hoverLayer) return;
    hoverLayer.setStyle({
      weight: 2,
      color: isDark ? '#f8fafc' : MAP_THEME.controls.strongInk,
      fillColor: isDark ? '#f8fafc' : MAP_THEME.controls.ink,
      fillOpacity: isDark ? 0.14 : 0.12,
    });
  }, [isDark]);

  useEffect(() => {
    if (!onCountryCode) return;
    const name = revealedName?.toLowerCase();
    const feature = geoJsonData?.features.find((item: Feature) => {
      const properties = item.properties;
      return name && [properties?.ADMIN, properties?.NAME_LONG, properties?.NAME_EN]
        .some(value => typeof value === 'string' && value.toLowerCase() === name);
    });
    const code = [feature?.properties?.ISO_A2, feature?.properties?.WB_A2]
      .find(value => typeof value === 'string' && /^[a-z]{2}$/i.test(value));
    onCountryCode(code?.toLowerCase());
  }, [revealedName, geoJsonData, onCountryCode]);

  const prevAutoMarkingsRef = useRef<Record<string, string>>({});
  const prevShowAutoRef = useRef<boolean>(showAutoMarkings);

  // Optimization: Update styles imperatively instead of re-rendering whole map,
  // with a smooth fade-in when bot auto-coloring updates countries.
  useEffect(() => {
    const geoLayer = geoJsonLayerRef.current;
    if (!geoLayer) return;

    const prevAuto = prevAutoMarkingsRef.current;
    const prevShow = prevShowAutoRef.current;
    const nextAuto = showAutoMarkings ? (autoEntityMarkings || {}) : {};
    const animatedLayers: Array<{
      layer: FeatureLayer;
      style: PathOptions;
      targetOpacity: number;
      lng: number;
      delayMs: number;
      lastOpacity: number;
      done: boolean;
    }> = [];

    let correctLayer: FeatureLayer | null = null;

    geoLayer.eachLayer((item) => {
      const layer = item as FeatureLayer;
      const feature = layer.feature;
      if (!feature) return;
      const newStyle = computeStyle(
        feature,
        eligibleNames,
        entityMarkings,
        revealedName,
        autoEntityMarkings,
        showAutoMarkings,
        isDark,
        true,
        isMarkMode,
      );
      const rawName = feature.properties?.SOVEREIGNT;
      const normKey = typeof rawName === 'string' ? countryNameKey(rawName) : '';
      const hasManual = typeof rawName === 'string' && Boolean(entityMarkings[rawName.toUpperCase()]);
      const nextColor = normKey ? nextAuto[normKey] : undefined;
      const prevColor = prevShow && normKey ? prevAuto[normKey] : undefined;

      if (!hasManual && nextColor && nextColor !== prevColor && !isCorrectCountryFeature(feature, revealedName)) {
        const targetOpacity = typeof newStyle.fillOpacity === 'number' ? newStyle.fillOpacity : 0.6;
        animatedLayers.push({
          layer,
          style: newStyle,
          targetOpacity,
          lng: featureCentroidLng(feature.geometry),
          delayMs: 0,
          lastOpacity: 0,
          done: false,
        });
      } else {
        layer.setStyle(newStyle);
      }
      if (isCorrectCountryFeature(feature, revealedName)) {
        correctLayer = layer;
      }
    });

    if (correctLayer) {
      (correctLayer as FeatureLayer).bringToFront();
    }

    prevAutoMarkingsRef.current = { ...(autoEntityMarkings || {}) };
    prevShowAutoRef.current = showAutoMarkings;

    if (animatedLayers.length === 0) return;

    const isSingle = animatedLayers.length === 1;
    const durationMs = isSingle ? 420 : 400;
    if (!isSingle) {
      animatedLayers.sort((a, b) => a.lng - b.lng);
      const totalStaggerMs = Math.min(2600, (animatedLayers.length - 1) * 160);
      for (let idx = 0; idx < animatedLayers.length; idx++) {
        animatedLayers[idx].delayMs = (idx / (animatedLayers.length - 1)) * totalStaggerMs;
      }
    }

    const start = performance.now();
    let rafId = 0;
    let lastFrameNow = 0;
    const step = (now: number) => {
      if (lastFrameNow !== 0 && now - lastFrameNow < perf.waveFrameIntervalMs) {
        rafId = requestAnimationFrame(step);
        return;
      }
      lastFrameNow = now;
      const elapsed = now - start;
      let pending = false;
      for (const entry of animatedLayers) {
        if (entry.done) continue;
        const localElapsed = elapsed - entry.delayMs;
        if (localElapsed <= 0) {
          pending = true;
          continue;
        }
        const progress = Math.min(1, localElapsed / durationMs);
        const eased = 1 - Math.pow(1 - progress, 2.2);
        const nextOpacity = progress >= 1 ? entry.targetOpacity : entry.targetOpacity * eased;
        if (progress >= 1 || Math.abs(nextOpacity - entry.lastOpacity) >= 0.03) {
          entry.lastOpacity = nextOpacity;
          entry.layer.setStyle({
            ...entry.style,
            fillOpacity: nextOpacity,
          });
        }
        if (progress >= 1) {
          entry.done = true;
        } else {
          pending = true;
        }
      }
      if (pending) {
        rafId = requestAnimationFrame(step);
      }
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [entityMarkings, autoEntityMarkings, showAutoMarkings, revealedName, geoJsonData, eligibleNames, isDark, isWorldMap, isMarkMode, computeStyle]);
  const onEachFeature = (feature: Feature, layer: L.Layer) => {
    const countryName = feature.properties?.SOVEREIGNT;
    
    // Bind click handler
    layer.on({
      click: () => {
        if (!current.current.eligibleNames.has(countryNameKey(countryName)) || isCorrectCountryFeature(feature, current.current.revealedName)) {
          return;
        }

        current.current.interaction.handleEntityMapClick(countryName.toUpperCase(), false);
        current.current.onCountryClick?.(countryName);
        (layer as FeatureLayer).closeTooltip?.();
      },
      contextmenu: (e: L.LeafletMouseEvent) => {
        e.originalEvent?.preventDefault?.();
        if (!current.current.eligibleNames.has(countryNameKey(countryName)) || isCorrectCountryFeature(feature, current.current.revealedName)) {
          return;
        }

        current.current.interaction.handleEntityMapClick(countryName.toUpperCase(), true);
      },
      mouseover: (e: L.LeafletMouseEvent) => {
        if (typeof window !== 'undefined' && !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
        if (!current.current.eligibleNames.has(countryNameKey(countryName))) return;
        const l = layer as FeatureLayer;
        if (activeHoverLayerRef.current && activeHoverLayerRef.current !== l) {
          activeHoverLayerRef.current.closeTooltip?.();
        }
        activeHoverLayerRef.current = l;
        if (hoverLayerRef.current) {
          hoverLayerRef.current.clearLayers();
          const groupFeatures =
            current.current.featuresByCountryKey.get(countryNameKey(countryName)) ?? [feature];
          for (const groupFeature of groupFeatures) {
            hoverLayerRef.current.addData(groupFeature);
          }
          hoverLayerRef.current.bringToFront();
        }
        l.openTooltip?.(e.latlng);
      },
      mouseout: () => {
        const l = layer as FeatureLayer;
        l.closeTooltip?.();
        if (activeHoverLayerRef.current === l) {
          hoverLayerRef.current?.clearLayers();
          activeHoverLayerRef.current = null;
        }
      }
    });

    if (feature.properties && !perf.isTouch) {
      const sov = feature.properties.SOVEREIGNT;
      const admin = feature.properties.ADMIN;
      const hasDistinctAdmin =
        typeof admin === 'string' &&
        admin.trim().length > 0 &&
        typeof sov === 'string' &&
        admin !== sov;
      const primaryName = hasDistinctAdmin ? admin : (sov || admin);
      const sub = hasDistinctAdmin ? ` (${sov})` : '';
      layer.bindTooltip(`<b>${primaryName}</b>${sub}`, {
        sticky: true,
        direction: 'auto',
        opacity: 0.95,
      });
    }
  };

  if (!geoJsonData || !leafletGeoJsonData) {
    return <MapLoading
      className={className ?? 'border border-[var(--map-frame-border)] rounded-xl shadow-lg h-[350px] md:h-[500px] mb-4 md:mb-8'}
      error={mapError}
      onRetry={retryMap}
    />;
  }

  return (
    <div
      className={`country-map-theme w-full overflow-hidden relative ${className ? className : 'bg-[var(--map-ocean)] border border-[var(--map-frame-border)] rounded-xl shadow-lg h-[350px] md:h-[500px] mb-4 md:mb-8'}`}
      style={{
        ...MAP_THEME_CSS_VARIABLES,
        ...(isDark ? DARK_MAP_CONTROL_CSS_VARS : {}),
      } as CSSProperties}
    >
      <style>{`
        .country-map-theme .leaflet-top,
        .country-map-theme .leaflet-bottom,
        .country-map-theme .leaflet-control {
            z-index: 1050 !important;
        }
        [data-theme="dark"] .world-flat-dark-tiles .leaflet-tile-pane {
            filter: brightness(1.26) contrast(1.06);
        }
      `}</style>
      {useWebGLMap ? (
        <Suspense
          fallback={
            <MapLoading
              className="h-full w-full"
              error={false}
              onRetry={retryMap}
            />
          }
        >
          <WorldGlobeMap
            geoJsonData={geoJsonData}
            eligibleNames={eligibleNames}
            initialCenter={isWorldMap ? undefined : [center[1], center[0]]}
            initialLeafletZoom={isWorldMap ? undefined : zoom}
            minLeafletZoom={isWorldMap ? undefined : minZoom}
            maxZoom={maxZoom}
            interaction={interaction}
            revealedName={revealedName}
            showReferenceLines={showReferenceLines}
            onCountryClick={onCountryClick}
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
          center={center} 
          zoom={fallbackZoom}
          zoomControl={false}
          style={{
            height: '100%',
            width: '100%',
            background: isDark ? '#1b2633' : '#dce7ef',
          }}
          minZoom={fallbackMinZoom}
          maxZoom={maxZoom}
          maxBounds={EARTH_PAN_BOUNDS}
          maxBoundsViscosity={0}
          worldCopyJump={isWorldMap}
          zoomSnap={0}
          zoomDelta={0.5}
          doubleClickZoom={!L.Browser.mobile}
          wheelPxPerZoomLevel={60}
          wheelDebounceTime={40}
          attributionControl={false}
          ref={setMap}
          renderer={renderer}
        >
          <TileLayer
            key={isDark ? 'world-dark' : 'world-light'}
            url={isDark ? WORLD_BASEMAP_TILE_URLS.dark : WORLD_BASEMAP_TILE_URLS.light}
            maxNativeZoom={18}
            maxZoom={18}
            opacity={0.96}
            updateWhenZooming={false}
            updateWhenIdle={perf.isTouch}
            keepBuffer={perf.isTouch ? 1 : 2}
          />
          
          <GeoJSON 
              key={isWorldMap ? 'world-wrapped' : targetUrl}
              data={leafletGeoJsonData} 
              style={getStyle} 
              onEachFeature={onEachFeature}
              ref={geoJsonLayerRef}
          />
          {graticuleLines.map((coordinates, index) => (
            <Polyline
              key={`graticule-${index}`}
              positions={coordinates}
              pathOptions={GRATICULE_STYLE}
            />
          ))}
          {showReferenceLines && (
            <>
              {/* Equator (0° Latitude) */}
              <Polyline
                positions={equatorCoords}
                pathOptions={REFERENCE_LINE_STYLE}
              />

              {/* Prime Meridian / Greenwich Line (0° Longitude) & wrapped duplicates */}
              {primeMeridianLines.map((lineCoords, idx) => (
                <Polyline
                  key={`prime-meridian-${idx}`}
                  positions={lineCoords}
                  pathOptions={REFERENCE_LINE_STYLE}
                />
              ))}

              <ReferenceLineLabels />
            </>
          )}
          
          <MapController correctCountryName={revealedName} geoJsonData={geoJsonData} isGameOver={isGameOver} />
          <MapCartographicTexture />
          <MapPaperEdge bounds={isWorldMap ? [[-58, -540], [84.6, 540]] : WORLD_SHEET_BOUNDS} />
        </MapContainer>
      )}
      <MapControls
        correctCountryName={revealedName}
        geoJsonData={geoJsonData}
        map={map}
        interaction={interaction}
        defaultCenter={center}
        defaultZoom={isWorldMap && !useWebGLMap ? fallbackZoom : zoom}
        showReferenceLines={showReferenceLines}
        onToggleReferenceLines={() => setShowReferenceLines((prev) => !prev)}
        canToggleProjection={useWebGLMap}
        useWebGLMap={useWebGLMap}
        projectionMode={activeProjection}
        onProjectionChange={handleProjectionChange}
        onResetGlobe={() => setResetNonce((n) => n + 1)}
        onFocusCorrectGlobe={() => setFocusCorrectNonce((n) => n + 1)}
        onZoomInGlobe={() => setZoomInNonce((n) => n + 1)}
        onZoomOutGlobe={() => setZoomOutNonce((n) => n + 1)}
        hideMarkerControls={hideMarkerControls}
      />
    </div>
  );
}
