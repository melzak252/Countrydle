import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronUp, Compass, Home, MessageSquare, Minus, Pause, Play, Plus, Send, Target, Trophy, X } from 'lucide-react';
import { useMapData } from '../hooks/useMapData';
import { useDemoHandover } from '../hooks/useDemoHandover';
import { isPrerenderCapture } from '../lib/pageMetadata';
import { getGlobePalette, normalizeGlobeName } from '../lib/globeHelpers';
import type { MapInteractionState } from '../lib/mapMarkings';
import type { MapMarkerColor } from '../stores/gameStore';
import { useThemeStore } from '../stores/themeStore';
import {
  WALKTHROUGH_COUNTRIES,
  WALKTHROUGH_EUROPE_COUNT,
  WALKTHROUGH_MAP_HEIGHT,
  WALKTHROUGH_MAP_WIDTH,
  WALKTHROUGH_TARGET_PIN,
} from './walkthroughMapData';

const WorldGlobeMap = lazy(() => import('./WorldGlobeMap'));

interface GameWalkthroughDemoProps {
  className?: string;
  compact?: boolean;
  /** Stage only: no status header and no caption or step controls. */
  bare?: boolean;
  /** Holds its last frame and reports here instead of looping. */
  onLoopEnd?: () => void;
  /** False while another demo is on screen. */
  active?: boolean;
}

const STAGE_W = 540;
const STAGE_H = 330;
const LOOP_MS = 28000;
const TICK_MS = 50;

const QUESTION_1 = 'Is it in Europe?';
const QUESTION_2 = 'Does it border Germany?';
const GUESS_TEXT = 'Italy';

const GERMANY_NEIGHBOR_KEYS = new Set([
  'FRANCE',
  'POLAND',
  'NETHERLANDS',
  'BELGIUM',
  'LUXEMBOURG',
  'SWITZERLAND',
  'AUSTRIA',
  'CZECHIA',
  'CZECH REPUBLIC',
  'DENMARK',
]);

const GERMANY_NEIGHBOR_CODES = new Set(['FR', 'PL', 'NL', 'BE', 'LU', 'CH', 'AT', 'CZ', 'DK']);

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
  { id: 'ask', shortLabel: 'Ask', caption: '1. Ask a yes/no question', startMs: 1400, previewMs: 5700 },
  { id: 'match', shortLabel: 'Match', caption: '2. Matches turn blue', startMs: 8800, previewMs: 11400 },
  { id: 'no', shortLabel: 'No', caption: '3. Narrow it down', startMs: 12200, previewMs: 16300 },
  { id: 'rule-out', shortLabel: 'Rule out', caption: '4. Ruled-out turn orange', startMs: 17000, previewMs: 19600 },
  { id: 'guess', shortLabel: 'Guess', caption: '5. Switch to Guesses', startMs: 20600, previewMs: 21650 },
  { id: 'solved', shortLabel: 'Solved', caption: '6. Solved!', startMs: 25000, previewMs: 26000 },
];

const NOOP = () => {};

function computeCamera(fx: number, fy: number, scale: number) {
  const tx = Math.min(0, Math.max(STAGE_W - STAGE_W * scale, STAGE_W / 2 - fx * scale));
  const ty = Math.min(0, Math.max(STAGE_H - STAGE_H * scale, STAGE_H / 2 - fy * scale));
  return { tx, ty, scale };
}

function getCameraForTime(ms: number) {
  if (ms < 1400) return computeCamera(270, 165, 1);
  if (ms < 2800) return computeCamera(112, 292, 1.78);
  if (ms < 6400) return computeCamera(136, 286, 1.78);
  if (ms < 8800) return computeCamera(136, 204, 1.66);
  if (ms < 12200) return computeCamera(270, 165, 1);
  if (ms < 14600) return computeCamera(136, 286, 1.78);
  if (ms < 17000) return computeCamera(136, 210, 1.66);
  if (ms < 20600) return computeCamera(270, 165, 1);
  if (ms < 22400) return computeCamera(136, 142, 1.74);
  if (ms < 25000) return computeCamera(136, 286, 1.78);
  return computeCamera(270, 165, 1);
}

function getGlobeTargetForTime(ms: number): { center: [number, number]; zoom: number; duration: number } {
  if (ms < 8800) return { center: [10, 24], zoom: 0.35, duration: 900 };
  if (ms < 17000) return { center: [14, 51], zoom: 2.35, duration: 1000 };
  if (ms < 25000) return { center: [12, 49], zoom: 2.45, duration: 850 };
  return { center: [13, 43], zoom: 2.75, duration: 900 };
}

function getCaption(ms: number): string {
  if (ms < 1400) return 'Overview · Ask, narrow, guess';
  if (ms < 8800) return DEMO_STEPS[0].caption;
  if (ms < 12200) return DEMO_STEPS[1].caption;
  if (ms < 17000) return DEMO_STEPS[2].caption;
  if (ms < 20600) return DEMO_STEPS[3].caption;
  if (ms < 25000) return DEMO_STEPS[4].caption;
  return DEMO_STEPS[5].caption;
}

function getActiveStepIndex(ms: number): number {
  if (ms < 1400) return -1;
  for (let i = DEMO_STEPS.length - 1; i >= 0; i--) {
    if (ms >= DEMO_STEPS[i].startMs) return i;
  }
  return -1;
}

function getPointerState(ms: number): { x: number; y: number; visible: boolean; clicking: boolean } {
  // Expand collapsed Notebook chip, then Q1 typing & send
  if (ms >= 1600 && ms < 6350) {
    if (ms < 1850) return { x: 150, y: 260, visible: true, clicking: false };
    if (ms < 2450) return { x: 82, y: 308, visible: true, clicking: ms >= 2100 && ms < 2450 };
    if (ms < 4350) return { x: 112, y: 294, visible: true, clicking: ms >= 4150 && ms < 4320 };
    if (ms < 5750) return { x: 112, y: 294, visible: true, clicking: false };
    return { x: 224, y: 294, visible: true, clicking: ms >= 6050 && ms < 6280 };
  }
  // Q2 typing & send
  if (ms >= 12350 && ms < 14550) {
    if (ms < 12800) return { x: 112, y: 294, visible: true, clicking: ms >= 12620 && ms < 12760 };
    if (ms < 14050) return { x: 112, y: 294, visible: true, clicking: false };
    return { x: 224, y: 294, visible: true, clicking: ms >= 14250 && ms < 14480 };
  }
  // Animated click onto the Guesses (0/3) tab, then down to input & submit
  if (ms >= 20700 && ms < 24850) {
    if (ms < 21000) return { x: 86, y: 155, visible: true, clicking: false };
    if (ms < 22250) return { x: 126, y: 108, visible: true, clicking: ms >= 21400 && ms < 21750 };
    if (ms < 22900) return { x: 112, y: 294, visible: true, clicking: ms >= 22700 && ms < 22860 };
    if (ms < 24150) return { x: 112, y: 294, visible: true, clicking: false };
    return { x: 224, y: 294, visible: true, clicking: ms >= 24450 && ms < 24720 };
  }
  return { x: 112, y: 294, visible: false, clicking: false };
}

function SvgFallbackMap({
  showEuropeHighlight,
  showNegativeHighlight,
  showSolved,
  waveProgress,
}: {
  showEuropeHighlight: boolean;
  showNegativeHighlight: boolean;
  showSolved: boolean;
  waveProgress: number;
}) {
  return (
    <div className="relative h-full w-full overflow-hidden bg-[#dfe9ee] dark:bg-[#13202a]">
      <svg
        viewBox={`0 0 ${WALKTHROUGH_MAP_WIDTH} ${WALKTHROUGH_MAP_HEIGHT}`}
        className="h-full w-full object-cover"
        role="img"
        aria-label="Simplified world map highlighting Europe, ruled-out neighbors of Germany, and Italy"
      >
        {WALKTHROUGH_COUNTRIES.map((country) => {
          const isTargetWon = showSolved && country.isTarget;
          const isRuledOut = showNegativeHighlight && country.isEurope && GERMANY_NEIGHBOR_CODES.has(country.code);
          const isLitEurope = showEuropeHighlight && country.isEurope && country.waveOrder <= waveProgress;
          const isDimmed = showEuropeHighlight && !country.isEurope;

          let fillClass = 'fill-[#efe9d8] dark:fill-[#25323e]';
          if (isTargetWon) fillClass = 'fill-[#2a5942] dark:fill-[#34d399]';
          else if (isRuledOut) fillClass = 'fill-[#d96b43] dark:fill-[#e07a52]';
          else if (isLitEurope) fillClass = 'fill-[#7793a1] dark:fill-[#6f97ab]';
          else if (isDimmed) fillClass = 'fill-[#d4d2c9] dark:fill-[#1b2630]';

          const strokeClass = isTargetWon
            ? 'stroke-[#163325] dark:stroke-[#ecfdf5]'
            : isRuledOut
              ? 'stroke-[#9c3e20] dark:stroke-[#7c2d12]'
              : isLitEurope
                ? 'stroke-[#455f6c] dark:stroke-[#38525f]'
                : 'stroke-[#9e9784] dark:stroke-[#3a4a58]';

          return (
            <path
              key={`${country.code}-${country.name}`}
              d={country.d}
              strokeWidth={isTargetWon ? 0.9 : 0.45}
              strokeLinejoin="round"
              className={`${fillClass} ${strokeClass} transition-colors duration-300`}
            />
          );
        })}

        {showSolved && (
          <g>
            <circle
              cx={WALKTHROUGH_TARGET_PIN.x}
              cy={WALKTHROUGH_TARGET_PIN.y}
              r={8}
              className="fill-none stroke-[#2a5942] opacity-60 dark:stroke-[#34d399]"
              strokeWidth={1.2}
            />
            <circle
              cx={WALKTHROUGH_TARGET_PIN.x}
              cy={WALKTHROUGH_TARGET_PIN.y}
              r={2.8}
              className="fill-[#2a5942] stroke-white dark:fill-[#34d399] dark:stroke-[#0f1419]"
              strokeWidth={0.9}
            />
          </g>
        )}
      </svg>
    </div>
  );
}

export default function GameWalkthroughDemo({ className = '', compact = false, bare = false, onLoopEnd, active = true }: GameWalkthroughDemoProps) {
  const capture = isPrerenderCapture();
  const rootRef = useRef<HTMLElement>(null);
  const stageOuterRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [isVisible, setIsVisible] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(() => (capture ? 19600 : 0));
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
    const timer = window.setInterval(() => {
      setElapsedMs((prev) => (onLoopEnd ? Math.min(prev + TICK_MS, LOOP_MS - 1) : (prev + TICK_MS) % LOOP_MS));
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [capture, isPaused, isVisible, reducedMotion, geoJson, webglFailed, mapError, active, onLoopEnd]);

  const { allCountryNames, europeAutoMarkings, afterNegativeAutoMarkings } = useMemo(() => {
    const eligible = new Set<string>();
    const europe: Record<string, MapMarkerColor> = {};
    const afterNeg: Record<string, MapMarkerColor> = {};
    if (geoJson) {
      for (const f of geoJson.features) {
        const props = f.properties ?? {};
        const cont = String(props.CONTINENT ?? '');
        if (cont === 'Antarctica') continue;
        const sov = typeof props.SOVEREIGNT === 'string' ? props.SOVEREIGNT : '';
        if (!sov) continue;
        const key = normalizeGlobeName(sov);
        eligible.add(key);
        if (cont === 'Europe' && key !== 'RUSSIA') {
          europe[key] = 'blue';
          afterNeg[key] = GERMANY_NEIGHBOR_KEYS.has(key) ? 'orange' : 'blue';
        }
      }
    }
    return {
      allCountryNames: eligible,
      europeAutoMarkings: europe,
      afterNegativeAutoMarkings: afterNeg,
    };
  }, [geoJson]);

  const cam = useMemo(() => (reducedMotion ? computeCamera(270, 165, 1) : getCameraForTime(elapsedMs)), [elapsedMs, reducedMotion]);
  const globePhase = elapsedMs < 8800 ? 0 : elapsedMs < 17000 ? 1 : elapsedMs < 25000 ? 2 : 3;
  const cameraTarget = useMemo(() => getGlobeTargetForTime(elapsedMs), [globePhase]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeStep = getActiveStepIndex(elapsedMs);
  const caption = getCaption(elapsedMs);
  const pointer = reducedMotion ? { x: 0, y: 0, visible: false, clicking: false } : getPointerState(elapsedMs);

  const isGuessTab = elapsedMs >= 21600;
  const isHoveringGuessTab = elapsedMs >= 21150 && elapsedMs < 21750;
  const isHoveringNotebookChip = elapsedMs >= 1850 && elapsedMs < 2350;
  const isNotebookCollapsed =
    elapsedMs < 2350 || (elapsedMs >= 8800 && elapsedMs < 12200) || (elapsedMs >= 17000 && elapsedMs < 20600);

  const typedQ1 =
    elapsedMs < 4400 || elapsedMs >= 6400 ? 0 : Math.min(QUESTION_1.length, Math.floor((elapsedMs - 4400) / 80));
  const typedQ2 =
    elapsedMs < 12850 || elapsedMs >= 14600 ? 0 : Math.min(QUESTION_2.length, Math.floor((elapsedMs - 12850) / 56));
  const typedGuess =
    elapsedMs < 22950 || elapsedMs >= 24850 ? 0 : Math.min(GUESS_TEXT.length, Math.floor((elapsedMs - 22950) / 115));

  const composerText = isGuessTab
    ? GUESS_TEXT.slice(0, typedGuess)
    : elapsedMs >= 12200
      ? QUESTION_2.slice(0, typedQ2)
      : QUESTION_1.slice(0, typedQ1);

  const showInputCaret =
    !reducedMotion &&
    ((elapsedMs >= 4250 && elapsedMs < 6100) ||
      (elapsedMs >= 12700 && elapsedMs < 14300) ||
      (elapsedMs >= 22800 && elapsedMs < 24500));

  const showQ1Bubble = elapsedMs >= 6400;
  const showQ1Thinking = elapsedMs >= 6450 && elapsedMs < 7500;
  const showQ1Answer = elapsedMs >= 7500;

  const showQ2Bubble = elapsedMs >= 14600;
  const showQ2Thinking = elapsedMs >= 14650 && elapsedMs < 15700;
  const showQ2Answer = elapsedMs >= 15700;

  const showEuropeHighlight = elapsedMs >= 8800;
  const showNegativeHighlight = elapsedMs >= 17000;
  const showEuropeBadge = elapsedMs >= 9000 && elapsedMs < 12200;
  const showRuledOutBadge = elapsedMs >= 17200 && elapsedMs < 20600;
  const showGuessDropdown = isGuessTab && typedGuess >= 1 && elapsedMs < 24550;
  const showSolved = elapsedMs >= 25000;

  const askedQ = showQ2Bubble ? 2 : showQ1Bubble ? 1 : 0;
  const remainingQ = 10 - askedQ;
  const madeG = showSolved ? 1 : 0;
  const remainingG = 3 - madeG;

  const waveProgress = showEuropeHighlight
    ? Math.min(WALKTHROUGH_EUROPE_COUNT, ((elapsedMs - 9000) / 2100) * WALKTHROUGH_EUROPE_COUNT)
    : -1;

  const emptyAuto = useMemo<Record<string, MapMarkerColor>>(() => ({}), []);
  const emptyManual = useMemo<Record<string, MapMarkerColor>>(() => ({}), []);

  const demoInteraction = useMemo<MapInteractionState>(
    () => ({
      entityMarkings: emptyManual,
      autoEntityMarkings: showNegativeHighlight
        ? afterNegativeAutoMarkings
        : showEuropeHighlight
          ? europeAutoMarkings
          : emptyAuto,
      showAutoMarkings: true,
      activeMarkerColor: 'blue',
      setActiveMarkerColor: NOOP,
      handleEntityMapClick: NOOP,
      clearMapMarkings: NOOP,
      isGameOver: showSolved,
    }),
    [emptyManual, emptyAuto, europeAutoMarkings, afterNegativeAutoMarkings, showEuropeHighlight, showNegativeHighlight, showSolved],
  );

  const jumpToStep = (index: number) => {
    setElapsedMs(isPaused || reducedMotion ? DEMO_STEPS[index].previewMs : DEMO_STEPS[index].startMs + 100);
  };

  const useFallbackMap = capture || webglFailed || mapError;

  return (
    <figure
      ref={rootRef}
      data-testid="game-walkthrough-demo"
      aria-label="Animated gameplay walkthrough showing the real Countrydle 3D globe and game interface"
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
          className="absolute left-0 top-0 overflow-hidden bg-app-canvas text-app-text"
        >
          {/* Smooth camera wrapper over the real globe + real floating GamePage UI */}
          <div
            style={{
              width: STAGE_W,
              height: STAGE_H,
              transformOrigin: '0 0',
              transform: `translate(${cam.tx}px, ${cam.ty}px) scale(${cam.scale})`,
              transition: reducedMotion ? 'none' : 'transform 780ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            className="relative h-full w-full"
          >
            {/* Map / Real 3D Globe background */}
            <div className="pointer-events-none absolute inset-0">
              {useFallbackMap ? (
                <SvgFallbackMap
                  showEuropeHighlight={showEuropeHighlight}
                  showNegativeHighlight={showNegativeHighlight}
                  showSolved={showSolved}
                  waveProgress={waveProgress}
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

            {/* Real GamePage Floating UI Layer */}
            <div className="pointer-events-none absolute inset-0 z-20">
              {/* Top-left MapToolbar replica */}
              <div className="absolute left-2.5 top-2.5 flex flex-col gap-1">
                <div className="flex flex-col overflow-hidden rounded-sm border border-[var(--map-control-border,rgba(133,126,104,0.45))] bg-[var(--map-control-bg,rgba(250,248,240,0.92))] text-[var(--map-control-strong-ink,#262b24)] shadow-sm">
                  <span className="flex h-[18px] w-[18px] items-center justify-center border-b border-app-border/25 text-[6.5px] font-bold">
                    2D
                  </span>
                  <span className="flex h-[17px] w-[18px] items-center justify-center border-b border-app-border/25">
                    <Plus size={9} aria-hidden="true" />
                  </span>
                  <span className="flex h-[17px] w-[18px] items-center justify-center border-b border-app-border/25">
                    <Minus size={9} aria-hidden="true" />
                  </span>
                  <span className="flex h-[17px] w-[18px] items-center justify-center border-b border-app-border/25">
                    <Home size={8} aria-hidden="true" />
                  </span>
                  <span className="flex h-[17px] w-[18px] items-center justify-center">
                    <Compass size={8} aria-hidden="true" />
                  </span>
                </div>
              </div>

              {/* Top-center real game-status-bar HUD pill */}
              {!bare && (
                <div className="absolute left-1/2 top-2.5 flex -translate-x-1/2 items-stretch divide-x divide-app-border/30 overflow-hidden rounded-sm border border-app-border/45 bg-app-surface-raised text-[8.5px] shadow-md">
                  <div className="flex items-center gap-1 px-2 py-1 tabular-nums">
                    <span className="text-app-text-muted">Q:</span>
                    <span className="font-semibold text-app-text">
                      {remainingQ}
                      <span className="text-[7px] text-app-text-muted">/10</span>
                    </span>
                  </div>
                  <div className="flex items-center gap-1 px-2 py-1 tabular-nums">
                    <span className="text-app-text-muted">G:</span>
                    <span className="font-semibold text-app-accent">
                      {remainingG}
                      <span className="text-[7px] text-app-text-muted">/3</span>
                    </span>
                  </div>
                  <div className="flex items-center px-1.5 py-1 text-app-text-secondary">
                    <span>?</span>
                  </div>
                  {showSolved && (
                    <div className="flex items-center gap-1 bg-app-accent/15 px-2 py-1 font-semibold text-app-accent">
                      <Trophy size={8} aria-hidden="true" />
                      <span>Result</span>
                    </div>
                  )}
                </div>
              )}

              {/* Bottom-left real Deduction Notebook (collapsed during globe waves) */}
              {isNotebookCollapsed ? (
                <div
                  className={`absolute bottom-2.5 left-2.5 flex items-center gap-1.5 rounded-sm border bg-app-surface-raised px-2.5 py-1.5 text-[8px] shadow-md transition-all duration-150 ${
                    isHoveringNotebookChip
                      ? 'border-app-accent ring-1 ring-app-accent/45'
                      : 'border-app-border/45'
                  }`}
                >
                  <MessageSquare size={9} className="text-app-accent" aria-hidden="true" />
                  <span className="font-medium text-app-text">Notebook</span>
                  <span className="font-semibold tabular-nums text-app-text">Q: {askedQ}/10</span>
                  <span className="text-app-text-muted">·</span>
                  <span className="font-semibold tabular-nums text-app-accent">G: {madeG}/3</span>
                  <ChevronUp size={9} className="text-app-text-muted" aria-hidden="true" />
                </div>
              ) : (
                <div className="absolute bottom-2.5 left-2.5 flex h-[226px] w-[244px] flex-col overflow-hidden rounded-sm border border-app-border/50 bg-app-surface shadow-lg">
                  {/* Notebook Tabbed Header */}
                  <div className="flex shrink-0 items-center justify-between border-b border-app-border/25 bg-app-surface-raised px-2 py-1.5">
                    <div className="flex items-center gap-1">
                      <span
                        className={`flex items-center gap-1 rounded-sm px-1.5 py-1 text-[7.5px] transition-colors ${
                          !isGuessTab
                            ? 'bg-app-surface-muted font-semibold text-app-text'
                            : 'text-app-text-secondary'
                        }`}
                      >
                        <MessageSquare size={8} className={!isGuessTab ? 'text-app-accent' : ''} aria-hidden="true" />
                        <span>Questions</span>
                        <span className="text-[7px] tabular-nums text-app-text-muted">({askedQ}/10)</span>
                      </span>
                      <span
                        className={`flex items-center gap-1 rounded-sm border px-1.5 py-1 text-[7.5px] transition-all duration-150 ${
                          isGuessTab
                            ? 'border-app-accent/35 bg-app-surface-muted font-semibold text-app-text'
                            : isHoveringGuessTab
                              ? 'border-app-accent/60 bg-app-surface-muted/80 font-medium text-app-text ring-1 ring-app-accent/40'
                              : 'border-transparent text-app-text-secondary'
                        }`}
                      >
                        <Target size={8} className={isGuessTab || isHoveringGuessTab ? 'text-app-accent' : ''} aria-hidden="true" />
                        <span>Guesses</span>
                        <span className="text-[7px] tabular-nums text-app-text-muted">({madeG}/3)</span>
                      </span>
                    </div>
                    <span className="rounded-sm border border-app-border/35 bg-app-surface px-1.5 py-0.5 text-[6.5px] font-medium text-app-text-secondary">
                      Map
                    </span>
                  </div>

                  {/* Notebook body: Questions tab vs Guesses tab */}
                  {!isGuessTab ? (
                    <div className={`flex min-h-0 flex-1 flex-col gap-2 overflow-hidden p-2 ${showQ1Bubble ? 'justify-end' : 'justify-center'}`}>
                      {!showQ1Bubble && (
                        <div className="my-auto flex flex-col items-center text-center">
                          <div className="mb-1.5 flex h-7 w-7 items-center justify-center rounded-sm border border-app-accent/25 bg-app-accent/10 text-app-accent">
                            <MessageSquare size={12} aria-hidden="true" />
                          </div>
                          <p className="text-[9px] font-semibold text-app-text">Every question is a clue</p>
                          <p className="mt-0.5 max-w-[165px] text-[7px] leading-snug text-app-text-secondary">
                            Ask a yes-or-no question below to narrow it down.
                          </p>
                        </div>
                      )}

                      {showQ1Bubble && (
                        <div className="space-y-1">
                          <div className="flex flex-col items-end">
                            <span className="mb-0.5 px-0.5 text-[6px] font-medium text-app-text-secondary">You · 1</span>
                            <div className="rounded-sm border border-app-accent/25 bg-app-accent/10 px-2 py-1 text-[8px] text-app-text shadow-sm">
                              {QUESTION_1}
                            </div>
                          </div>
                          {showQ1Thinking && (
                            <div className="flex flex-col items-start">
                              <span className="mb-0.5 flex items-center gap-1 px-0.5 text-[6px] font-medium text-app-text-secondary">
                                <Compass size={7} className="animate-spin-slow text-app-accent" aria-hidden="true" />
                                <span>Countrydle is thinking...</span>
                              </span>
                              <div className="flex w-fit items-center gap-1 rounded-sm border border-app-border/20 bg-app-surface-muted px-2 py-1.5 shadow-inner">
                                <span className="h-1 w-1 rounded-full bg-app-accent animate-typing-dot-1" />
                                <span className="h-1 w-1 rounded-full bg-app-accent animate-typing-dot-2" />
                                <span className="h-1 w-1 rounded-full bg-app-accent animate-typing-dot-3" />
                              </div>
                            </div>
                          )}
                          {showQ1Answer && (
                            <div className="flex flex-col items-start">
                              <span className="mb-0.5 flex items-center gap-1 px-0.5 text-[6px] font-medium text-app-text-secondary">
                                <Compass size={7} className="text-app-accent" aria-hidden="true" />
                                <span>Countrydle</span>
                              </span>
                              <div className="inline-flex w-fit max-w-[96%] items-center gap-1 rounded-sm border border-emerald-700/25 bg-emerald-50 px-2 py-1 text-[7.5px] font-semibold leading-tight text-emerald-900 shadow-sm dark:border-emerald-700/50 dark:bg-emerald-950/60 dark:text-emerald-200">
                                <Check size={8} strokeWidth={2.5} aria-hidden="true" />
                                <span>Yes, it is located in Europe.</span>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {showQ2Bubble && (
                        <div className="space-y-1">
                          <div className="flex flex-col items-end">
                            <span className="mb-0.5 px-0.5 text-[6px] font-medium text-app-text-secondary">You · 2</span>
                            <div className="rounded-sm border border-app-accent/25 bg-app-accent/10 px-2 py-1 text-[8px] text-app-text shadow-sm">
                              {QUESTION_2}
                            </div>
                          </div>
                          {showQ2Thinking && (
                            <div className="flex flex-col items-start">
                              <span className="mb-0.5 flex items-center gap-1 px-0.5 text-[6px] font-medium text-app-text-secondary">
                                <Compass size={7} className="animate-spin-slow text-app-accent" aria-hidden="true" />
                                <span>Countrydle is thinking...</span>
                              </span>
                              <div className="flex w-fit items-center gap-1 rounded-sm border border-app-border/20 bg-app-surface-muted px-2 py-1.5 shadow-inner">
                                <span className="h-1 w-1 rounded-full bg-app-accent animate-typing-dot-1" />
                                <span className="h-1 w-1 rounded-full bg-app-accent animate-typing-dot-2" />
                                <span className="h-1 w-1 rounded-full bg-app-accent animate-typing-dot-3" />
                              </div>
                            </div>
                          )}
                          {showQ2Answer && (
                            <div className="flex flex-col items-start">
                              <span className="mb-0.5 flex items-center gap-1 px-0.5 text-[6px] font-medium text-app-text-secondary">
                                <Compass size={7} className="text-app-accent" aria-hidden="true" />
                                <span>Countrydle</span>
                              </span>
                              <div className="inline-flex w-fit max-w-[96%] items-center gap-1 rounded-sm border border-rose-700/25 bg-rose-50 px-2 py-1 text-[7.5px] font-semibold leading-tight text-rose-900 shadow-sm dark:border-rose-700/50 dark:bg-rose-950/60 dark:text-rose-200">
                                <X size={8} strokeWidth={2.5} aria-hidden="true" />
                                <span>No, it does not border Germany.</span>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden p-2.5">
                      {!showSolved ? (
                        <div className="my-auto flex flex-col items-center text-center">
                          <div className="mb-1.5 flex h-7 w-7 items-center justify-center rounded-sm border border-app-accent/25 bg-app-accent/10 text-app-accent">
                            <Target size={12} aria-hidden="true" />
                          </div>
                          <p className="text-[9px] font-semibold text-app-text">Ready to guess?</p>
                          <p className="mt-0.5 text-[7px] text-app-text-secondary">3 guesses remaining</p>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center justify-between rounded-sm border border-emerald-700/35 bg-emerald-50 px-2 py-1.5 text-[8.5px] font-semibold text-emerald-900 dark:border-emerald-600/45 dark:bg-emerald-950/60 dark:text-emerald-200">
                            <span className="flex items-center gap-1">
                              <Check size={9} strokeWidth={3} aria-hidden="true" />
                              <span>Italy</span>
                            </span>
                            <span className="text-[7px] font-medium">Correct!</span>
                          </div>
                          <div className="mt-auto rounded-sm border border-app-accent/50 bg-app-accent/10 p-2">
                            <div className="flex items-center justify-between gap-1">
                              <span className="flex items-center gap-1 font-serif text-[10px] font-bold text-app-accent">
                                <Trophy size={10} aria-hidden="true" />
                                <span>Solved!</span>
                              </span>
                              <span className="text-[7.5px] font-semibold tabular-nums text-app-accent">910 pts</span>
                            </div>
                            <p className="mt-0.5 text-[7px] text-app-text-secondary">2 questions · 1 guess</p>
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {/* Bottom GameActionComposer */}
                  <div className="relative shrink-0 border-t border-app-border/30 bg-app-surface-raised p-2">
                    {showGuessDropdown && (
                      <div className="absolute bottom-[calc(100%-2px)] left-2 right-2 z-30 rounded-sm border border-app-accent/60 bg-app-surface-raised px-2 py-1 shadow-md">
                        <div className="flex items-center justify-between text-[8.5px] font-semibold text-app-text">
                          <span>Italy</span>
                          <span className="text-[7px] text-app-accent">Select</span>
                        </div>
                      </div>
                    )}
                    <div className="flex items-center gap-1.5">
                      <div className="flex h-[24px] min-w-0 flex-1 items-center overflow-hidden rounded-sm border border-app-border/50 bg-app-canvas px-1.5 text-[8.5px] text-app-text">
                        {composerText ? (
                          <span className="truncate">{composerText}</span>
                        ) : (
                          <span className="truncate text-app-text-muted">
                            {isGuessTab ? 'Type a country…' : 'Ask a question…'}
                          </span>
                        )}
                        {showInputCaret && (
                          <span className="ml-[1px] inline-block h-[11px] w-[1px] shrink-0 bg-app-accent" />
                        )}
                      </div>
                      <span
                        className={`flex h-[24px] w-[26px] shrink-0 items-center justify-center rounded-sm bg-app-accent text-app-canvas transition-transform duration-150 ${
                          pointer.clicking && pointer.x > 200 ? 'scale-90' : 'scale-100'
                        }`}
                      >
                        <Send size={10} aria-hidden="true" />
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Virtual Pointer */}
            {pointer.visible && (
              <div
                style={{
                  transform: `translate(${pointer.x}px, ${pointer.y}px)`,
                  transition: 'transform 420ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
                className="pointer-events-none absolute left-0 top-0 z-40"
              >
                {pointer.clicking && (
                  <span className="absolute -left-2.5 -top-2.5 h-5 w-5 rounded-full border border-app-accent bg-app-accent/25" />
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

        {/* Un-clipped floating status badges */}
        {showEuropeBadge && (
          <div className="pointer-events-none absolute right-2.5 top-2.5 z-30 flex items-center gap-1.5 rounded-sm border border-[#455f6c]/45 bg-app-surface px-2 py-1 text-[10px] font-semibold text-[#35515e] shadow-sm dark:border-[#6f97ab]/45 dark:text-[#b2cedc]">
            <span className="h-2 w-2 rounded-[1px] bg-[#7793a1]" />
            <span>Europe matched</span>
          </div>
        )}
        {showRuledOutBadge && (
          <div className="pointer-events-none absolute right-2.5 top-2.5 z-30 flex items-center gap-1.5 rounded-sm border border-[#9c3e20]/45 bg-app-surface px-2 py-1 text-[10px] font-semibold text-[#9c3e20] shadow-sm dark:border-[#d96b43]/50 dark:text-[#f5b093]">
            <span className="h-2 w-2 rounded-[1px] bg-[#d96b43]" />
            <span>9 ruled out</span>
          </div>
        )}
        {showSolved && (
          <div className="pointer-events-none absolute right-2.5 top-2.5 z-30 flex items-center gap-1 rounded-sm border border-app-accent/55 bg-app-surface px-2 py-0.5 text-[10px] font-semibold text-app-accent shadow-sm">
            <Check size={10} strokeWidth={3} aria-hidden="true" />
            <span>Italy</span>
          </div>
        )}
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
