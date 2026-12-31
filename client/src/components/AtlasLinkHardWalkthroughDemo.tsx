import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Eraser, Pause, Pencil, Play, Search, Trophy } from 'lucide-react';
import { useMapData } from '../hooks/useMapData';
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

interface AtlasLinkHardWalkthroughDemoProps {
  className?: string;
  compact?: boolean;
}

const STAGE_W = 540;
const STAGE_H = 330;
const LOOP_MS = 22000;
const TICK_MS = 50;

const NOTE_COLORS: ReadonlyArray<{ id: MapMarkerColor; swatch: string }> = [
  { id: 'blue', swatch: '#7793a1' },
  { id: 'red', swatch: '#c77b63' },
  { id: 'green', swatch: '#92ad78' },
  { id: 'orange', swatch: '#d96b43' },
];

const NOOP = () => {};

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

const HARD_DEMO_STEPS: readonly StepDef[] = [
  {
    id: 'hard',
    shortLabel: 'No Blue',
    caption: '1. Hard mode hides blue auto-highlights',
    startMs: 1200,
    previewMs: 3600,
  },
  {
    id: 'mark',
    shortLabel: 'Mark',
    caption: '2. Click Mark — countries turn striped for painting',
    startMs: 6000,
    previewMs: 8800,
  },
  {
    id: 'paint',
    shortLabel: 'Paint',
    caption: '3. Paint your own notes with 4 colors (or right-click)',
    startMs: 11200,
    previewMs: 14600,
  },
  {
    id: 'guess',
    shortLabel: 'Guess',
    caption: '4. Click Done, then click your pick to solve!',
    startMs: 16800,
    previewMs: 19600,
  },
];

function getGlobeTargetForTime(ms: number): { center: [number, number]; zoom: number; duration: number } {
  if (ms < 1200) return { center: [10, 32], zoom: 1.4, duration: 750 };
  if (ms < 16800) return { center: [9.5, 44.5], zoom: 2.35, duration: 850 };
  return { center: [12.5, 43.5], zoom: 2.75, duration: 850 };
}

function getCaption(ms: number): string {
  if (ms < 1200) return 'Hard Mode · Track clues your way';
  if (ms < 6000) return HARD_DEMO_STEPS[0].caption;
  if (ms < 11200) return HARD_DEMO_STEPS[1].caption;
  if (ms < 16800) return HARD_DEMO_STEPS[2].caption;
  return HARD_DEMO_STEPS[3].caption;
}

function getActiveStepIndex(ms: number): number {
  if (ms < 1200) return -1;
  for (let i = HARD_DEMO_STEPS.length - 1; i >= 0; i--) {
    if (ms >= HARD_DEMO_STEPS[i].startMs) return i;
  }
  return -1;
}

function getPointerState(ms: number): { x: number; y: number; visible: boolean; clicking: boolean } {
  // Click Mark button in bottom dock
  if (ms >= 6100 && ms < 8200) {
    return { x: 122, y: 300, visible: true, clicking: ms >= 6900 && ms < 7400 };
  }
  // Paint Spain Red
  if (ms >= 11300 && ms < 13300) {
    return { x: 158, y: 212, visible: true, clicking: ms >= 12100 && ms < 12600 };
  }
  // Paint Italy Green
  if (ms >= 13400 && ms < 15600) {
    return { x: 288, y: 194, visible: true, clicking: ms >= 14200 && ms < 14700 };
  }
  // Click Done in Paint toolbar
  if (ms >= 16900 && ms < 18100) {
    return { x: 422, y: 266, visible: true, clicking: ms >= 17300 && ms < 17700 };
  }
  // Click Italy to solve
  if (ms >= 18200 && ms < 20400) {
    return { x: 274, y: 196, visible: true, clicking: ms >= 18800 && ms < 19300 };
  }
  return { x: 270, y: 165, visible: false, clicking: false };
}

function SvgFallbackMap({
  isMarkActive,
  paintedSpainRed,
  paintedItalyGreen,
  showSolved,
}: {
  isMarkActive: boolean;
  paintedSpainRed: boolean;
  paintedItalyGreen: boolean;
  showSolved: boolean;
}) {
  return (
    <div className="relative h-full w-full overflow-hidden bg-[#dfe9ee] dark:bg-[#13202a]">
      <svg
        viewBox={`0 0 ${WALKTHROUGH_MAP_WIDTH} ${WALKTHROUGH_MAP_HEIGHT}`}
        className="h-full w-full object-cover"
        role="img"
        aria-label="Simplified map showing Hard mode striped Mark painting with red ruled-out Spain, green pick Italy, and solving"
      >
        <defs>
          <pattern
            id="hard-walkthrough-mark-stripes"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="6"
              strokeWidth="1.5"
              className="stroke-[#2a5942]/35 dark:stroke-[#94c5ad]/40"
            />
          </pattern>
        </defs>
        {WALKTHROUGH_COUNTRIES.map((country) => {
          const isTargetWon = showSolved && country.isTarget;
          const isClicked = country.code === 'FR' || country.code === 'GR';
          const isSpainMarked = paintedSpainRed && country.code === 'ES';
          const isItalyMarked = !showSolved && paintedItalyGreen && country.code === 'IT';

          let fillClass = 'fill-[#efe9d8] dark:fill-[#25323e]';
          if (isTargetWon) fillClass = 'fill-[#2a5942] dark:fill-[#34d399]';
          else if (isClicked) fillClass = 'fill-[#e7cf6f] dark:fill-[#d6b94c]';
          else if (isSpainMarked) fillClass = 'fill-[#c77b63] dark:fill-[#b3624c]';
          else if (isItalyMarked) fillClass = 'fill-[#92ad78] dark:fill-[#6f9358]';

          const strokeClass = isTargetWon
            ? 'stroke-[#163325] dark:stroke-[#ecfdf5]'
            : isClicked
              ? 'stroke-[#66501f] dark:stroke-[#f3e199]'
              : 'stroke-[#8a7d65]/45 dark:stroke-[#3e5060]/70';

          const showStripes =
            isMarkActive && !isTargetWon && !isClicked && !isSpainMarked && !isItalyMarked;

          return (
            <g key={`${country.code}-${country.name}`}>
              <path
                d={country.d}
                strokeWidth={isTargetWon ? 1.15 : isClicked ? 0.9 : 0.45}
                className={`${fillClass} ${strokeClass} transition-colors duration-300`}
              />
              {showStripes && (
                <path
                  d={country.d}
                  fill="url(#hard-walkthrough-mark-stripes)"
                  pointerEvents="none"
                />
              )}
            </g>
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

export default function AtlasLinkHardWalkthroughDemo({
  className = '',
  compact = false,
}: AtlasLinkHardWalkthroughDemoProps) {
  const capture = isPrerenderCapture();
  const rootRef = useRef<HTMLElement>(null);
  const stageOuterRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [isVisible, setIsVisible] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(() => (capture ? 14600 : 0));
  const { data: geoJson, error: mapError } = useMapData('/countries_50m.geojson', !capture);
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
    if (capture || isPaused || !isVisible || reducedMotion || (!geoJson && !webglFailed && !mapError)) return;
    const timer = window.setInterval(() => {
      setElapsedMs((prev) => (prev + TICK_MS) % LOOP_MS);
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [capture, isPaused, isVisible, reducedMotion, geoJson, webglFailed, mapError]);

  const allCountryNames = useMemo(() => {
    const eligible = new Set<string>();
    if (geoJson) {
      for (const f of geoJson.features) {
        const props = f.properties ?? {};
        if (String(props.CONTINENT ?? '') === 'Antarctica') continue;
        const sov = typeof props.SOVEREIGNT === 'string' ? props.SOVEREIGNT : '';
        if (sov) eligible.add(normalizeGlobeName(sov));
      }
    }
    return eligible;
  }, [geoJson]);

  const globePhase = elapsedMs < 1200 ? 0 : elapsedMs < 16800 ? 1 : 2;
  const cameraTarget = useMemo(() => getGlobeTargetForTime(elapsedMs), [globePhase]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeStep = getActiveStepIndex(elapsedMs);
  const caption = getCaption(elapsedMs);
  const pointer = reducedMotion
    ? { x: 0, y: 0, visible: false, clicking: false }
    : getPointerState(elapsedMs);

  const isMarkActive = elapsedMs >= 7100 && elapsedMs < 17500;
  const paintedSpainRed = elapsedMs >= 12300;
  const paintedItalyGreen = elapsedMs >= 14400;
  const showSolved = elapsedMs >= 19000;
  const activeNoteColor: MapMarkerColor = elapsedMs >= 13300 ? 'green' : 'red';
  const clicksUsed = showSolved ? 3 : 2;
  const markCount = (paintedSpainRed ? 1 : 0) + (!showSolved && paintedItalyGreen ? 1 : 0);

  const entityMarkings = useMemo<Record<string, MapMarkerColor>>(() => {
    const map: Record<string, MapMarkerColor> = {
      FRANCE: 'yellow',
      GREECE: 'yellow',
    };
    if (paintedSpainRed) map.SPAIN = 'red';
    if (!showSolved && paintedItalyGreen) map.ITALY = 'green';
    return map;
  }, [paintedSpainRed, paintedItalyGreen, showSolved]);

  const emptyAuto = useMemo<Record<string, MapMarkerColor>>(() => ({}), []);

  const demoInteraction = useMemo<MapInteractionState>(
    () => ({
      entityMarkings,
      autoEntityMarkings: emptyAuto,
      showAutoMarkings: false,
      activeMarkerColor: activeNoteColor,
      setActiveMarkerColor: NOOP,
      handleEntityMapClick: NOOP,
      clearMapMarkings: NOOP,
      isGameOver: showSolved,
      isMarkMode: isMarkActive,
    }),
    [entityMarkings, emptyAuto, activeNoteColor, showSolved, isMarkActive],
  );

  const jumpToStep = (index: number) => {
    setElapsedMs(
      isPaused || reducedMotion
        ? HARD_DEMO_STEPS[index].previewMs
        : HARD_DEMO_STEPS[index].startMs + 100,
    );
  };

  const useFallbackMap = capture || webglFailed || mapError;

  return (
    <figure
      ref={rootRef}
      data-testid="atlas-link-hard-walkthrough-demo"
      aria-label="Animated Hard Mode walkthrough showing Mark mode stripes, 4-color manual country painting without using clicks, and solving"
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
            {useFallbackMap ? (
              <SvgFallbackMap
                isMarkActive={isMarkActive}
                paintedSpainRed={paintedSpainRed}
                paintedItalyGreen={paintedItalyGreen}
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

          {/* Mini Top Status Pill */}
          <div className="pointer-events-none absolute left-1/2 top-2.5 z-20 -translate-x-1/2">
            <div className="flex h-7 items-stretch divide-x divide-app-border/20 rounded-sm border border-app-border/30 bg-app-surface/95 text-[9.5px] text-app-text shadow-sm backdrop-blur-md">
              <div className="flex items-stretch">
                <span className="flex items-center bg-[#2a5942] px-2 font-semibold text-white">Daily</span>
                <span className="flex items-center border-l border-app-border/20 px-2 text-app-text-secondary">Endless</span>
              </div>
              <div className="flex items-stretch">
                <span className="flex items-center px-1.5 text-app-text-muted">Easy</span>
                <span className="flex items-center border-l border-app-border/20 px-1.5 text-app-text-muted">Normal</span>
                <span className="flex items-center border-l border-app-border/20 bg-[#a84436]/15 px-1.5 font-semibold text-[#8c3226] dark:bg-[#ea8a7c]/20 dark:text-[#f2a69b]">
                  Hard
                </span>
              </div>
              <div className="flex items-center px-2 font-mono font-semibold">
                {clicksUsed}
                <span className="font-normal text-app-text-muted">/8</span>
              </div>
            </div>
          </div>

          {/* Mini Clue Ribbon */}
          <div className="pointer-events-none absolute left-1/2 top-11 z-20 flex max-w-[512px] -translate-x-1/2 items-center gap-1 overflow-hidden">
            <div className="flex shrink-0 items-center gap-1 rounded-sm border border-app-border/25 bg-app-surface/95 px-2 py-0.5 text-[9px] shadow-sm backdrop-blur-md">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#355c7d] dark:bg-[#86b6de]" />
              <span className="text-app-text-muted">Water</span>
              <span className="font-semibold text-app-text whitespace-nowrap">Mediterranean Sea</span>
            </div>
            <div className="flex shrink-0 items-center gap-1 rounded-sm border border-app-border/25 bg-app-surface/95 px-2 py-0.5 text-[9px] shadow-sm backdrop-blur-md">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#355c7d] dark:bg-[#86b6de]" />
              <span className="text-app-text-muted">Region</span>
              <span className="font-semibold text-app-text whitespace-nowrap">Europe</span>
            </div>
          </div>

          {/* Mini Bottom Dock */}
          <div
            className={`pointer-events-none absolute bottom-3 left-1/2 z-20 w-[348px] -translate-x-1/2 rounded-sm border bg-app-surface/95 shadow-lg backdrop-blur-md ${
              isMarkActive
                ? 'border-[#2a5942]/60 ring-1 ring-[#2a5942]/25 dark:border-[#6ebd92]/60'
                : 'border-app-border/30'
            }`}
          >
            {isMarkActive && (
              <div className="flex items-center justify-between gap-2 border-b border-app-border/15 px-2.5 py-1 text-[9px]">
                <div className="flex items-center gap-1.5">
                  <span className="font-medium text-app-text-muted">Paint:</span>
                  {NOTE_COLORS.map((opt) => (
                    <span
                      key={opt.id}
                      className={`flex h-4 w-4 items-center justify-center rounded-sm border ${
                        activeNoteColor === opt.id
                          ? 'border-app-text bg-app-surface-muted'
                          : 'border-app-border/25'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: opt.swatch }}
                      />
                    </span>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="flex items-center gap-0.5 text-app-text-muted">
                    <Eraser size={9} aria-hidden="true" />
                    <span>Clear</span>
                  </span>
                  <span className="rounded-sm bg-[#2a5942]/15 px-1.5 py-0.5 font-semibold text-[#1f4d36] dark:bg-[#6ebd92]/20 dark:text-[#8be0b0]">
                    Done
                  </span>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 border-b border-app-border/15 px-2.5 py-1 text-[9.5px]">
              <div className="flex min-w-0 items-center gap-1.5">
                <img
                  src={`https://flagcdn.com/w40/${showSolved ? 'it' : 'gr'}.png`}
                  alt=""
                  className="h-2.5 w-4 shrink-0 border border-app-border/20 object-cover"
                />
                <span className="shrink-0 font-semibold text-app-text">
                  {showSolved ? 'Italy' : 'Greece'}
                </span>
                <span className="text-app-text-muted">→</span>
                <span className="truncate text-app-text-secondary">
                  {showSolved ? 'Solved in 3/8 · +800 pts' : 'Water: Mediterranean Sea'}
                </span>
              </div>
              <span className="shrink-0 font-mono text-[8.5px] text-app-text-muted">
                History ({clicksUsed})
              </span>
            </div>

            {!showSolved ? (
              <div className="flex h-7 items-stretch">
                <div
                  className={`flex items-center gap-1 border-r border-app-border/15 px-2 text-[9px] font-semibold ${
                    isMarkActive
                      ? 'bg-[#2a5942]/15 text-[#1f4d36] dark:bg-[#6ebd92]/20 dark:text-[#8be0b0]'
                      : 'text-app-text-muted'
                  }`}
                >
                  <Pencil size={9} aria-hidden="true" />
                  <span>Mark</span>
                  {markCount > 0 && <span className="font-mono font-semibold">{markCount}</span>}
                </div>
                <div className="flex min-w-0 flex-1 items-center gap-1.5 px-2 text-[9.5px] text-app-text-muted">
                  <Search size={10} className="shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {isMarkActive ? 'Paint mode · or search to guess…' : 'Click any country or search…'}
                  </span>
                </div>
                <span className="flex h-7 shrink-0 items-center border-l border-app-border/15 px-2.5 font-mono text-[8.5px] font-semibold uppercase tracking-wider text-app-text-muted">
                  Guess
                </span>
              </div>
            ) : (
              <div className="flex h-7 items-center justify-between px-2.5">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold text-app-text">
                  <Trophy size={11} className="text-[#2a5942] dark:text-[#6ebd92]" aria-hidden="true" />
                  <span>Solved in 3/8 · +800 pts</span>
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
                <span className="absolute -left-3 -top-3 h-6 w-6 rounded-full border-2 border-[#2a5942] bg-[#6ebd92]/35" />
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
          <div role="group" aria-label="Hard mode demo steps" className="flex items-center gap-0.5 sm:gap-1">
            {HARD_DEMO_STEPS.map((step, index) => {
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
              aria-label={isPaused ? 'Play Hard mode animation' : 'Pause Hard mode animation'}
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
