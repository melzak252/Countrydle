import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import type { FeatureCollection } from 'geojson';
import { Check, ChevronUp, Compass, Home, MessageSquare, Minus, Pause, Play, Plus, Send, Target, Trophy } from 'lucide-react';
import { isPrerenderCapture } from '../lib/pageMetadata';
import { normalizeGlobeName } from '../lib/globeHelpers';
import type { MapInteractionState } from '../lib/mapMarkings';
import type { MapMarkerColor } from '../stores/gameStore';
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
}

const STAGE_W = 540;
const STAGE_H = 330;
const LOOP_MS = 17000;
const TICK_MS = 50;

const QUESTION_TEXT = 'Is it in Europe?';
const GUESS_TEXT = 'Italy';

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
  { id: 'ask', shortLabel: 'Ask', caption: '1. Ask a yes/no question', startMs: 2000, previewMs: 4100 },
  { id: 'answer', shortLabel: 'Answer', caption: '2. Get a verified answer', startMs: 5000, previewMs: 6550 },
  { id: 'map', shortLabel: 'Map', caption: '3. Watch the globe update', startMs: 7400, previewMs: 10200 },
  { id: 'guess', shortLabel: 'Guess', caption: '4. Guess the country', startMs: 11400, previewMs: 12900 },
  { id: 'solved', shortLabel: 'Solved', caption: '5. Solved!', startMs: 14000, previewMs: 14800 },
];

const NOOP = () => {};

function computeCamera(fx: number, fy: number, scale: number) {
  const tx = Math.min(0, Math.max(STAGE_W - STAGE_W * scale, STAGE_W / 2 - fx * scale));
  const ty = Math.min(0, Math.max(STAGE_H - STAGE_H * scale, STAGE_H / 2 - fy * scale));
  return { tx, ty, scale };
}

function getCameraForTime(ms: number) {
  if (ms < 2000) return computeCamera(270, 165, 1);
  if (ms < 5000) return computeCamera(136, 286, 1.78);
  if (ms < 7400) return computeCamera(136, 198, 1.66);
  if (ms < 11400) return computeCamera(270, 165, 1);
  if (ms < 14000) return computeCamera(136, 260, 1.72);
  return computeCamera(270, 165, 1);
}

function getGlobeTargetForTime(ms: number): { center: [number, number]; zoom: number; duration: number } {
  if (ms < 7400) return { center: [10, 24], zoom: 0.35, duration: 900 };
  if (ms < 11400) return { center: [14, 51], zoom: 2.35, duration: 1000 };
  if (ms < 14000) return { center: [14, 50], zoom: 2.35, duration: 600 };
  return { center: [13, 43], zoom: 2.75, duration: 900 };
}

function getCaption(ms: number): string {
  if (ms < 2000) return 'Overview · Real Countrydle globe & UI';
  if (ms < 5000) return DEMO_STEPS[0].caption;
  if (ms < 7400) return DEMO_STEPS[1].caption;
  if (ms < 11400) return DEMO_STEPS[2].caption;
  if (ms < 14000) return DEMO_STEPS[3].caption;
  return DEMO_STEPS[4].caption;
}

function getActiveStepIndex(ms: number): number {
  if (ms < 2000) return -1;
  for (let i = DEMO_STEPS.length - 1; i >= 0; i--) {
    if (ms >= DEMO_STEPS[i].startMs) return i;
  }
  return -1;
}

function getPointerState(ms: number): { x: number; y: number; visible: boolean; clicking: boolean } {
  if (ms >= 2200 && ms < 4900) {
    if (ms < 2750) return { x: 112, y: 294, visible: true, clicking: ms >= 2560 && ms < 2720 };
    if (ms < 4250) return { x: 112, y: 294, visible: true, clicking: false };
    return { x: 224, y: 294, visible: true, clicking: ms >= 4500 && ms < 4720 };
  }
  if (ms >= 11550 && ms < 13900) {
    if (ms < 12100) return { x: 118, y: 110, visible: true, clicking: ms >= 11820 && ms < 12020 };
    if (ms < 13100) return { x: 112, y: 294, visible: true, clicking: false };
    return { x: 224, y: 294, visible: true, clicking: ms >= 13450 && ms < 13680 };
  }
  return { x: 112, y: 294, visible: false, clicking: false };
}

function SvgFallbackMap({
  showMapHighlight,
  showSolved,
  waveProgress,
}: {
  showMapHighlight: boolean;
  showSolved: boolean;
  waveProgress: number;
}) {
  return (
    <div className="relative h-full w-full overflow-hidden bg-[#dfe9ee] dark:bg-[#13202a]">
      <svg
        viewBox={`0 0 ${WALKTHROUGH_MAP_WIDTH} ${WALKTHROUGH_MAP_HEIGHT}`}
        className="h-full w-full object-cover"
        role="img"
        aria-label="Simplified world map highlighting Europe and Italy"
      >
        {WALKTHROUGH_COUNTRIES.map((country) => {
          const isLitEurope = showMapHighlight && country.isEurope && country.waveOrder <= waveProgress;
          const isTargetWon = showSolved && country.isTarget;
          const isDimmed = showMapHighlight && !country.isEurope;

          let fillClass = 'fill-[#efe9d8] dark:fill-[#25323e]';
          if (isTargetWon) fillClass = 'fill-[#2a5942] dark:fill-[#34d399]';
          else if (isLitEurope) fillClass = 'fill-[#3b82f6] dark:fill-[#60a5fa]';
          else if (isDimmed) fillClass = 'fill-[#d4d2c9] dark:fill-[#1b2630]';

          const strokeClass = isTargetWon
            ? 'stroke-[#163325] dark:stroke-[#ecfdf5]'
            : isLitEurope
              ? 'stroke-[#1d4ed8] dark:stroke-[#1e3a8a]'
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

export default function GameWalkthroughDemo({ className = '', compact = false }: GameWalkthroughDemoProps) {
  const capture = isPrerenderCapture();
  const rootRef = useRef<HTMLElement>(null);
  const stageOuterRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [isVisible, setIsVisible] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(() => (capture ? 10200 : 0));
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

  const { allCountryNames, europeAutoMarkings } = useMemo(() => {
    const eligible = new Set<string>();
    const europe: Record<string, MapMarkerColor> = {};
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
        }
      }
    }
    return { allCountryNames: eligible, europeAutoMarkings: europe };
  }, [geoJson]);

  const cam = useMemo(() => (reducedMotion ? computeCamera(270, 165, 1) : getCameraForTime(elapsedMs)), [elapsedMs, reducedMotion]);
  const globePhase = elapsedMs < 7400 ? 0 : elapsedMs < 11400 ? 1 : elapsedMs < 14000 ? 2 : 3;
  const cameraTarget = useMemo(() => getGlobeTargetForTime(elapsedMs), [globePhase]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeStep = getActiveStepIndex(elapsedMs);
  const caption = getCaption(elapsedMs);
  const pointer = reducedMotion ? { x: 0, y: 0, visible: false, clicking: false } : getPointerState(elapsedMs);

  const isGuessTab = elapsedMs >= 11900;
  const isNotebookCollapsed = elapsedMs >= 7400 && elapsedMs < 11400;
  const typedQuestionCount =
    elapsedMs < 2800 ? 0 : elapsedMs >= 4800 ? 0 : Math.min(QUESTION_TEXT.length, Math.floor((elapsedMs - 2800) / 88));
  const typedGuessCount =
    elapsedMs < 12150 ? 0 : elapsedMs >= 13750 ? 0 : Math.min(GUESS_TEXT.length, Math.floor((elapsedMs - 12150) / 115));

  const composerText = isGuessTab
    ? GUESS_TEXT.slice(0, typedGuessCount)
    : QUESTION_TEXT.slice(0, typedQuestionCount);
  const showInputCaret =
    !reducedMotion &&
    ((elapsedMs >= 2650 && elapsedMs < 4600) || (elapsedMs >= 12050 && elapsedMs < 13500));

  const showQuestionBubble = elapsedMs >= 4800;
  const showThinkingBubble = elapsedMs >= 4950 && elapsedMs < 6200;
  const showYesAnswer = elapsedMs >= 6200;
  const showMapHighlight = elapsedMs >= 7400;
  const showEuropeBadge = elapsedMs >= 7600 && elapsedMs < 11400;
  const showGuessDropdown = isGuessTab && typedGuessCount >= 1 && elapsedMs < 13550;
  const showSolved = elapsedMs >= 14000;

  const remainingQ = showQuestionBubble ? 9 : 10;
  const askedQ = showQuestionBubble ? 1 : 0;
  const remainingG = showSolved ? 2 : 3;
  const madeG = showSolved ? 1 : 0;

  const waveProgress = showMapHighlight
    ? Math.min(WALKTHROUGH_EUROPE_COUNT, ((elapsedMs - 7600) / 2200) * WALKTHROUGH_EUROPE_COUNT)
    : -1;

  const emptyAuto = useMemo<Record<string, MapMarkerColor>>(() => ({}), []);
  const emptyManual = useMemo<Record<string, MapMarkerColor>>(() => ({}), []);

  const demoInteraction = useMemo<MapInteractionState>(
    () => ({
      entityMarkings: emptyManual,
      autoEntityMarkings: showMapHighlight ? europeAutoMarkings : emptyAuto,
      showAutoMarkings: true,
      activeMarkerColor: 'blue',
      setActiveMarkerColor: NOOP,
      handleEntityMapClick: NOOP,
      clearMapMarkings: NOOP,
      isGameOver: showSolved,
    }),
    [emptyManual, emptyAuto, europeAutoMarkings, showMapHighlight, showSolved],
  );

  const jumpToStep = (index: number) => {
    setElapsedMs(isPaused || reducedMotion ? DEMO_STEPS[index].previewMs : DEMO_STEPS[index].startMs + 100);
  };

  const useLiveGlobe = !capture && !webglFailed && Boolean(geoJson);

  return (
    <figure
      ref={rootRef}
      data-testid="game-walkthrough-demo"
      aria-label="Animated gameplay walkthrough showing the real Countrydle 3D globe and game interface"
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
              {useLiveGlobe && geoJson ? (
                <Suspense
                  fallback={
                    <SvgFallbackMap
                      showMapHighlight={showMapHighlight}
                      showSolved={showSolved}
                      waveProgress={waveProgress}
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
                  showMapHighlight={showMapHighlight}
                  showSolved={showSolved}
                  waveProgress={waveProgress}
                />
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

              {/* Bottom-left real Deduction Notebook (collapsed during globe wave) */}
              {isNotebookCollapsed ? (
                <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1.5 rounded-sm border border-app-border/45 bg-app-surface-raised px-2.5 py-1.5 text-[8px] shadow-md">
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
                        className={`flex items-center gap-1 rounded-sm px-1.5 py-1 text-[7.5px] ${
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
                        className={`flex items-center gap-1 rounded-sm px-1.5 py-1 text-[7.5px] ${
                          isGuessTab
                            ? 'bg-app-surface-muted font-semibold text-app-text'
                            : 'text-app-text-secondary'
                        }`}
                      >
                        <Target size={8} className={isGuessTab ? 'text-app-accent' : ''} aria-hidden="true" />
                        <span>Guesses</span>
                        <span className="text-[7px] tabular-nums text-app-text-muted">({madeG}/3)</span>
                      </span>
                    </div>
                    <span className="rounded-sm border border-app-border/35 bg-app-surface px-1.5 py-0.5 text-[6.5px] font-medium text-app-text-secondary">
                      Map
                    </span>
                  </div>

                  {/* Notebook body */}
                  <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden p-2.5">
                    {!showQuestionBubble && (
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

                    {showQuestionBubble && (
                      <div className="flex flex-col items-end">
                        <span className="mb-0.5 text-[6.5px] font-medium text-app-text-muted">You</span>
                        <div className="rounded-sm border border-app-accent/30 bg-app-accent/10 px-2 py-1 text-[8.5px] font-medium text-app-text shadow-sm">
                          {QUESTION_TEXT}
                        </div>
                      </div>
                    )}

                    {showThinkingBubble && (
                      <div className="flex flex-col items-start">
                        <span className="mb-0.5 flex items-center gap-0.5 text-[6.5px] font-medium text-app-text-muted">
                          <Compass size={7} className="text-app-accent" aria-hidden="true" />
                          <span>Countrydle</span>
                        </span>
                        <div className="flex items-center gap-1 rounded-sm border border-app-border/45 bg-app-surface-raised px-2 py-1.5 shadow-sm">
                          <span className="h-1.5 w-1.5 rounded-full bg-app-accent animate-typing-dot-1" />
                          <span className="h-1.5 w-1.5 rounded-full bg-app-accent animate-typing-dot-2" />
                          <span className="h-1.5 w-1.5 rounded-full bg-app-accent animate-typing-dot-3" />
                          <span className="ml-0.5 text-[7.5px] text-app-text-secondary">Checking facts…</span>
                        </div>
                      </div>
                    )}

                    {showYesAnswer && (
                      <div className="flex flex-col items-start">
                        <span className="mb-0.5 flex items-center gap-0.5 text-[6.5px] font-medium text-app-text-muted">
                          <Compass size={7} className="text-app-accent" aria-hidden="true" />
                          <span>Countrydle</span>
                        </span>
                        <div className="w-full rounded-sm border border-emerald-700/35 bg-emerald-50 px-2 py-1.5 text-emerald-950 shadow-sm dark:border-emerald-500/40 dark:bg-emerald-950/70 dark:text-emerald-100">
                          <div className="flex items-center gap-1 text-[9px] font-bold text-emerald-800 dark:text-emerald-300">
                            <Check size={9} strokeWidth={3} aria-hidden="true" />
                            <span>Yes</span>
                          </div>
                          <p className="mt-0.5 text-[7px] leading-snug text-emerald-900/80 dark:text-emerald-100/80">
                            Located in Europe · Local KB
                          </p>
                        </div>
                      </div>
                    )}

                    {showSolved && (
                      <div className="mt-auto rounded-sm border border-app-accent/50 bg-app-accent/12 p-2">
                        <div className="flex items-center justify-between gap-1">
                          <span className="flex items-center gap-1 font-serif text-[10px] font-bold text-app-accent">
                            <Check size={10} strokeWidth={3} aria-hidden="true" />
                            <span>Solved! · Italy</span>
                          </span>
                          <span className="text-[7px] font-semibold tabular-nums text-app-accent">940 pts</span>
                        </div>
                        <p className="mt-0.5 text-[7px] text-app-text-secondary">1 question · 1 guess</p>
                      </div>
                    )}
                  </div>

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
          <div className="pointer-events-none absolute right-2.5 top-2.5 z-30 flex items-center gap-1.5 rounded-sm border border-[#2563eb]/45 bg-app-surface px-2 py-1 text-[10px] font-semibold text-[#1d4ed8] shadow-sm dark:border-[#60a5fa]/45 dark:text-[#93c5fd]">
            <span className="h-2 w-2 rounded-[1px] bg-[#3b82f6] dark:bg-[#60a5fa]" />
            <span>Europe matched</span>
          </div>
        )}
        {showSolved && (
          <div className="pointer-events-none absolute right-2.5 top-2.5 z-30 flex items-center gap-1 rounded-sm border border-app-accent/55 bg-app-surface px-2 py-0.5 text-[10px] font-semibold text-app-accent shadow-sm">
            <Check size={10} strokeWidth={3} aria-hidden="true" />
            <span>Italy</span>
          </div>
        )}
      </div>

      {/* Caption & Step Controls */}
      <figcaption className={`flex flex-wrap items-center justify-between gap-2 bg-app-surface px-3 ${compact ? 'py-1.5' : 'py-2'}`}>
        <span className="min-w-0 truncate text-xs font-medium text-app-text-secondary">
          {caption}
        </span>
        <div className="flex shrink-0 items-center gap-1">
          <div role="group" aria-label="Demo steps" className="flex items-center gap-1">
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
