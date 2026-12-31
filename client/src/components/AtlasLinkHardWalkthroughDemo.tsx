import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Eraser, EyeOff, Pause, Pencil, Play, Search, Trophy } from 'lucide-react';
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
  variant?: 'hard' | 'marking';
}

type StagePoint = { x: number; y: number };
type ProjectFn = (lngLat: [number, number]) => StagePoint | null;

const STAGE_W = 540;
const STAGE_H = 330;
const LOOP_MS = 22000;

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

const NOTE_COLORS: ReadonlyArray<{ id: MapMarkerColor; swatch: string }> = [
  { id: 'blue', swatch: '#7793a1' },
  { id: 'red', swatch: '#c77b63' },
  { id: 'green', swatch: '#92ad78' },
  { id: 'orange', swatch: '#d96b43' },
];

const COUNTRY_TARGETS: Record<'spain' | 'italy', { lngLat: [number, number]; fallback: StagePoint }> = {
  spain: { lngLat: [-3.7, 40.3], fallback: { x: 158, y: 205 } },
  italy: { lngLat: [12.5, 42.7], fallback: { x: 278, y: 194 } },
};

const BUTTON_FALLBACKS = {
  mark: { x: 122, y: 300 },
  erase: { x: 140, y: 266 },
  red: { x: 162, y: 266 },
  green: { x: 184, y: 266 },
  done: { x: 422, y: 266 },
};

const NOOP = () => {};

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

type RippleTone = 'emerald' | 'red' | 'green' | 'slate';

interface ClickEventDef {
  downMs: number;
  upMs: number;
  rippleStartMs: number;
  rippleEndMs: number;
  tone: RippleTone;
}

const HARD_CLICK_EVENTS: readonly ClickEventDef[] = [
  { downMs: 2900, upMs: 3350, rippleStartMs: 3050, rippleEndMs: 3650, tone: 'emerald' }, // Mark
  { downMs: 5000, upMs: 5400, rippleStartMs: 5150, rippleEndMs: 5650, tone: 'red' },     // Red swatch
  { downMs: 7300, upMs: 7750, rippleStartMs: 7450, rippleEndMs: 8050, tone: 'red' },     // Spain
  { downMs: 9800, upMs: 10200, rippleStartMs: 9950, rippleEndMs: 10450, tone: 'green' }, // Green swatch
  { downMs: 12000, upMs: 12450, rippleStartMs: 12150, rippleEndMs: 12750, tone: 'green' }, // Italy paint
  { downMs: 14600, upMs: 15050, rippleStartMs: 14750, rippleEndMs: 15350, tone: 'emerald' }, // Done
  { downMs: 16800, upMs: 17250, rippleStartMs: 16950, rippleEndMs: 17650, tone: 'emerald' }, // Italy solve
];

const MARKING_CLICK_EVENTS: readonly ClickEventDef[] = [
  { downMs: 2900, upMs: 3350, rippleStartMs: 3050, rippleEndMs: 3650, tone: 'emerald' }, // Mark
  { downMs: 5000, upMs: 5400, rippleStartMs: 5150, rippleEndMs: 5650, tone: 'slate' },   // Unhighlight / EyeOff
  { downMs: 7300, upMs: 7750, rippleStartMs: 7450, rippleEndMs: 8050, tone: 'slate' },   // Unhighlight Spain
  { downMs: 9800, upMs: 10200, rippleStartMs: 9950, rippleEndMs: 10450, tone: 'green' }, // Green swatch
  { downMs: 12000, upMs: 12450, rippleStartMs: 12150, rippleEndMs: 12750, tone: 'green' }, // Italy paint
  { downMs: 14600, upMs: 15050, rippleStartMs: 14750, rippleEndMs: 15350, tone: 'emerald' }, // Done
  { downMs: 16800, upMs: 17250, rippleStartMs: 16950, rippleEndMs: 17650, tone: 'emerald' }, // Italy solve
];

function sampleClickVisual(
  ms: number,
  events: readonly ClickEventDef[],
): { press: number; ripple: number; tone: RippleTone } {
  let press = 0;
  let ripple = 0;
  let tone: RippleTone = 'emerald';
  for (const ev of events) {
    if (ms >= ev.downMs && ms <= ev.upMs) {
      const p = (ms - ev.downMs) / (ev.upMs - ev.downMs);
      press = Math.sin(p * Math.PI);
    }
    if (ms >= ev.rippleStartMs && ms <= ev.rippleEndMs) {
      ripple = (ms - ev.rippleStartMs) / (ev.rippleEndMs - ev.rippleStartMs);
      tone = ev.tone;
    }
  }
  return { press, ripple, tone };
}

const RIPPLE_STYLES: Record<RippleTone, { stroke: string; fill: string }> = {
  emerald: { stroke: '#2a5942', fill: 'rgba(110, 189, 146, 0.35)' },
  red: { stroke: '#a84436', fill: 'rgba(199, 123, 99, 0.38)' },
  green: { stroke: '#5d7a47', fill: 'rgba(146, 173, 120, 0.38)' },
  slate: { stroke: '#355c7d', fill: 'rgba(119, 147, 161, 0.34)' },
};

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
    startMs: 800,
    previewMs: 1200,
  },
  {
    id: 'mark',
    shortLabel: 'Mark',
    caption: '2. Click Mark — countries turn striped for painting',
    startMs: 2500,
    previewMs: 3600,
  },
  {
    id: 'paint',
    shortLabel: 'Paint',
    caption: '3. Paint your own notes with 4 colors (or right-click)',
    startMs: 4700,
    previewMs: 12600,
  },
  {
    id: 'guess',
    shortLabel: 'Guess',
    caption: '4. Click Done, then click your pick to solve!',
    startMs: 13200,
    previewMs: 17500,
  },
];

const MARKING_DEMO_STEPS: readonly StepDef[] = [
  {
    id: 'blue',
    shortLabel: 'Blue',
    caption: '1. Blue shows countries matching your clues',
    startMs: 800,
    previewMs: 1200,
  },
  {
    id: 'mark',
    shortLabel: 'Mark',
    caption: '2. Click Mark to open Unhighlight & paint tools',
    startMs: 2500,
    previewMs: 3600,
  },
  {
    id: 'erase',
    shortLabel: 'Erase',
    caption: '3. Unhighlight ruled-out countries or paint notes',
    startMs: 4700,
    previewMs: 8200,
  },
  {
    id: 'guess',
    shortLabel: 'Guess',
    caption: '4. Click Done, then click your pick to solve!',
    startMs: 13200,
    previewMs: 17500,
  },
];

function getGlobeTargetForTime(ms: number): { center: [number, number]; zoom: number; duration: number } {
  if (ms < 15300) return { center: [9.5, 44.0], zoom: 2.25, duration: 750 };
  return { center: [12.5, 43.0], zoom: 2.7, duration: 850 };
}

function getCaption(ms: number, isMarking: boolean): string {
  const steps = isMarking ? MARKING_DEMO_STEPS : HARD_DEMO_STEPS;
  if (ms < 800) return isMarking ? 'Marking · Unhighlight & paint your map' : 'Hard Mode · Track clues your way';
  if (ms < 2500) return steps[0].caption;
  if (ms < 4700) return steps[1].caption;
  if (ms < 13200) return steps[2].caption;
  return steps[3].caption;
}

function getActiveStepIndex(ms: number, steps: readonly StepDef[]): number {
  if (ms < 800) return -1;
  for (let i = steps.length - 1; i >= 0; i--) {
    if (ms >= steps[i].startMs) return i;
  }
  return -1;
}

function SvgFallbackMap({
  isMarking,
  isMarkActive,
  spainErased,
  paintedSpainRed,
  paintedItalyGreen,
  showSolved,
}: {
  isMarking: boolean;
  isMarkActive: boolean;
  spainErased: boolean;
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
        aria-label={
          isMarking
            ? 'Simplified map showing blue candidate countries, unhighlighted Spain, green painted Italy, and solving'
            : 'Simplified map showing Hard mode striped Mark painting with red ruled-out Spain, green pick Italy, and solving'
        }
      >
        <defs>
          <pattern
            id={isMarking ? 'marking-walkthrough-stripes' : 'hard-walkthrough-mark-stripes'}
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
          const isSpainMarked = !isMarking && paintedSpainRed && country.code === 'ES';
          const isItalyMarked = !showSolved && paintedItalyGreen && country.code === 'IT';
          const isBlueCandidate =
            isMarking &&
            !showSolved &&
            !isClicked &&
            !isItalyMarked &&
            country.isEurope &&
            MED_EUROPE_CODES.has(country.code) &&
            !(spainErased && country.code === 'ES');

          let fillClass = 'fill-[#efe9d8] dark:fill-[#25323e]';
          if (isTargetWon) fillClass = 'fill-[#2a5942] dark:fill-[#34d399]';
          else if (isClicked) fillClass = 'fill-[#e7cf6f] dark:fill-[#d6b94c]';
          else if (isSpainMarked) fillClass = 'fill-[#c77b63] dark:fill-[#b3624c]';
          else if (isItalyMarked) fillClass = 'fill-[#92ad78] dark:fill-[#6f9358]';
          else if (isBlueCandidate) fillClass = 'fill-[#7793a1] dark:fill-[#6f97ab]';

          const strokeClass = isTargetWon
            ? 'stroke-[#163325] dark:stroke-[#ecfdf5]'
            : isClicked
              ? 'stroke-[#66501f] dark:stroke-[#f3e199]'
              : 'stroke-[#8a7d65]/45 dark:stroke-[#3e5060]/70';

          const showStripes =
            isMarkActive &&
            !isTargetWon &&
            !isClicked &&
            !isSpainMarked &&
            !isItalyMarked &&
            !isBlueCandidate;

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
                  fill={`url(#${isMarking ? 'marking-walkthrough-stripes' : 'hard-walkthrough-mark-stripes'})`}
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
  variant = 'hard',
}: AtlasLinkHardWalkthroughDemoProps) {
  const isMarking = variant === 'marking';
  const steps = isMarking ? MARKING_DEMO_STEPS : HARD_DEMO_STEPS;
  const clickEvents = isMarking ? MARKING_CLICK_EVENTS : HARD_CLICK_EVENTS;

  const capture = isPrerenderCapture();
  const rootRef = useRef<HTMLElement>(null);
  const stageOuterRef = useRef<HTMLDivElement>(null);
  const stageInnerRef = useRef<HTMLDivElement>(null);
  const markBtnRef = useRef<HTMLDivElement>(null);
  const eraseBtnRef = useRef<HTMLSpanElement>(null);
  const redSwatchRef = useRef<HTMLSpanElement>(null);
  const greenSwatchRef = useRef<HTMLSpanElement>(null);
  const doneBtnRef = useRef<HTMLSpanElement>(null);
  const projectPointRef = useRef<ProjectFn | null>(null);
  const measuredButtonsRef = useRef<typeof BUTTON_FALLBACKS>({ ...BUTTON_FALLBACKS });
  const [scale, setScale] = useState(1);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [isVisible, setIsVisible] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(() => (capture ? (isMarking ? 8200 : 12600) : 0));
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
    let rafId = 0;
    let lastTs = performance.now();
    let cancelled = false;
    const tick = (now: number) => {
      if (cancelled) return;
      const rawDelta = now - lastTs;
      if (rawDelta >= 12) {
        const delta = Math.min(Math.max(rawDelta, 0), 100);
        lastTs = now;
        setElapsedMs((prev) => (prev + delta) % LOOP_MS);
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [capture, isPaused, isVisible, reducedMotion, geoJson, webglFailed, mapError]);

  const { allCountryNames, medEuropeFullPool, medEuropeNoSpainPool } = useMemo(() => {
    const eligible = new Set<string>();
    const medFull: Record<string, MapMarkerColor> = {};
    const medNoSpain: Record<string, MapMarkerColor> = {};
    if (geoJson) {
      for (const f of geoJson.features) {
        const props = f.properties ?? {};
        if (String(props.CONTINENT ?? '') === 'Antarctica') continue;
        const sov = typeof props.SOVEREIGNT === 'string' ? props.SOVEREIGNT : '';
        if (!sov) continue;
        const key = normalizeGlobeName(sov);
        eligible.add(key);
        if (MED_EUROPE_KEYS.has(key)) {
          medFull[key] = 'blue';
          if (key !== 'SPAIN') {
            medNoSpain[key] = 'blue';
          }
        }
      }
    }
    return {
      allCountryNames: eligible,
      medEuropeFullPool: medFull,
      medEuropeNoSpainPool: medNoSpain,
    };
  }, [geoJson]);

  const isMarkActive = elapsedMs >= 3100 && elapsedMs < 14800;
  const spainErased = isMarking && elapsedMs >= 7500;
  const paintedSpainRed = !isMarking && elapsedMs >= 7500;
  const paintedItalyGreen = elapsedMs >= 12200;
  const showSolved = elapsedMs >= 17000;
  const activeNoteTool: MapMarkerColor | 'erase' = isMarking
    ? elapsedMs >= 10000
      ? 'green'
      : elapsedMs >= 5200
        ? 'erase'
        : 'blue'
    : elapsedMs >= 10000
      ? 'green'
      : elapsedMs >= 5200
        ? 'red'
        : 'blue';
  const clicksUsed = showSolved ? 3 : 2;
  const markCount =
    (spainErased ? 1 : 0) +
    (paintedSpainRed ? 1 : 0) +
    (!showSolved && paintedItalyGreen ? 1 : 0);
  const highlightCount = showSolved ? 0 : spainErased ? 9 : 10;

  // Measure live DOM centers for the demo buttons & paint swatches whenever visible
  useEffect(() => {
    const stageEl = stageInnerRef.current;
    if (!stageEl || scale <= 0) return;
    const stageRect = stageEl.getBoundingClientRect();
    if (stageRect.width <= 0 || stageRect.height <= 0) return;

    const measureCenter = (el: HTMLElement | null): StagePoint | null => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return null;
      return {
        x: (r.left - stageRect.left + r.width / 2) / scale,
        y: (r.top - stageRect.top + r.height / 2) / scale,
      };
    };

    const mark = measureCenter(markBtnRef.current);
    const erase = measureCenter(eraseBtnRef.current);
    const red = measureCenter(redSwatchRef.current);
    const green = measureCenter(greenSwatchRef.current);
    const done = measureCenter(doneBtnRef.current);
    if (mark) measuredButtonsRef.current.mark = mark;
    if (erase) measuredButtonsRef.current.erase = erase;
    if (red) measuredButtonsRef.current.red = red;
    if (green) measuredButtonsRef.current.green = green;
    if (done) measuredButtonsRef.current.done = done;
  }, [scale, isMarkActive, showSolved, markCount, isMarking]);

  const resolveCountryPoint = useCallback(
    (key: keyof typeof COUNTRY_TARGETS): StagePoint => {
      const target = COUNTRY_TARGETS[key];
      const projected = !capture && !webglFailed && !mapError ? projectPointRef.current?.(target.lngLat) : null;
      return projected ?? target.fallback;
    },
    [capture, webglFailed, mapError],
  );

  const globePhase = elapsedMs < 15300 ? 0 : 1;
  const cameraTarget = useMemo(() => getGlobeTargetForTime(elapsedMs), [globePhase]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeStep = getActiveStepIndex(elapsedMs, steps);
  const caption = getCaption(elapsedMs, isMarking);

  const spainPt = resolveCountryPoint('spain');
  const italyPt = resolveCountryPoint('italy');
  const btnPts = measuredButtonsRef.current;
  const firstToolPt = isMarking ? btnPts.erase : btnPts.red;

  const pointerKeyframes: PointerKeyframe[] = [
    { ms: 0, point: { x: 260, y: 248 } },
    { ms: 1400, point: { x: 260, y: 248 } },
    { ms: 2500, point: btnPts.mark },
    { ms: 3700, point: btnPts.mark },
    { ms: 4700, point: firstToolPt },
    { ms: 5700, point: firstToolPt },
    { ms: 7000, point: spainPt },
    { ms: 8400, point: spainPt },
    { ms: 9600, point: btnPts.green },
    { ms: 10500, point: btnPts.green },
    { ms: 11800, point: italyPt },
    { ms: 13200, point: italyPt },
    { ms: 14400, point: btnPts.done },
    { ms: 15300, point: btnPts.done },
    { ms: 16500, point: italyPt },
    { ms: 17600, point: italyPt },
    { ms: 18600, point: { x: italyPt.x + 28, y: italyPt.y + 18 } },
    { ms: LOOP_MS, point: { x: italyPt.x + 28, y: italyPt.y + 18 } },
  ];

  const pointerPos = sampleKeyframes(elapsedMs, pointerKeyframes);
  const pointerOpacity =
    elapsedMs < 600
      ? elapsedMs / 600
      : elapsedMs > 21400
        ? Math.max(0, (LOOP_MS - elapsedMs) / 600)
        : 1;
  const clickVisual = sampleClickVisual(elapsedMs, clickEvents);
  const rippleStyle = RIPPLE_STYLES[clickVisual.tone];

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
  const autoEntityMarkings =
    isMarking && !showSolved
      ? spainErased
        ? medEuropeNoSpainPool
        : medEuropeFullPool
      : emptyAuto;

  const demoInteraction = useMemo<MapInteractionState>(
    () => ({
      entityMarkings,
      autoEntityMarkings,
      showAutoMarkings: isMarking && !showSolved,
      activeMarkerColor: activeNoteTool === 'erase' ? 'red' : activeNoteTool,
      setActiveMarkerColor: NOOP,
      handleEntityMapClick: NOOP,
      clearMapMarkings: NOOP,
      isGameOver: showSolved,
      isMarkMode: isMarkActive,
    }),
    [entityMarkings, autoEntityMarkings, isMarking, activeNoteTool, showSolved, isMarkActive],
  );

  const jumpToStep = (index: number) => {
    setElapsedMs(
      isPaused || reducedMotion
        ? steps[index].previewMs
        : steps[index].startMs + 80,
    );
  };

  const useFallbackMap = capture || webglFailed || mapError;

  return (
    <figure
      ref={rootRef}
      data-testid={isMarking ? 'atlas-link-marking-walkthrough-demo' : 'atlas-link-hard-walkthrough-demo'}
      aria-label={
        isMarking
          ? 'Animated Marking walkthrough showing unhighlighting blue countries and painting custom notes'
          : 'Animated Hard Mode walkthrough showing Mark mode stripes, 4-color manual country painting without using clicks, and solving'
      }
      className={`mx-auto w-full min-w-0 overflow-hidden rounded-sm border border-app-border bg-app-surface shadow-[1px_3px_12px_rgba(85,75,57,0.1)] ${className}`}
    >
      <div
        ref={stageOuterRef}
        className="relative aspect-[540/330] w-full overflow-hidden border-b border-app-border/60 bg-app-canvas select-none"
      >
        <div
          ref={stageInnerRef}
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
                isMarking={isMarking}
                isMarkActive={isMarkActive}
                spainErased={spainErased}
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

          {/* Mini Top Status Pill */}
          <div className="pointer-events-none absolute left-1/2 top-2.5 z-20 -translate-x-1/2">
            <div className="flex h-7 items-stretch divide-x divide-app-border/20 rounded-sm border border-app-border/30 bg-app-surface/95 text-[9.5px] text-app-text shadow-sm backdrop-blur-md">
              {isMarking ? (
                <div className="flex items-stretch">
                  <span className="flex items-center bg-[#2a5942] px-2 font-semibold text-white">Daily</span>
                  <span className="flex items-center border-l border-app-border/20 px-2 text-app-text-secondary">Endless</span>
                </div>
              ) : (
                <>
                  <div className="flex items-stretch">
                    <span className="flex items-center px-2 text-app-text-secondary">Daily</span>
                    <span className="flex items-center border-l border-app-border/20 bg-[#2a5942] px-2 font-semibold text-white">Endless</span>
                  </div>
                  <div className="flex items-stretch">
                    <span className="flex items-center px-1.5 text-app-text-muted">Easy</span>
                    <span className="flex items-center border-l border-app-border/20 px-1.5 text-app-text-muted">Normal</span>
                    <span className="flex items-center border-l border-app-border/20 bg-[#a84436]/15 px-1.5 font-semibold text-[#8c3226] dark:bg-[#ea8a7c]/20 dark:text-[#f2a69b]">
                      Hard
                    </span>
                  </div>
                </>
              )}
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
            className={`pointer-events-none absolute bottom-3 left-1/2 z-20 w-[364px] -translate-x-1/2 rounded-sm border bg-app-surface/95 shadow-lg backdrop-blur-md ${
              isMarkActive
                ? 'border-[#2a5942]/60 ring-1 ring-[#2a5942]/25 dark:border-[#6ebd92]/60'
                : 'border-app-border/30'
            }`}
          >
            {isMarkActive && (
              <div className="flex items-center justify-between gap-2 border-b border-app-border/15 px-2.5 py-1 text-[9px]">
                <div className="flex items-center gap-1.5">
                  <span className="font-medium text-app-text-muted">Paint:</span>
                  {isMarking && (
                    <>
                      <span
                        ref={eraseBtnRef}
                        aria-label="Unhighlight tool"
                        className={`flex h-4 w-4 items-center justify-center rounded-sm border ${
                          activeNoteTool === 'erase'
                            ? 'border-app-text bg-app-surface-muted text-app-text'
                            : 'border-app-border/25 text-app-text-muted'
                        }`}
                      >
                        <EyeOff size={9} aria-hidden="true" />
                      </span>
                      <span className="h-3 w-px bg-app-border/20" aria-hidden="true" />
                    </>
                  )}
                  {NOTE_COLORS.map((opt) => (
                    <span
                      key={opt.id}
                      ref={opt.id === 'red' ? redSwatchRef : opt.id === 'green' ? greenSwatchRef : undefined}
                      className={`flex h-4 w-4 items-center justify-center rounded-sm border ${
                        activeNoteTool === opt.id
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
                  <span
                    ref={doneBtnRef}
                    className="rounded-sm bg-[#2a5942]/15 px-1.5 py-0.5 font-semibold text-[#1f4d36] dark:bg-[#6ebd92]/20 dark:text-[#8be0b0]"
                  >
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
                {isMarking && (
                  <div className="flex items-center gap-1 border-r border-app-border/15 bg-[#355c7d]/15 px-2 text-[9px] font-medium text-[#284966] dark:bg-[#355c7d]/30 dark:text-[#86b6de]">
                    <span className="h-2 w-2 rounded-full bg-[#355c7d] dark:bg-[#86b6de]" />
                    <span>Highlight</span>
                    <span className="font-mono font-semibold">{highlightCount}</span>
                  </div>
                )}
                <div
                  ref={markBtnRef}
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

          {/* Continuous Smooth Virtual Pointer (arrow tip anchored at (1, 1)) */}
          {!reducedMotion && (
            <div
              data-testid={isMarking ? 'atlas-link-marking-demo-pointer' : 'atlas-link-hard-demo-pointer'}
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
                    borderColor: rippleStyle.stroke,
                    backgroundColor: rippleStyle.fill,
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

      {/* Caption & Step Controls */}
      <figcaption className={`flex flex-nowrap items-center justify-between gap-1.5 bg-app-surface px-2.5 sm:gap-2 sm:px-3 ${compact ? 'py-1.5' : 'py-2'}`}>
        <span title={caption} className="min-w-0 flex-1 truncate text-[11px] font-medium text-app-text-secondary sm:text-xs">
          {caption}
        </span>
        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
          <div
            role="group"
            aria-label={isMarking ? 'Marking demo steps' : 'Hard mode demo steps'}
            className="flex items-center gap-0.5 sm:gap-1"
          >
            {steps.map((step, index) => {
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
              aria-label={
                isPaused
                  ? isMarking
                    ? 'Play Marking animation'
                    : 'Play Hard mode animation'
                  : isMarking
                    ? 'Pause Marking animation'
                    : 'Pause Hard mode animation'
              }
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
