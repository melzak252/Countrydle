import { useEffect, useRef, useState } from 'react';
import type { FeatureCollection, Position } from 'geojson';
import { MAP_QUIZ_PATHS } from '../lib/mapGameMode';
import { MAP_THEME } from '../lib/mapTheme';
import { useMapData } from '../hooks/useMapData';
import type { CatalogGeography } from '../lib/gameCatalog';
import { MAP_QUIZ_BY_PATH } from '../lib/mapQuizCatalog';
import { isPrerenderCapture } from '../lib/pageMetadata';

type ExploreGame = { name: string; path: string; geography: CatalogGeography; artworkUrl?: string; artworkFallbackUrl?: string; artworkUrls?: readonly string[] };
type MapUrl = string;
type MapFrameId = 'worldwide' | 'europe' | 'asia' | 'africa' | 'americas' | 'united-states' | 'poland' | 'england' | 'london' | (string & {});
type MapBounds = readonly [west: number, south: number, east: number, north: number];
type MapFrame = { id: MapFrameId; bounds?: MapBounds; longitudeScale: number };
type MapViewportId = 'full' | 'duel-top' | 'duel-bottom';
type MapViewport = { id: MapViewportId; x: number; y: number; width: number; height: number; padding: number };

const mapPathCache = new WeakMap<FeatureCollection, Map<MapFrameId, Map<MapViewportId, string>>>();
const artworkSize = { width: 160, height: 160, padding: 5 };
const longitudeScaleAt = (latitude: number) => Math.cos((latitude * Math.PI) / 180);
const mapFrames: Record<MapFrameId, MapFrame> = {
  worldwide: { id: 'worldwide', longitudeScale: longitudeScaleAt(40) },
  europe: { id: 'europe', bounds: [-35, 30, 70, 82], longitudeScale: longitudeScaleAt(56) },
  asia: { id: 'asia', bounds: [25, -15, 205, 82], longitudeScale: longitudeScaleAt(33.5) },
  africa: { id: 'africa', bounds: [-20, -37, 52, 38], longitudeScale: longitudeScaleAt(0.5) },
  americas: { id: 'americas', bounds: [-180, -58, -30, 85], longitudeScale: longitudeScaleAt(13.5) },
  'united-states': { id: 'united-states', bounds: [-190, 17, -65, 73], longitudeScale: longitudeScaleAt(45) },
  poland: { id: 'poland', longitudeScale: longitudeScaleAt(52) },
  england: { id: 'england', longitudeScale: longitudeScaleAt(52.85) },
  london: { id: 'london', longitudeScale: longitudeScaleAt(51.5) },
};
// Landscape duel panels use the equatorial parallel to keep world outlines wide.
const duelMapFrame: MapFrame = { ...mapFrames.worldwide, longitudeScale: longitudeScaleAt(0) };
const fullViewport: MapViewport = { id: 'full', x: 0, y: 0, ...artworkSize };
const duelTopViewport: MapViewport = { id: 'duel-top', x: 5, y: 3, width: 150, height: 70, padding: 3 };
const duelBottomViewport: MapViewport = { id: 'duel-bottom', x: 5, y: 87, width: 150, height: 70, padding: 3 };

function isCoatArtwork(game: ExploreGame): boolean {
  const route = game.path.split('?')[0].toLowerCase();
  return route === '/herby-powiatow' || route === '/quiz-herbow' ||
    route.startsWith('/regional-symbols/') && route.split('/')[3] === 'coat';
}

function isFlagArtwork(game: ExploreGame): boolean {
  const route = game.path.split('?')[0].toLowerCase();
  return route === '/flagdle' || route === '/flag-shades' ||
    route === '/flagi-powiatow' || route === '/quiz-flag-powiatow' ||
    route.startsWith('/regional-symbols/') && route.split('/')[3] === 'flag';
}

function mapUrlForGame(game: ExploreGame): MapUrl {
  const route = game.path.split('?')[0].toLowerCase();
  const query = game.path.split('?')[1] ?? '';
  const mapEntry = MAP_QUIZ_BY_PATH[route];
  if (mapEntry) return mapEntry.geojsonUrl;
  if (route === MAP_QUIZ_PATHS.us_states || route === '/map-border-hop' && query.includes('mode=us_states') || game.geography === 'united-states') {
    return '/us-states.geojson';
  }
  if (route.includes('london-boroughs') || route.includes('london_boroughs') || query.includes('mode=london_boroughs')) {
    return '/london-boroughs.geojson';
  }
  if (route === '/countydle' || route.includes('england-counties') || route.includes('england_counties') || query.includes('mode=england_counties') || game.geography === 'uk') {
    return '/england-counties.geojson';
  }
  if (route === '/wojewodztwa' || route.includes('voivodeship')) return '/wojewodztwa.geojson';
  if (route === MAP_QUIZ_PATHS.powiaty || route === '/quiz-tablic' || route === '/license-plates-quiz' || route.includes('powiat') || query.includes('mode=powiaty') || game.name.toLowerCase().includes('county') || game.geography === 'poland') {
    return '/powiaty-min.geojson';
  }
  if (route === '/europe') return '/europe.geojson';
  if (route === '/asia') return '/asia.geojson';
  if (route === '/africa') return '/africa.geojson';
  if (route === '/americas') return '/americas.geojson';
  return '/countries_50m.geojson';
}

function mapFrameForGame(game: ExploreGame): MapFrame {
  const route = game.path.split('?')[0].toLowerCase();
  const mapEntry = MAP_QUIZ_BY_PATH[route];
  if (mapEntry) {
    if (mapEntry.frameId === 'london') return mapFrames.london;
    if (mapEntry.frameId === 'england') return mapFrames.england;
    return { id: mapEntry.frameId, longitudeScale: longitudeScaleAt(mapEntry.center[0]) };
  }
  switch (mapUrlForGame(game)) {
    case '/europe.geojson': return mapFrames.europe;
    case '/asia.geojson': return mapFrames.asia;
    case '/africa.geojson': return mapFrames.africa;
    case '/americas.geojson': return mapFrames.americas;
    case '/us-states.geojson': return mapFrames['united-states'];
    case '/england-counties.geojson': return mapFrames.england;
    case '/london-boroughs.geojson': return mapFrames.london;
    case '/powiaty-min.geojson':
    case '/wojewodztwa.geojson': return mapFrames.poland;
    default: return mapFrames.worldwide;
  }
}

type MapProperties = { CONTINENT?: string; NAME?: string; name?: string } | null;

function shouldIncludeFeature(frame: MapFrame, properties: MapProperties): boolean {
  if (frame.id === 'europe') return properties?.CONTINENT === 'Europe';
  if (frame.id === 'asia') return properties?.CONTINENT === 'Asia' || properties?.NAME === 'Russia';
  if (frame.id === 'americas') return properties?.CONTINENT === 'North America' || properties?.CONTINENT === 'South America';
  if (frame.id === 'africa') return properties?.CONTINENT === 'Africa';
  return true;
}

function projectedLongitude(longitude: number, frame: MapFrame): number {
  let adjustedLongitude = longitude;
  if (frame.id === 'asia' && adjustedLongitude < 25) adjustedLongitude += 360;
  if (frame.id === 'united-states' && adjustedLongitude > 160) adjustedLongitude -= 360;
  return adjustedLongitude * frame.longitudeScale;
}

function polygonIntersectsFrame(ring: Position[], frame: MapFrame): boolean {
  if (!frame.bounds) return true;
  let minLongitude = Infinity;
  let maxLongitude = -Infinity;
  let minLatitude = Infinity;
  let maxLatitude = -Infinity;
  for (const position of ring) {
    const longitude = projectedLongitude(position[0], frame);
    minLongitude = Math.min(minLongitude, longitude);
    maxLongitude = Math.max(maxLongitude, longitude);
    minLatitude = Math.min(minLatitude, position[1]);
    maxLatitude = Math.max(maxLatitude, position[1]);
  }
  if (!Number.isFinite(minLongitude)) return false;
  const west = projectedLongitude(frame.bounds[0], frame);
  const east = projectedLongitude(frame.bounds[2], frame);
  return maxLongitude >= west && minLongitude <= east && maxLatitude >= frame.bounds[1] && minLatitude <= frame.bounds[3];
}

function clipRingToFrame(ring: Position[], frame: MapFrame): Position[] {
  const bounds = frame.bounds;
  if (!bounds) return ring;
  const west = projectedLongitude(bounds[0], frame);
  const east = projectedLongitude(bounds[2], frame);
  const south = bounds[1];
  const north = bounds[3];
  let points: Position[] = ring.map((position) => [projectedLongitude(position[0], frame), position[1]]);
  const first = points[0];
  const last = points[points.length - 1];
  if (points.length > 1 && first[0] === last[0] && first[1] === last[1]) points.pop();

  const clip = (
    inside: (point: Position) => boolean,
    intersection: (from: Position, to: Position) => Position,
  ) => {
    if (!points.length) return;
    const input = points;
    const output: Position[] = [];
    let previous = input[input.length - 1];
    let previousInside = inside(previous);
    for (const current of input) {
      const currentInside = inside(current);
      if (currentInside) {
        if (!previousInside) output.push(intersection(previous, current));
        output.push(current);
      } else if (previousInside) {
        output.push(intersection(previous, current));
      }
      previous = current;
      previousInside = currentInside;
    }
    points = output;
  };

  clip((point) => point[0] >= west, (from, to) => [
    west,
    from[1] + (to[1] - from[1]) * ((west - from[0]) / (to[0] - from[0])),
  ]);
  clip((point) => point[0] <= east, (from, to) => [
    east,
    from[1] + (to[1] - from[1]) * ((east - from[0]) / (to[0] - from[0])),
  ]);
  clip((point) => point[1] >= south, (from, to) => [
    from[0] + (to[0] - from[0]) * ((south - from[1]) / (to[1] - from[1])),
    south,
  ]);
  clip((point) => point[1] <= north, (from, to) => [
    from[0] + (to[0] - from[0]) * ((north - from[1]) / (to[1] - from[1])),
    north,
  ]);
  if (points.length < 3) return [];
  points.push(points[0]);
  return points;
}

function forEachRing(data: FeatureCollection, frame: MapFrame, visit: (ring: Position[], projected: boolean) => void): void {
  for (const feature of data.features) {
    const properties = feature.properties as MapProperties;
    if (!shouldIncludeFeature(frame, properties)) continue;
    const geometry = feature.geometry;
    if (!geometry) continue;
    const visitPolygon = (rings: Position[][]) => {
      for (const ring of rings) {
        if (!polygonIntersectsFrame(ring, frame)) continue;
        const clipped = frame.bounds ? clipRingToFrame(ring, frame) : ring;
        if (clipped.length >= 3) visit(clipped, frame.bounds !== undefined);
      }
    };
    if (geometry.type === 'Polygon') {
      visitPolygon(geometry.coordinates);
    } else if (geometry.type === 'MultiPolygon') {
      for (const polygon of geometry.coordinates) visitPolygon(polygon);
    }
  }
}

function createMapPath(data: FeatureCollection, frame: MapFrame, viewport = fullViewport): string {
  let frames = mapPathCache.get(data);
  if (!frames) {
    frames = new Map();
    mapPathCache.set(data, frames);
  }
  let viewports = frames.get(frame.id);
  if (!viewports) {
    viewports = new Map();
    frames.set(frame.id, viewports);
  }
  const cached = viewports.get(viewport.id);
  if (cached !== undefined) return cached;

  let minLongitude = frame.bounds ? projectedLongitude(frame.bounds[0], frame) : Infinity;
  let maxLongitude = frame.bounds ? projectedLongitude(frame.bounds[2], frame) : -Infinity;
  let minLatitude = frame.bounds?.[1] ?? Infinity;
  let maxLatitude = frame.bounds?.[3] ?? -Infinity;
  if (!frame.bounds) {
    forEachRing(data, frame, (ring, projected) => {
      for (const position of ring) {
        const longitude = projected ? position[0] : projectedLongitude(position[0], frame);
        minLongitude = Math.min(minLongitude, longitude);
        maxLongitude = Math.max(maxLongitude, longitude);
        minLatitude = Math.min(minLatitude, position[1]);
        maxLatitude = Math.max(maxLatitude, position[1]);
      }
    });
  }
  if (!Number.isFinite(minLongitude) || maxLongitude === minLongitude || maxLatitude === minLatitude) {
    viewports.set(viewport.id, '');
    return '';
  }

  const scale = Math.min(
    (viewport.width - viewport.padding * 2) / (maxLongitude - minLongitude),
    (viewport.height - viewport.padding * 2) / (maxLatitude - minLatitude),
  );
  const mapWidth = (maxLongitude - minLongitude) * scale;
  const mapHeight = (maxLatitude - minLatitude) * scale;
  const offsetX = viewport.x + (viewport.width - mapWidth) / 2;
  const offsetY = viewport.y + (viewport.height - mapHeight) / 2;
  let path = '';
  forEachRing(data, frame, (ring, projected) => {
    for (let index = 0; index < ring.length; index += 1) {
      const position = ring[index];
      const longitude = projected ? position[0] : projectedLongitude(position[0], frame);
      const x = offsetX + (longitude - minLongitude) * scale;
      const y = offsetY + (maxLatitude - position[1]) * scale;
      path += `${index === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`;
    }
    path += 'Z';
  });
  viewports.set(viewport.id, path);
  return path;
}

type MapArtworkVariant = 'map' | 'border-map' | 'duel-map';

function mapArtworkVariantForGame(game: ExploreGame): MapArtworkVariant {
  const route = game.path.split('?')[0].toLowerCase();
  if (route === '/friends') return 'duel-map';
  if (route === '/border-hop' || route === '/map-border-hop') return 'border-map';
  return 'map';
}

function MapArtwork({ url, frame, variant, eager = false }: { url: MapUrl; frame: MapFrame; variant: MapArtworkVariant; eager?: boolean }) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [isVisible, setIsVisible] = useState<boolean>(
    () => eager || typeof IntersectionObserver === 'undefined' || isPrerenderCapture(),
  );

  useEffect(() => {
    if (isVisible || typeof IntersectionObserver === 'undefined') return;
    const el = svgRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '120px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [isVisible]);

  const { data } = useMapData(url, isVisible);
  const path = data && variant !== 'duel-map' ? createMapPath(data, frame) : '';
  const topWorld = data && variant === 'duel-map' ? createMapPath(data, duelMapFrame, duelTopViewport) : '';
  const bottomWorld = data && variant === 'duel-map' ? createMapPath(data, duelMapFrame, duelBottomViewport) : '';
  return (
    <svg ref={svgRef} data-game-artwork={variant} data-map-frame={frame.id} aria-hidden="true" focusable="false" shapeRendering="optimizeSpeed" viewBox={`0 0 ${artworkSize.width} ${artworkSize.height}`} preserveAspectRatio="xMidYMid meet" className="h-full w-full">
      {topWorld && (
        <path
          d={topWorld}
          data-map-panel="challenger"
          fill={MAP_THEME.countries.available.fillColor}
          fillRule="evenodd"
          stroke={MAP_THEME.countries.available.color}
          strokeWidth="0.8"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      )}
      {bottomWorld && (
        <path
          d={bottomWorld}
          data-map-panel="opponent"
          fill={MAP_THEME.countries.unavailable.fillColor}
          fillRule="evenodd"
          stroke={MAP_THEME.countries.unavailable.color}
          strokeWidth="0.8"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      )}
      {variant === 'duel-map' && (
        <>
          <path d="M12 80H66M94 80H148" fill="none" stroke={MAP_THEME.countries.available.color} strokeWidth="0.8" />
          <rect x="68" y="72" width="24" height="16" fill="#e9dfca" />
          <text x="80" y="83" textAnchor="middle" fill={MAP_THEME.countries.available.color} fontFamily="serif" fontSize="8" fontWeight="700">VS</text>
        </>
      )}
      {path && variant !== 'duel-map' && (
        <path
          d={path}
          fill={variant === 'border-map' ? 'none' : MAP_THEME.countries.available.fillColor}
          fillRule="evenodd"
          stroke={MAP_THEME.countries.available.color}
          strokeWidth={variant === 'border-map' ? '1.2' : '0.8'}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      )}
    </svg>
  );
}

export default function ExploreGameArtwork({ game, featured = false, compact = false, eager = false, className }: { game: ExploreGame; featured?: boolean; compact?: boolean; eager?: boolean; className?: string }) {
  const dimensions = className ?? (compact ? 'h-14 w-14 sm:h-16 sm:w-16' : featured ? 'h-32 w-32' : 'h-24 w-24');
  const imgSize = compact ? 52 : featured ? 104 : 72;
  const flagTileW = compact ? 24 : featured ? 48 : 34;
  const flagTileH = compact ? 16 : featured ? 32 : 22;
  const frameClass = `grid aspect-square shrink-0 place-items-center overflow-hidden border border-app-border bg-[#e9dfca] ${dimensions}`;
  const loadMode = featured || eager ? 'eager' : 'lazy';
  if (isCoatArtwork(game)) {
    return (
      <span data-game-artwork-frame className={`${frameClass} ${compact ? 'p-1.5' : 'p-3'}`}>
        <img data-game-artwork="coat" src={game.artworkUrl || '/coats/1.png'} alt="" width={imgSize} height={imgSize} loading={loadMode} decoding="async" className="block max-h-full max-w-full min-h-0 object-contain object-center" />
      </span>
    );
  }
  if (isFlagArtwork(game)) {
    if (game.artworkUrls?.length) {
      const isFlagShadesArtwork = game.path.split('?')[0].toLowerCase() === '/flag-shades';
      return (
        <span data-game-artwork-frame data-game-artwork={isFlagShadesArtwork ? 'flag-shades' : 'flag-montage'} aria-hidden="true" className={`${frameClass} ${compact ? 'p-1.5' : 'p-2.5 sm:p-3'}`}>
          <span className={`grid h-full w-full grid-cols-2 ${compact ? 'gap-0.5' : 'gap-1'}`}>
            {game.artworkUrls.map((artworkUrl) => (
              <img key={artworkUrl} src={artworkUrl} alt="" width={flagTileW} height={flagTileH} loading={loadMode} decoding="async" className={`block h-full w-full object-contain object-center${isFlagShadesArtwork ? ' grayscale' : ''}`} />
            ))}
          </span>
        </span>
      );
    }
    const fallbackImageUrl = game.artworkFallbackUrl;
    return (
      <span data-game-artwork-frame aria-hidden="true" className={`${frameClass} ${compact ? 'p-1.5' : 'p-3'}`}>
        <img
          data-game-artwork="flag"
          src={game.artworkUrl}
          alt=""
          loading={loadMode}
          decoding="async"
          className="block max-h-full max-w-full min-h-0 object-contain object-center"
          onError={fallbackImageUrl ? (event) => {
            if (event.currentTarget.src !== fallbackImageUrl) event.currentTarget.src = fallbackImageUrl;
          } : undefined}
        />
      </span>
    );
  }
  const route = game.path.split('?')[0].toLowerCase();
  if (route === '/world-plates' || route === '/world-plates/quiz' || route === '/world-plates/atlas') {
    return (
      <span data-game-artwork-frame aria-hidden="true" className={frameClass}>
        <svg
          data-game-artwork="world-plates"
          aria-hidden="true"
          focusable="false"
          viewBox="0 0 160 160"
          preserveAspectRatio="xMidYMid meet"
          className="h-full w-full"
        >
          {/* Front white EU-style plate */}
          <rect x="14" y="40" width="132" height="34" rx="5" fill="#1a1a1a" fillOpacity="0.14" />
          <rect x="14" y="38" width="132" height="34" rx="5" fill="#f7f7f4" stroke="#18181b" strokeWidth="2.4" />
          <rect x="15.2" y="39.2" width="18" height="31.6" rx="3.8" fill="#003399" />
          <rect x="27.2" y="39.2" width="6" height="31.6" fill="#003399" />
          <circle cx="24.2" cy="50" r="4.8" fill="none" stroke="#f4cf38" strokeWidth="1.5" strokeDasharray="1.3 1.7" />
          <rect x="19.5" y="60.5" width="9.4" height="4.2" rx="1" fill="#ffffff" fillOpacity="0.7" />
          <rect x="47" y="47.5" width="8" height="15" rx="1.6" fill="#18181b" />
          <rect x="58" y="47.5" width="8" height="15" rx="1.6" fill="#18181b" />
          <circle cx="76" cy="55" r="4.2" fill="#e5e5df" stroke="#18181b" strokeWidth="1.4" />
          <rect x="87" y="47.5" width="8" height="15" rx="1.6" fill="#18181b" />
          <rect x="98" y="47.5" width="8" height="15" rx="1.6" fill="#18181b" />
          <rect x="109" y="47.5" width="8" height="15" rx="1.6" fill="#18181b" />
          <rect x="120" y="47.5" width="8" height="15" rx="1.6" fill="#18181b" />

          {/* Rear yellow plate */}
          <rect x="14" y="90" width="132" height="34" rx="5" fill="#1a1a1a" fillOpacity="0.14" />
          <rect x="14" y="88" width="132" height="34" rx="5" fill="#f3c623" stroke="#8f7208" strokeWidth="2.4" />
          <rect x="34" y="97.5" width="8.5" height="15" rx="1.6" fill="#18181b" />
          <rect x="46" y="97.5" width="8.5" height="15" rx="1.6" fill="#18181b" />
          <rect x="58" y="97.5" width="8.5" height="15" rx="1.6" fill="#18181b" />
          <rect x="74" y="103.5" width="12" height="3.2" rx="1" fill="#18181b" />
          <rect x="93.5" y="97.5" width="8.5" height="15" rx="1.6" fill="#18181b" />
          <rect x="105.5" y="97.5" width="8.5" height="15" rx="1.6" fill="#18181b" />
          <rect x="117.5" y="97.5" width="8.5" height="15" rx="1.6" fill="#18181b" />
        </svg>
      </span>
    );
  }
  const isPlatesArtwork = route === '/quiz-tablic' || route === '/license-plates-quiz';
  const isAtlasLinkArtwork = route === '/atlas-link';

  return (
    <span data-game-artwork-frame className={`${frameClass} relative`}>
      <MapArtwork url={mapUrlForGame(game)} frame={mapFrameForGame(game)} variant={mapArtworkVariantForGame(game)} eager={eager || featured} />
      {isAtlasLinkArtwork && (
        <svg
          data-atlas-link-overlay
          aria-hidden="true"
          focusable="false"
          viewBox="0 0 160 160"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          {/* Soft blue candidate pool halo around target */}
          <circle cx="90" cy="64" r="24" fill="#355c7d" fillOpacity="0.16" stroke="#355c7d" strokeOpacity="0.45" strokeWidth="1.2" strokeDasharray="3 2.5" />
          {/* Dashed deduction arcs from clicked countries to the target */}
          <path d="M 38 76 Q 60 52 90 64" fill="none" stroke="#9a6b2f" strokeWidth="2" strokeDasharray="4 3" strokeLinecap="round" />
          <path d="M 62 114 Q 82 96 90 64" fill="none" stroke="#9a6b2f" strokeWidth="2" strokeDasharray="4 3" strokeLinecap="round" />
          {/* Clicked yellow/gold pins */}
          <circle cx="38" cy="76" r="5.5" fill="#d99b26" stroke="#f7f2e7" strokeWidth="2" />
          <circle cx="62" cy="114" r="5.5" fill="#d99b26" stroke="#f7f2e7" strokeWidth="2" />
          {/* Target emerald pin */}
          <circle cx="90" cy="64" r="7.5" fill="#2a5942" stroke="#f7f2e7" strokeWidth="2.4" />
          <circle cx="90" cy="64" r="2.6" fill="#f7f2e7" />
        </svg>
      )}
      {isPlatesArtwork && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute flex items-stretch overflow-hidden rounded-[2px] border border-[#1a1a1a] bg-[#fcfbf7] shadow-[0_2px_5px_rgba(30,25,18,0.35)] ${
            compact ? 'bottom-1 inset-x-1 h-3.5' : 'bottom-1.5 inset-x-1.5 h-5'
          }`}
        >
          <span
            className={`flex shrink-0 flex-col items-center justify-center bg-[#003399] font-bold leading-none text-white ${
              compact ? 'w-2.5 text-[5px]' : 'w-3.5 text-[6px]'
            }`}
          >
            {!compact && <span className="mb-[1px] h-1.5 w-1.5 rounded-full border border-dotted border-[#ffcc00]" />}
            <span>PL</span>
          </span>
          <span
            className={`flex flex-1 items-center justify-center whitespace-nowrap font-mono font-extrabold text-[#141414] ${
              compact ? 'text-[7px] tracking-[0.04em]' : 'text-[9px] tracking-[0.12em]'
            }`}
          >
            WA 380
          </span>
        </span>
      )}
    </span>
  );
}
