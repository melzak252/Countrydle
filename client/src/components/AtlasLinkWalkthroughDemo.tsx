import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Pause, Play, Search, Trophy } from 'lucide-react';
import { useMapData } from '../hooks/useMapData';
import { useDemoHandover } from '../hooks/useDemoHandover';
import { isPrerenderCapture } from '../lib/pageMetadata';
import { getGlobePalette, normalizeGlobeName } from '../lib/globeHelpers';
import type { MapInteractionState } from '../lib/mapMarkings';
import type { MapMarkerColor } from '../stores/gameStore';
import { useThemeStore } from '../stores/themeStore';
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
  /** Stage only: no status header and no caption or step controls. */
  bare?: boolean;
  /** Holds its last frame and reports here instead of looping. */
  onLoopEnd?: () => void;
  /** False while another demo is on screen. */
  active?: boolean;
}

type StagePoint = { x: number; y: number };
type ProjectFn = (lngLat: [number, number]) => StagePoint | null;

const STAGE_W = 540;
const STAGE_H = 330;
const LOOP_MS = 20000;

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

const COUNTRY_TARGETS: Record<'france' | 'greece' | 'austria' | 'italy', { lngLat: [number, number]; fallback: StagePoint }> = {
  france: { lngLat: [2.4, 46.7], fallback: { x: 190, y: 155 } },
  greece: { lngLat: [22.0, 39.4], fallback: { x: 348, y: 232 } },
  austria: { lngLat: [14.2, 47.5], fallback: { x: 286, y: 142 } },
  italy: { lngLat: [12.5, 42.7], fallback: { x: 274, y: 198 } },
};

function easeInOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

interface PointerKeyframe {
  ms: number;
  point: StagePoint;
}

function sampleKeyframes(ms: number, keyframes: readonly PointerKeyframe[]): StagePoint {
  if (ms <= keyframes[0].ms) return keyframes[0].point;
  for (let i = 0; i < keyframes.length - 1; i++) {
    const start = keyframes[i];
    const end = keyframes[i + 1];
    if (ms <= end.ms) {
      const span = end.ms - start.ms;
      const t = span > 0 ? easeInOutCubic((ms - start.ms) / span) : 1;
      return {
        x: lerp(start.point.x, end.point.x, t),
        y: lerp(start.point.y, end.point.y, t),
      };
    }
  }
  return keyframes[keyframes.length - 1].point;
}

interface ClickEventDef {
  downMs: number;
  upMs: number;
  rippleStartMs: number;
  rippleEndMs: number;
  color: 'gold' | 'emerald';
}

const CLICK_EVENTS: readonly ClickEventDef[] = [
  { downMs: 1900, upMs: 2350, rippleStartMs: 2050, rippleEndMs: 2650, color: 'gold' },
  { downMs: 5600, upMs: 6050, rippleStartMs: 5750, rippleEndMs: 6350, color: 'gold' },
  { downMs: 10100, upMs: 10550, rippleStartMs: 10250, rippleEndMs: 10850, color: 'gold' },
  { downMs: 14700, upMs: 15150, rippleStartMs: 14850, rippleEndMs: 15550, color: 'emerald' },
];

function sampleClickVisual(ms: number): { press: number; ripple: number; color: 'gold' | 'emerald' } {
  let press = 0;
  let ripple = 0;
  let color: 'gold' | 'emerald' = 'gold';
  for (const ev of CLICK_EVENTS) {
    if (ms >= ev.downMs && ms <= ev.upMs) {
      const p = (ms - ev.downMs) / (ev.upMs - ev.downMs);
      press = Math.sin(p * Math.PI);
    }
    if (ms >= ev.rippleStartMs && ms <= ev.rippleEndMs) {
      ripple = (ms - ev.rippleStartMs) / (ev.rippleEndMs - ev.rippleStartMs);
      color = ev.color;
    }
  }
  return { press, ripple, color };
}

function GlobeBackdropPlaceholder() {
  const isDark = useThemeStore((state) => state.theme === 'dark');
  const palette = getGlobePalette(isDark);
  return <div className="h-full w-full" style={{ background: palette.backdrop }} aria-hidden="true" />;
}

interface StepDef {
  id: string;
  shortLabel: string;
  caption: string;
  startMs: number;
  previewMs: number;
}

const DEMO_STEPS: readonly StepDef[] = [
  { id: 'click', shortLabel: 'Click', caption: '1. Click a country to uncover a link', startMs: 900, previewMs: 2600 },
  { id: 'narrow', shortLabel: 'Narrow', caption: '2. Each click narrows the blue pool', startMs: 4800, previewMs: 6500 },
  { id: 'border', shortLabel: 'Border', caption: '3. Later clicks unlock sharper clues', startMs: 9000, previewMs: 11200 },
  { id: 'solved', shortLabel: 'Solved', caption: '4. Pinpoint & solve!', startMs: 13600, previewMs: 15800 },
];

const NOOP = () => {};

function getGlobeTargetForTime(ms: number): { center: [number, number]; zoom: number; duration: number } {
  if (ms < 9000) return { center: [10.5, 44.8], zoom: 2.35, duration: 700 };
  if (ms < 13600) return { center: [12.5, 44.6], zoom: 2.6, duration: 850 };
  return { center: [12.8, 42.8], zoom: 2.85, duration: 850 };
}

function getCaption(ms: number): string {
  if (ms < 900) return 'Overview · Click, narrow, pinpoint';
  if (ms < 4800) return DEMO_STEPS[0].caption;
  if (ms < 9000) return DEMO_STEPS[1].caption;
  if (ms < 13600) return DEMO_STEPS[2].caption;
  return DEMO_STEPS[3].caption;
}

function getActiveStepIndex(ms: number): number {
  if (ms < 900) return -1;
  for (let i = DEMO_STEPS.length - 1; i >= 0; i--) {
    if (ms >= DEMO_STEPS[i].startMs) return i;
  }
  return -1;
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
        aria-label="Simplified world map showing clicked yellow countries, blue candidate countries, and solved Italy"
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
          else if (isClicked) fillClass = 'fill-[#e7cf6f] dark:fill-[#d6b94c]';
          else if (isCandidate) fillClass = 'fill-[#7793a1] dark:fill-[#6f97ab]';
          else if (clickedFrance && !showSolved) fillClass = 'fill-[#d4d2c9] dark:fill-[#1b2630]';

          const strokeClass = isTargetWon
            ? 'stroke-[#163325] dark:stroke-[#ecfdf5]'
            : isClicked
              ? 'stroke-[#66501f] dark:stroke-[#f3e199]'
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
  bare = false,
  onLoopEnd,
  active = true,
}: AtlasLinkWalkthroughDemoProps) {
  const capture = isPrerenderCapture();
  const rootRef = useRef<HTMLElement>(null);
  const stageOuterRef = useRef<HTMLDivElement>(null);
  const projectPointRef = useRef<ProjectFn | null>(null);
  const [scale, setScale] = useState(1);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [isVisible, setIsVisible] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(() => (capture ? 11200 : 0));
  const { data: geoJson, error: mapError } = useMapData('/countries_50m.geojson', !capture);
  const [webglFailed, setWebglFailed] = useState(false);
  useDemoHandover(elapsedMs, setElapsedMs, LOOP_MS - 1, active, onLoopEnd);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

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
    if (capture || !active || isPaused || !isVisible || reducedMotion || (!geoJson && !webglFailed && !mapError)) return;
    let rafId = 0;
    let lastTs = performance.now();
    let cancelled = false;
    const tick = (now: number) => {
      if (cancelled) return;
      const rawDelta = now - lastTs;
      if (rawDelta >= 12) {
        const delta = Math.min(Math.max(rawDelta, 0), 100);
        lastTs = now;
        setElapsedMs((prev) => (onLoopEnd ? Math.min(prev + delta, LOOP_MS - 1) : (prev + delta) % LOOP_MS));
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [capture, isPaused, isVisible, reducedMotion, geoJson, webglFailed, mapError, active, onLoopEnd]);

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

  const resolveCountryPoint = useCallback(
    (key: keyof typeof COUNTRY_TARGETS): StagePoint => {
      const target = COUNTRY_TARGETS[key];
      const projected = !capture && !webglFailed && !mapError ? projectPointRef.current?.(target.lngLat) : null;
      return projected ?? target.fallback;
    },
    [capture, webglFailed, mapError],
  );

  const globePhase = elapsedMs < 9000 ? 0 : elapsedMs < 13600 ? 1 : 2;
  const cameraTarget = useMemo(() => getGlobeTargetForTime(elapsedMs), [globePhase]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeStep = getActiveStepIndex(elapsedMs);
  const caption = getCaption(elapsedMs);

  const clickedFrance = elapsedMs >= 2100;
  const clickedGreece = elapsedMs >= 5800;
  const clickedAustria = elapsedMs >= 10300;
  const showSolved = elapsedMs >= 14900;

  const clicksUsed = showSolved ? 4 : clickedAustria ? 3 : clickedGreece ? 2 : clickedFrance ? 1 : 0;
  const highlightCount = showSolved ? 0 : clickedAustria ? 2 : clickedGreece ? 10 : clickedFrance ? 43 : 0;

  const francePt = resolveCountryPoint('france');
  const greecePt = resolveCountryPoint('greece');
  const austriaPt = resolveCountryPoint('austria');
  const italyPt = resolveCountryPoint('italy');

  const pointerKeyframes: PointerKeyframe[] = [
    { ms: 0, point: { x: 155, y: 215 } },
    { ms: 900, point: francePt },
    { ms: 3500, point: francePt },
    { ms: 4800, point: greecePt },
    { ms: 7800, point: greecePt },
    { ms: 9100, point: austriaPt },
    { ms: 12400, point: austriaPt },
    { ms: 13600, point: italyPt },
    { ms: 15500, point: italyPt },
    { ms: 16600, point: { x: italyPt.x + 28, y: italyPt.y + 18 } },
    { ms: LOOP_MS, point: { x: italyPt.x + 28, y: italyPt.y + 18 } },
  ];

  const pointerPos = sampleKeyframes(elapsedMs, pointerKeyframes);
  const pointerOpacity =
    elapsedMs < 550
      ? elapsedMs / 550
      : elapsedMs > 19400
        ? Math.max(0, (LOOP_MS - elapsedMs) / 600)
        : 1;
  const clickVisual = sampleClickVisual(elapsedMs);

  const entityMarkings = useMemo<Record<string, MapMarkerColor>>(() => {
    const map: Record<string, MapMarkerColor> = {};
    if (clickedFrance) map.FRANCE = 'yellow';
    if (clickedGreece) map.GREECE = 'yellow';
    if (clickedAustria) map.AUSTRIA = 'yellow';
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
    ? { iso2: 'it', country: 'Italy', clue: 'Solved in 4/8 · +700 pts', count: null, won: true }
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
        : DEMO_STEPS[index].startMs + 80,
    );
  };

  const useFallbackMap = capture || webglFailed || mapError;
  const rippleStroke = clickVisual.color === 'emerald' ? '#2a5942' : '#c9a838';
  const rippleFill = clickVisual.color === 'emerald' ? 'rgba(110, 189, 146, 0.35)' : 'rgba(231, 207, 111, 0.38)';

  return (
    <figure
      ref={rootRef}
      data-testid="atlas-link-walkthrough-demo"
      aria-label="Animated Atlas Link walkthrough showing yellow clicked countries, blue candidate narrowing, and solving the target"
      className={`mx-auto w-full min-w-0 overflow-hidden rounded-sm border border-app-border bg-app-surface shadow-[1px_3px_12px_rgba(85,75,57,0.1)] ${className}`}
    >
      <div
        ref={stageOuterRef}
        className={`relative aspect-[540/330] w-full overflow-hidden bg-app-canvas select-none ${bare ? '' : 'border-b border-app-border/60'}`}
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
            {useFallbackMap ? (
              <SvgFallbackMap
                clickedFrance={clickedFrance}
                clickedGreece={clickedGreece}
                clickedAustria={clickedAustria}
                showSolved={showSolved}
              />
            ) : geoJson ? (
              <Suspense fallback={<GlobeBackdropPlaceholder />}>
                <WorldGlobeMap
                  geoJsonData={geoJson}
                  eligibleNames={allCountryNames}
                  interaction={demoInteraction}
                  revealedName={showSolved ? 'Italy' : undefined}
                  showReferenceLines={false}
                  interactive={false}
                  cameraTarget={cameraTarget}
                  projectPointRef={projectPointRef}
                  resetNonce={0}
                  focusCorrectNonce={0}
                  zoomInNonce={0}
                  zoomOutNonce={0}
                  onWebGLError={() => setWebglFailed(true)}
                />
              </Suspense>
            ) : (
              <GlobeBackdropPlaceholder />
            )}
          </div>

          {/* Mini Top Status Pill (Daily mode: no difficulty buttons) */}
          {!bare && (
            <div className="pointer-events-none absolute left-1/2 top-2.5 z-20 -translate-x-1/2">
              <div className="flex h-7 items-stretch divide-x divide-app-border/20 rounded-sm border border-app-border/30 bg-app-surface/95 text-[9.5px] text-app-text shadow-sm backdrop-blur-md">
                <div className="flex items-stretch">
                  <span className="flex items-center bg-[#2a5942] px-2 font-semibold text-white">Daily</span>
                  <span className="flex items-center border-l border-app-border/20 px-2 text-app-text-secondary">Endless</span>
                </div>
                <div className="flex items-center px-2 font-mono font-semibold">
                  {clicksUsed}
                  <span className="font-normal text-app-text-muted">/8</span>
                </div>
              </div>
            </div>
          )}

          {/* Mini Single-Row Discovered Clues Ribbon */}
          {cluePills.length > 0 && (
            <div className={`pointer-events-none absolute left-1/2 z-20 flex max-w-[512px] -translate-x-1/2 items-center gap-1 overflow-hidden ${bare ? 'top-2.5' : 'top-11'}`}>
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
          <div className="pointer-events-none absolute bottom-3 left-1/2 z-20 w-[348px] -translate-x-1/2 rounded-sm border border-app-border/30 bg-app-surface/95 shadow-lg backdrop-blur-md">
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
              <div className="flex h-7 items-stretch">
                <div className="flex items-center gap-1 border-r border-app-border/15 bg-[#355c7d]/15 px-2 text-[9px] font-medium text-[#284966] dark:bg-[#355c7d]/30 dark:text-[#86b6de]">
                  <span className="h-2 w-2 rounded-full bg-[#355c7d] dark:bg-[#86b6de]" />
                  <span>Highlight</span>
                  {highlightCount > 0 && <span className="font-mono font-semibold">{highlightCount}</span>}
                </div>
                <div className="flex min-w-0 flex-1 items-center gap-1.5 px-2 text-[9.5px] text-app-text-muted">
                  <Search size={10} className="shrink-0" aria-hidden="true" />
                  <span className="truncate">Click any country or search…</span>
                </div>
                <span className="flex h-7 shrink-0 items-center border-l border-app-border/15 px-2.5 font-mono text-[8.5px] font-semibold uppercase tracking-wider text-app-text-muted">
                  Guess
                </span>
              </div>
            ) : (
              <div className="flex h-7 items-center justify-between px-2.5">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold text-app-text">
                  <Trophy size={11} className="text-[#2a5942] dark:text-[#6ebd92]" aria-hidden="true" />
                  <span>Solved in 4/8 · +700 pts</span>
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

          {/* Continuous Smooth Virtual Pointer (arrow tip anchored at (1, 1)) */}
          {!reducedMotion && (
            <div
              data-testid="atlas-link-demo-pointer"
              style={{
                transform: `translate3d(${pointerPos.x - 1}px, ${pointerPos.y - 1}px, 0)`,
                opacity: pointerOpacity,
              }}
              className="pointer-events-none absolute left-0 top-0 z-40 will-change-transform"
            >
              {clickVisual.ripple > 0 && clickVisual.ripple < 1 && (
                <span
                  aria-hidden="true"
                  style={{
                    left: 1,
                    top: 1,
                    width: 24,
                    height: 24,
                    transform: `translate(-50%, -50%) scale(${0.35 + clickVisual.ripple * 1.15})`,
                    opacity: 1 - clickVisual.ripple,
                    borderColor: rippleStroke,
                    backgroundColor: rippleFill,
                  }}
                  className="absolute rounded-full border-2"
                />
              )}
              <svg
                width="14"
                height="16"
                viewBox="0 0 13 15"
                fill="none"
                aria-hidden="true"
                style={{
                  transform: `scale(${1 - 0.16 * clickVisual.press})`,
                  transformOrigin: '1px 1px',
                  filter: 'drop-shadow(0 1px 2px rgba(0, 0, 0, 0.28))',
                }}
              >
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

      {!bare && (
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
      )}
    </figure>
  );
}
