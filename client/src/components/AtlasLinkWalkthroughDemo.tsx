import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import type { FeatureCollection } from 'geojson';
import { Check, Pause, Play, Search, Trophy } from 'lucide-react';
import { isPrerenderCapture } from '../lib/pageMetadata';
import { normalizeGlobeName } from '../lib/globeHelpers';
import type { MapInteractionState } from '../lib/mapMarkings';
import type { MapMarkerColor } from '../stores/gameStore';
import {
  WALKTHROUGH_COUNTRIES,
  WALKTHROUGH_MAP_HEIGHT,
  WALKTHROUGH_MAP_WIDTH,
  WALKTHROUGH_TARGET_PIN,
} from './walkthroughMapData';

const WorldGlobeMap = lazy(() => import('./WorldGlobeMap'));

interface AtlasLinkWalkthroughDemoProps {
  className?: string;
  compact?: boolean;
}

const STAGE_W = 540;
const STAGE_H = 330;
const LOOP_MS = 22000;
const TICK_MS = 50;

const MED_EUROPE_KEYS = new Set([
  'SPAIN',
  'ITALY',
  'CROATIA',
  'SLOVENIA',
  'BOSNIA AND HERZEGOVINA',
  'MONTENEGRO',
  'ALBANIA',
  'MALTA',
  'CYPRUS',
  'MONACO',
]);

const MED_EUROPE_CODES = new Set(['ES', 'IT', 'HR', 'SI', 'BA', 'ME', 'AL']);
const BORDER_AUSTRIA_KEYS = new Set(['ITALY', 'SLOVENIA']);
const BORDER_AUSTRIA_CODES = new Set(['IT', 'SI']);

let cachedWorldGeoJsonPromise: Promise<FeatureCollection> | null = null;
function loadDemoWorldGeoJson(): Promise<FeatureCollection> {
  if (!cachedWorldGeoJsonPromise) {
    cachedWorldGeoJsonPromise = fetch('/countries_50m.geojson').then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json() as Promise<FeatureCollection>;
    });
  }
  return cachedWorldGeoJsonPromise;
}

interface StepDef {
  id: string;
  shortLabel: string;
  caption: string;
  startMs: number;
  previewMs: number;
}

const DEMO_STEPS: readonly StepDef[] = [
  { id: 'click', shortLabel: 'Click', caption: '1. Click a country to uncover a link', startMs: 1500, previewMs: 4200 },
  { id: 'narrow', shortLabel: 'Narrow', caption: '2. Each click narrows the blue pool', startMs: 6500, previewMs: 9200 },
  { id: 'border', shortLabel: 'Border', caption: '3. Later clicks unlock sharper clues', startMs: 11500, previewMs: 14200 },
  { id: 'solved', shortLabel: 'Solved', caption: '4. Pinpoint & solve!', startMs: 16500, previewMs: 19200 },
];

const NOOP = () => {};

function getGlobeTargetForTime(ms: number): { center: [number, number]; zoom: number; duration: number } {
  if (ms < 1500) return { center: [10, 26], zoom: 0.45, duration: 750 };
  if (ms < 11500) return { center: [12, 45.5], zoom: 2.35, duration: 900 };
  if (ms < 16500) return { center: [12.5, 45.5], zoom: 2.65, duration: 850 };
  return { center: [13, 43], zoom: 2.85, duration: 850 };
}

function getCaption(ms: number): string {
  if (ms < 1500) return 'Overview · Click, narrow, pinpoint';
  if (ms < 6500) return DEMO_STEPS[0].caption;
  if (ms < 11500) return DEMO_STEPS[1].caption;
  if (ms < 16500) return DEMO_STEPS[2].caption;
  return DEMO_STEPS[3].caption;
}

function getActiveStepIndex(ms: number): number {
  if (ms < 1500) return -1;
  for (let i = DEMO_STEPS.length - 1; i >= 0; i--) {
    if (ms >= DEMO_STEPS[i].startMs) return i;
  }
  return -1;
}

function getPointerState(ms: number): { x: number; y: number; visible: boolean; clicking: boolean } {
  // Click France
  if (ms >= 1700 && ms < 3900) {
    return { x: 190, y: 155, visible: true, clicking: ms >= 2550 && ms < 3050 };
  }
  // Click Greece
  if (ms >= 6600 && ms < 8900) {
    return { x: 348, y: 232, visible: true, clicking: ms >= 7550 && ms < 8050 };
  }
  // Click Austria
  if (ms >= 11600 && ms < 13900) {
    return { x: 286, y: 142, visible: true, clicking: ms >= 12550 && ms < 13050 };
  }
  // Click Italy
  if (ms >= 16600 && ms < 19000) {
    return { x: 274, y: 198, visible: true, clicking: ms >= 17550 && ms < 18050 };
  }
  return { x: 270, y: 165, visible: false, clicking: false };
}

function SvgFallbackMap({
  clickedFrance,
  clickedGreece,
  clickedAustria,
  showSolved,
}: {
  clickedFrance: boolean;
  clickedGreece: boolean;
  clickedAustria: boolean;
  showSolved: boolean;
}) {
  return (
    <div className="relative h-full w-full overflow-hidden bg-[#dfe9ee] dark:bg-[#13202a]">
      <svg
        viewBox={`0 0 ${WALKTHROUGH_MAP_WIDTH} ${WALKTHROUGH_MAP_HEIGHT}`}
        className="h-full w-full object-cover"
        role="img"
        aria-label="Simplified world map showing clicked orange countries, blue candidate countries, and solved Italy"
      >
        {WALKTHROUGH_COUNTRIES.map((country) => {
          const isTargetWon = showSolved && country.isTarget;
          const isClicked =
            (clickedFrance && country.code === 'FR') ||
            (clickedGreece && country.code === 'GR') ||
            (clickedAustria && country.code === 'AT');

          let isCandidate = false;
          if (!showSolved && !isClicked) {
            if (clickedAustria) {
              isCandidate = BORDER_AUSTRIA_CODES.has(country.code);
            } else if (clickedGreece) {
              isCandidate = country.isEurope && MED_EUROPE_CODES.has(country.code);
            } else if (clickedFrance) {
              isCandidate = country.isEurope;
            }
          }

          let fillClass = 'fill-[#efe9d8] dark:fill-[#25323e]';
          if (isTargetWon) fillClass = 'fill-[#2a5942] dark:fill-[#34d399]';
          else if (isClicked) fillClass = 'fill-[#d96b43] dark:fill-[#e07a52]';
          else if (isCandidate) fillClass = 'fill-[#7793a1] dark:fill-[#6f97ab]';
          else if (clickedFrance && !showSolved) fillClass = 'fill-[#d4d2c9] dark:fill-[#1b2630]';

          const strokeClass = isTargetWon
            ? 'stroke-[#163325] dark:stroke-[#ecfdf5]'
            : isClicked
              ? 'stroke-[#9c3e20] dark:stroke-[#f5b093]'
              : 'stroke-[#8a7d65]/45 dark:stroke-[#3e5060]/70';

          return (
            <path
              key={`${country.code}-${country.name}`}
              d={country.d}
              strokeWidth={isTargetWon ? 1.15 : isClicked ? 0.9 : 0.45}
              className={`${fillClass} ${strokeClass} transition-colors duration-300`}
            />
          );
        })}
        {showSolved && (
          <g>
            <circle cx={WALKTHROUGH_TARGET_PIN.x} cy={WALKTHROUGH_TARGET_PIN.y} r="6.5" className="fill-[#2a5942]/30 dark:fill-[#34d399]/30" />
            <circle cx={WALKTHROUGH_TARGET_PIN.x} cy={WALKTHROUGH_TARGET_PIN.y} r="2.6" className="fill-[#2a5942] stroke-white dark:fill-[#34d399]" strokeWidth="1" />
          </g>
        )}
      </svg>
    </div>
  );
}

interface CluePillDef {
  id: string;
  category: string;
  label: string;
  dotClass: string;
  isNew: boolean;
}

export default function AtlasLinkWalkthroughDemo({
  className = '',
  compact = false,
}: AtlasLinkWalkthroughDemoProps) {
  const capture = isPrerenderCapture();
  const rootRef = useRef<HTMLElement>(null);
  const stageOuterRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [isVisible, setIsVisible] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(() => (capture ? 14200 : 0));
  const [geoJson, setGeoJson] = useState<FeatureCollection | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  useEffect(() => {
    if (capture) return;
    let active = true;
    loadDemoWorldGeoJson()
      .then((data) => {
        if (active) setGeoJson(data);
      })
      .catch(() => {
        if (active) setWebglFailed(true);
      });
    return () => {
      active = false;
    };
  }, [capture]);

  useEffect(() => {
    const el = stageOuterRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 0) setScale(w / STAGE_W);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => setIsVisible(entry.isIntersecting),
      { threshold: 0.15 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (capture || isPaused || !isVisible || reducedMotion) return;
    const timer = window.setInterval(() => {
      setElapsedMs((prev) => (prev + TICK_MS) % LOOP_MS);
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [capture, isPaused, isVisible, reducedMotion]);

  const { allCountryNames, europePool, medEuropePool, austriaBorderPool } = useMemo(() => {
    const eligible = new Set<string>();
    const europe: Record<string, MapMarkerColor> = {};
    const med: Record<string, MapMarkerColor> = {};
    const austria: Record<string, MapMarkerColor> = {};
    if (geoJson) {
      for (const f of geoJson.features) {
        const props = f.properties ?? {};
        const cont = String(props.CONTINENT ?? '');
        if (cont === 'Antarctica') continue;
        const sov = typeof props.SOVEREIGNT === 'string' ? props.SOVEREIGNT : '';
        if (!sov) continue;
        const key = normalizeGlobeName(sov);
        eligible.add(key);
        if (cont === 'Europe' && key !== 'RUSSIA' && key !== 'FRANCE') {
          europe[key] = 'blue';
        }
        if (MED_EUROPE_KEYS.has(key)) {
          med[key] = 'blue';
        }
        if (BORDER_AUSTRIA_KEYS.has(key)) {
          austria[key] = 'blue';
        }
      }
    }
    return {
      allCountryNames: eligible,
      europePool: europe,
      medEuropePool: med,
      austriaBorderPool: austria,
    };
  }, [geoJson]);

  const globePhase = elapsedMs < 1500 ? 0 : elapsedMs < 11500 ? 1 : elapsedMs < 16500 ? 2 : 3;
  const cameraTarget = useMemo(() => getGlobeTargetForTime(elapsedMs), [globePhase]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeStep = getActiveStepIndex(elapsedMs);
  const caption = getCaption(elapsedMs);
  const pointer = reducedMotion
    ? { x: 0, y: 0, visible: false, clicking: false }
    : getPointerState(elapsedMs);

  const clickedFrance = elapsedMs >= 2900;
  const clickedGreece = elapsedMs >= 7900;
  const clickedAustria = elapsedMs >= 12900;
  const showSolved = elapsedMs >= 17900;

  const clicksUsed = showSolved ? 4 : clickedAustria ? 3 : clickedGreece ? 2 : clickedFrance ? 1 : 0;
  const highlightCount = showSolved ? 0 : clickedAustria ? 2 : clickedGreece ? 10 : clickedFrance ? 43 : 0;

  const entityMarkings = useMemo<Record<string, MapMarkerColor>>(() => {
    const map: Record<string, MapMarkerColor> = {};
    if (clickedFrance) map.FRANCE = 'orange';
    if (clickedGreece) map.GREECE = 'orange';
    if (clickedAustria) map.AUSTRIA = 'orange';
    return map;
  }, [clickedFrance, clickedGreece, clickedAustria]);

  const emptyAuto = useMemo<Record<string, MapMarkerColor>>(() => ({}), []);
  const autoEntityMarkings = showSolved
    ? emptyAuto
    : clickedAustria
      ? austriaBorderPool
      : clickedGreece
        ? medEuropePool
        : clickedFrance
          ? europePool
          : emptyAuto;

  const demoInteraction = useMemo<MapInteractionState>(
    () => ({
      entityMarkings,
      autoEntityMarkings,
      showAutoMarkings: !showSolved && clickedFrance,
      activeMarkerColor: 'blue',
      setActiveMarkerColor: NOOP,
      handleEntityMapClick: NOOP,
      clearMapMarkings: NOOP,
      isGameOver: showSolved,
    }),
    [entityMarkings, autoEntityMarkings, showSolved, clickedFrance],
  );

  const cluePills: CluePillDef[] = [];
  if (clickedAustria) {
    cluePills.push({
      id: 'geo',
      category: 'Geo',
      label: 'Borders Austria',
      dotClass: 'bg-[#2a5942] dark:bg-[#6ebd92]',
      isNew: !showSolved,
    });
  }
  if (clickedGreece) {
    cluePills.push({
      id: 'water',
      category: 'Water',
      label: 'Mediterranean Sea',
      dotClass: 'bg-[#355c7d] dark:bg-[#86b6de]',
      isNew: !clickedAustria,
    });
  }
  if (clickedFrance) {
    cluePills.push({
      id: 'region',
      category: 'Region',
      label: 'Europe',
      dotClass: 'bg-[#355c7d] dark:bg-[#86b6de]',
      isNew: !clickedGreece,
    });
  }

  const latestDock = showSolved
    ? { iso2: 'it', country: 'Italy', clue: 'Solved in 4/10 · +700 pts', count: null, won: true }
    : clickedAustria
      ? { iso2: 'at', country: 'Austria', clue: 'Borders Austria!', count: 8, won: false }
      : clickedGreece
        ? { iso2: 'gr', country: 'Greece', clue: 'Water: Mediterranean Sea', count: 21, won: false }
        : clickedFrance
          ? { iso2: 'fr', country: 'France', clue: 'Continent: Europe', count: 44, won: false }
          : null;

  const jumpToStep = (index: number) => {
    setElapsedMs(
      isPaused || reducedMotion
        ? DEMO_STEPS[index].previewMs
        : DEMO_STEPS[index].startMs + 100,
    );
  };

  const useLiveGlobe = !capture && !webglFailed && Boolean(geoJson);

  return (
    <figure
      ref={rootRef}
      data-testid="atlas-link-walkthrough-demo"
      aria-label="Animated Atlas Link walkthrough showing orange clicked countries, blue candidate narrowing, and solving the target"
      className={`mx-auto w-full min-w-0 overflow-hidden rounded-sm border border-app-border bg-app-surface shadow-[1px_3px_12px_rgba(85,75,57,0.1)] ${className}`}
    >
      <div
        ref={stageOuterRef}
        className="relative aspect-[540/330] w-full overflow-hidden border-b border-app-border/60 bg-app-canvas select-none"
      >
        <div
          style={{
            width: STAGE_W,
            height: STAGE_H,
            transform: `scale(${scale})`,
            transformOrigin: '0 0',
          }}
          className="relative overflow-hidden bg-app-canvas"
        >
          {/* Full-screen Map Layer */}
          <div className="absolute inset-0 z-0">
            {useLiveGlobe && geoJson ? (
              <Suspense
                fallback={
                  <SvgFallbackMap
                    clickedFrance={clickedFrance}
                    clickedGreece={clickedGreece}
                    clickedAustria={clickedAustria}
                    showSolved={showSolved}
                  />
                }
              >
                <WorldGlobeMap
                  geoJsonData={geoJson}
                  eligibleNames={allCountryNames}
                  interaction={demoInteraction}
                  revealedName={showSolved ? 'Italy' : undefined}
                  showReferenceLines={false}
                  interactive={false}
                  cameraTarget={cameraTarget}
                  resetNonce={0}
                  focusCorrectNonce={0}
                  zoomInNonce={0}
                  zoomOutNonce={0}
                  onWebGLError={() => setWebglFailed(true)}
                />
              </Suspense>
            ) : (
              <SvgFallbackMap
                clickedFrance={clickedFrance}
                clickedGreece={clickedGreece}
                clickedAustria={clickedAustria}
                showSolved={showSolved}
              />
            )}
          </div>

          {/* Mini Top Status Pill */}
          <div className="pointer-events-none absolute left-1/2 top-2.5 z-20 -translate-x-1/2">
            <div className="flex h-7 items-stretch divide-x divide-app-border/20 rounded-sm border border-app-border/30 bg-app-surface/95 text-[9.5px] text-app-text shadow-sm backdrop-blur-md">
              <div className="flex items-stretch">
                <span className="flex items-center bg-[#2a5942] px-2 font-semibold text-white">Daily</span>
                <span className="flex items-center border-l border-app-border/20 px-2 text-app-text-secondary">Endless</span>
              </div>
              <div className="flex items-stretch">
                <span className="flex items-center px-1.5 text-app-text-muted">Easy</span>
                <span className="flex items-center border-l border-app-border/20 bg-[#9a6b2f]/15 px-1.5 font-semibold text-[#7a5320] dark:bg-[#e2b068]/20 dark:text-[#f2c88a]">
                  Med
                </span>
                <span className="flex items-center border-l border-app-border/20 px-1.5 text-app-text-muted">Hard</span>
              </div>
              <div className="flex items-center px-2 font-mono font-semibold">
                {clicksUsed}
                <span className="font-normal text-app-text-muted">/10</span>
              </div>
              {!showSolved && (
                <div className="flex items-center gap-1 bg-[#355c7d]/15 px-2 font-medium text-[#284966] dark:bg-[#355c7d]/30 dark:text-[#86b6de]">
                  <span className="h-2 w-2 rounded-full bg-[#355c7d] dark:bg-[#86b6de]" />
                  <span>Highlight</span>
                  {highlightCount > 0 && <span className="font-mono font-semibold">{highlightCount}</span>}
                </div>
              )}
            </div>
          </div>

          {/* Mini Single-Row Discovered Clues Ribbon */}
          {cluePills.length > 0 && (
            <div className="pointer-events-none absolute left-1/2 top-11 z-20 flex max-w-[512px] -translate-x-1/2 items-center gap-1 overflow-hidden">
              {cluePills.map((pill) => (
                <div
                  key={pill.id}
                  className={`flex shrink-0 items-center gap-1 rounded-sm border bg-app-surface/95 px-2 py-0.5 text-[9px] shadow-sm backdrop-blur-md ${
                    pill.isNew
                      ? 'border-[#2a5942]/55 ring-1 ring-[#2a5942]/20 dark:border-[#6ebd92]/55'
                      : 'border-app-border/25'
                  }`}
                >
                  <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${pill.dotClass}`} />
                  <span className="text-app-text-muted">{pill.category}</span>
                  <span
                    className={`flex items-center gap-1 font-semibold whitespace-nowrap ${
                      pill.isNew
                        ? 'rounded-[2px] bg-[#2a5942]/15 px-1 text-[#1f4d36] dark:bg-[#6ebd92]/20 dark:text-[#8be0b0]'
                        : 'text-app-text'
                    }`}
                  >
                    <span>{pill.label}</span>
                    {pill.isNew && (
                      <span className="rounded-[2px] bg-[#2a5942] px-1 py-[0.5px] font-mono text-[7px] font-bold uppercase text-white dark:bg-[#6ebd92] dark:text-[#0f2419]">
                        New
                      </span>
                    )}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Mini Bottom Dock */}
          <div className="pointer-events-none absolute bottom-3 left-1/2 z-20 w-[320px] -translate-x-1/2 rounded-sm border border-app-border/30 bg-app-surface/95 shadow-lg backdrop-blur-md">
            {latestDock && (
              <div className="flex items-center justify-between gap-2 border-b border-app-border/15 px-2.5 py-1 text-[9.5px]">
                <div className="flex min-w-0 items-center gap-1.5">
                  <img
                    src={`https://flagcdn.com/w40/${latestDock.iso2}.png`}
                    alt=""
                    className="h-2.5 w-4 shrink-0 border border-app-border/20 object-cover"
                  />
                  <span className="shrink-0 font-semibold text-app-text">{latestDock.country}</span>
                  <span className="text-app-text-muted">→</span>
                  <span className="truncate text-app-text-secondary">
                    {latestDock.clue}
                  </span>
                  {latestDock.count !== null && (
                    <span className="shrink-0 font-mono text-[8.5px] text-app-text-muted">
                      ({latestDock.count})
                    </span>
                  )}
                </div>
                <span className="shrink-0 font-mono text-[8.5px] text-app-text-muted">
                  History ({clicksUsed})
                </span>
              </div>
            )}
            {!showSolved ? (
              <div className="flex h-7 items-center justify-between">
                <div className="flex items-center gap-1.5 px-2.5 text-[9.5px] text-app-text-muted">
                  <Search size={10} aria-hidden="true" />
                  <span>Click any country or search…</span>
                </div>
                <span className="flex h-7 items-center border-l border-app-border/15 px-3 font-mono text-[8.5px] font-semibold uppercase tracking-wider text-app-text-muted">
                  Guess
                </span>
              </div>
            ) : (
              <div className="flex h-7 items-center justify-between px-2.5">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold text-app-text">
                  <Trophy size={11} className="text-[#2a5942] dark:text-[#6ebd92]" aria-hidden="true" />
                  <span>Solved in 4/10 · +700 pts</span>
                </div>
                <span className="rounded-sm bg-[#2a5942] px-2 py-0.5 text-[8.5px] font-semibold text-white">
                  View Result
                </span>
              </div>
            )}
          </div>

          {/* Solved Badge */}
          {showSolved && (
            <div className="pointer-events-none absolute right-2.5 top-2.5 z-30 flex items-center gap-1 rounded-sm border border-[#2a5942]/55 bg-app-surface px-2 py-0.5 text-[10px] font-semibold text-[#2a5942] shadow-sm dark:border-[#6ebd92]/55 dark:text-[#6ebd92]">
              <Check size={10} strokeWidth={3} aria-hidden="true" />
              <span>Italy</span>
            </div>
          )}

          {/* Virtual Pointer */}
          {pointer.visible && (
            <div
              style={{
                transform: `translate(${pointer.x}px, ${pointer.y}px)`,
                transition: 'transform 450ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
              className="pointer-events-none absolute left-0 top-0 z-40"
            >
              {pointer.clicking && (
                <span className="absolute -left-3 -top-3 h-6 w-6 rounded-full border-2 border-[#d96b43] bg-[#d96b43]/25" />
              )}
              <svg width="13" height="15" viewBox="0 0 13 15" fill="none" aria-hidden="true">
                <path
                  d="M1 1L11.5 6.8L6.3 8.1L4.6 13.2L1 1Z"
                  fill="#1f2937"
                  stroke="#ffffff"
                  strokeWidth="1.2"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
          )}
        </div>
      </div>

      {/* Caption & Step Controls */}
      <figcaption className={`flex flex-nowrap items-center justify-between gap-1.5 bg-app-surface px-2.5 sm:gap-2 sm:px-3 ${compact ? 'py-1.5' : 'py-2'}`}>
        <span title={caption} className="min-w-0 flex-1 truncate text-[11px] font-medium text-app-text-secondary sm:text-xs">
          {caption}
        </span>
        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
          <div role="group" aria-label="Demo steps" className="flex items-center gap-0.5 sm:gap-1">
            {DEMO_STEPS.map((step, index) => {
              const isActive = index === activeStep;
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => jumpToStep(index)}
                  aria-label={`Jump to step ${index + 1}: ${step.shortLabel}`}
                  title={step.caption}
                  className={`cursor-pointer rounded-sm border px-1.5 py-0.5 text-[10px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-focus ${
                    isActive
                      ? 'border-app-accent bg-app-accent text-app-canvas'
                      : 'border-app-border/50 bg-app-surface-muted/70 text-app-text-secondary hover:border-app-accent hover:text-app-text'
                  }`}
                >
                  <span className="hidden sm:inline">{step.shortLabel}</span>
                  <span className="sm:hidden">{index + 1}</span>
                </button>
              );
            })}
          </div>
          {!reducedMotion && (
            <button
              type="button"
              onClick={() => setIsPaused((p) => !p)}
              aria-label={isPaused ? 'Play walkthrough animation' : 'Pause walkthrough animation'}
              title={isPaused ? 'Play' : 'Pause'}
              aria-pressed={isPaused}
              className="ml-1 flex h-6 w-6 cursor-pointer items-center justify-center rounded-sm border border-app-border/60 bg-app-surface-muted/70 text-app-accent transition-colors hover:border-app-accent hover:bg-app-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-focus"
            >
              {isPaused ? <Play size={11} aria-hidden="true" /> : <Pause size={11} aria-hidden="true" />}
            </button>
          )}
        </div>
      </figcaption>
    </figure>
  );
}
