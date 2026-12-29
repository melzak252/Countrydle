import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Compass, Pause, Play, Send } from 'lucide-react';
import { isPrerenderCapture } from '../lib/pageMetadata';
import {
  WALKTHROUGH_COUNTRIES,
  WALKTHROUGH_EUROPE_COUNT,
  WALKTHROUGH_MAP_HEIGHT,
  WALKTHROUGH_MAP_WIDTH,
  WALKTHROUGH_TARGET_PIN,
} from './walkthroughMapData';

interface GameWalkthroughDemoProps {
  className?: string;
  compact?: boolean;
}

const STAGE_W = 540;
const STAGE_H = 330;
const LOOP_MS = 16000;
const TICK_MS = 50;

const QUESTION_TEXT = 'Is it in Europe?';
const GUESS_TEXT = 'Italy';

interface StepDef {
  id: string;
  shortLabel: string;
  caption: string;
  startMs: number;
  previewMs: number;
}

const DEMO_STEPS: readonly StepDef[] = [
  { id: 'ask', shortLabel: 'Ask', caption: '1. Ask a yes/no question', startMs: 1800, previewMs: 3900 },
  { id: 'answer', shortLabel: 'Answer', caption: '2. Get a verified answer', startMs: 4800, previewMs: 6350 },
  { id: 'map', shortLabel: 'Map', caption: '3. Watch the map update', startMs: 7400, previewMs: 9900 },
  { id: 'guess', shortLabel: 'Guess', caption: '4. Guess the country', startMs: 10800, previewMs: 12250 },
  { id: 'solved', shortLabel: 'Solved', caption: '5. Solved!', startMs: 13400, previewMs: 13900 },
];

function computeCamera(fx: number, fy: number, scale: number) {
  const tx = Math.min(0, Math.max(STAGE_W - STAGE_W * scale, STAGE_W / 2 - fx * scale));
  const ty = Math.min(0, Math.max(STAGE_H - STAGE_H * scale, STAGE_H / 2 - fy * scale));
  return { tx, ty, scale };
}

function getCameraForTime(ms: number) {
  if (ms < 1800) return computeCamera(270, 165, 1);
  if (ms < 4800) return computeCamera(428, 286, 1.72);
  if (ms < 7400) return computeCamera(428, 134, 1.56);
  if (ms < 10800) return computeCamera(162, 122, 2.15);
  if (ms < 13400) return computeCamera(428, 266, 1.72);
  return computeCamera(270, 165, 1);
}

function getCaption(ms: number): string {
  if (ms < 1800) return 'Overview · One round in 15 seconds';
  if (ms < 4800) return DEMO_STEPS[0].caption;
  if (ms < 7400) return DEMO_STEPS[1].caption;
  if (ms < 10800) return DEMO_STEPS[2].caption;
  if (ms < 13400) return DEMO_STEPS[3].caption;
  return DEMO_STEPS[4].caption;
}

function getActiveStepIndex(ms: number): number {
  if (ms < 1800) return -1;
  for (let i = DEMO_STEPS.length - 1; i >= 0; i--) {
    if (ms >= DEMO_STEPS[i].startMs) return i;
  }
  return -1;
}

function getPointerState(ms: number): { x: number; y: number; visible: boolean; clicking: boolean } {
  if (ms >= 2000 && ms < 4750) {
    if (ms < 2550) return { x: 405, y: 294, visible: true, clicking: ms >= 2380 && ms < 2540 };
    if (ms < 4050) return { x: 405, y: 294, visible: true, clicking: false };
    return { x: 504, y: 294, visible: true, clicking: ms >= 4350 && ms < 4580 };
  }
  if (ms >= 10900 && ms < 13300) {
    if (ms < 11450) return { x: 432, y: 252, visible: true, clicking: ms >= 11180 && ms < 11380 };
    if (ms < 12350) return { x: 416, y: 294, visible: true, clicking: false };
    return { x: 504, y: 294, visible: true, clicking: ms >= 12780 && ms < 13000 };
  }
  return { x: 416, y: 294, visible: false, clicking: false };
}

export default function GameWalkthroughDemo({ className = '', compact = false }: GameWalkthroughDemoProps) {
  const capture = isPrerenderCapture();
  const rootRef = useRef<HTMLElement>(null);
  const stageOuterRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [isVisible, setIsVisible] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(() => (capture ? 9200 : 0));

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
    if (capture || isPaused || !isVisible || reducedMotion) return;
    const timer = window.setInterval(() => {
      setElapsedMs((prev) => (prev + TICK_MS) % LOOP_MS);
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [capture, isPaused, isVisible, reducedMotion]);

  // Derived timeline states
  const cam = useMemo(() => (reducedMotion ? computeCamera(270, 165, 1) : getCameraForTime(elapsedMs)), [elapsedMs, reducedMotion]);
  const activeStep = getActiveStepIndex(elapsedMs);
  const caption = getCaption(elapsedMs);
  const pointer = reducedMotion ? { x: 0, y: 0, visible: false, clicking: false } : getPointerState(elapsedMs);

  const isGuessTab = elapsedMs >= 11250;
  const typedQuestionCount =
    elapsedMs < 2600 ? 0 : elapsedMs >= 4600 ? 0 : Math.min(QUESTION_TEXT.length, Math.floor((elapsedMs - 2600) / 88));
  const typedGuessCount =
    elapsedMs < 11500 ? 0 : elapsedMs >= 13100 ? 0 : Math.min(GUESS_TEXT.length, Math.floor((elapsedMs - 11500) / 115));

  const composerText = isGuessTab
    ? GUESS_TEXT.slice(0, typedGuessCount)
    : QUESTION_TEXT.slice(0, typedQuestionCount);
  const showInputCaret =
    !reducedMotion &&
    ((elapsedMs >= 2450 && elapsedMs < 4450) || (elapsedMs >= 11400 && elapsedMs < 12850));

  const showQuestionBubble = elapsedMs >= 4600;
  const showThinkingBubble = elapsedMs >= 4750 && elapsedMs < 6050;
  const showYesAnswer = elapsedMs >= 6050;
  const showMapHighlight = elapsedMs >= 7500;
  const showEuropeBadge = elapsedMs >= 7800 && elapsedMs < 13400;
  const showGuessDropdown = isGuessTab && typedGuessCount >= 1 && elapsedMs < 12950;
  const showSolved = elapsedMs >= 13400;

  const hudLabel = showSolved
    ? 'Solved'
    : showQuestionBubble
      ? '9 Q · 3 Guesses'
      : '10 Q · 3 Guesses';

  // West-to-east wave progress across Europe (0..WALKTHROUGH_EUROPE_COUNT)
  const waveProgress = showMapHighlight
    ? Math.min(WALKTHROUGH_EUROPE_COUNT, ((elapsedMs - 7650) / 2100) * WALKTHROUGH_EUROPE_COUNT)
    : -1;

  const jumpToStep = (index: number) => {
    setElapsedMs(isPaused || reducedMotion ? DEMO_STEPS[index].previewMs : DEMO_STEPS[index].startMs + 100);
  };

  return (
    <figure
      ref={rootRef}
      data-testid="game-walkthrough-demo"
      aria-label="Animated gameplay walkthrough showing how Countrydle works"
      className={`mx-auto w-full min-w-0 overflow-hidden rounded-sm border border-app-border bg-app-surface shadow-[1px_3px_12px_rgba(85,75,57,0.1)] ${className}`}
    >
      {/* Scaled virtual game viewport */}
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
          {/* Camera layer */}
          <div
            style={{
              width: STAGE_W,
              height: STAGE_H,
              transformOrigin: '0 0',
              transform: `translate(${cam.tx}px, ${cam.ty}px) scale(${cam.scale})`,
              transition: reducedMotion ? 'none' : 'transform 780ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            className="relative flex flex-col bg-app-canvas"
          >
            {/* Mini Top HUD */}
            <div className="flex h-[28px] shrink-0 items-center justify-between border-b border-app-border/60 bg-app-surface px-3">
              <div className="flex items-center gap-1.5">
                <span className="flex h-4 w-4 items-center justify-center rounded-[2px] bg-app-accent/15 text-app-accent">
                  <Compass size={10} aria-hidden="true" />
                </span>
                <span className="font-serif text-[12px] font-semibold tracking-tight text-app-text">
                  Countrydle<span className="text-app-accent">.</span>
                </span>
              </div>
              <span
                className={`rounded-sm border px-1.5 py-0.5 text-[8.5px] font-semibold tabular-nums transition-colors duration-300 ${
                  showSolved
                    ? 'border-app-accent/50 bg-app-accent/15 text-app-accent'
                    : 'border-app-border/50 bg-app-surface-muted text-app-text-secondary'
                }`}
              >
                {hudLabel}
              </span>
            </div>

            {/* Mini Game Body: Map + Notebook */}
            <div className="grid min-h-0 flex-1 grid-cols-[1.42fr_1fr]">
              {/* Left: Real GeoJSON SVG Map */}
              <div className="relative overflow-hidden border-r border-app-border/60 bg-[#dfe9ee] dark:bg-[#13202a]">
                {/* Subtle graticule lines */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 opacity-25 dark:opacity-15"
                  style={{
                    backgroundImage:
                      'linear-gradient(to right, rgba(42,89,66,0.28) 1px, transparent 1px), linear-gradient(to bottom, rgba(42,89,66,0.28) 1px, transparent 1px)',
                    backgroundSize: '32px 32px',
                  }}
                />
                <svg
                  viewBox={`0 0 ${WALKTHROUGH_MAP_WIDTH} ${WALKTHROUGH_MAP_HEIGHT}`}
                  className="relative z-10 h-full w-full"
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

                  {/* Pulse ring + pin on Italy when solved */}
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

                {/* Map Legend Pill moved outside camera transform below to avoid zoom clipping */}
              </div>

              {/* Right: Deduction Notebook & Composer */}
              <div className="flex min-h-0 flex-col bg-app-surface">
                {/* Chat thread */}
                <div className="flex flex-1 flex-col justify-start gap-2 overflow-hidden p-2.5">
                  <div className="flex items-center justify-between border-b border-app-border/40 pb-1">
                    <span className="text-[7.5px] font-semibold uppercase tracking-[0.08em] text-app-text-muted">
                      Deduction Log
                    </span>
                    <span className="text-[7px] tabular-nums text-app-text-muted">
                      {showQuestionBubble ? '1 asked' : 'Ready'}
                    </span>
                  </div>

                  {!showQuestionBubble && (
                    <div className="my-auto px-2 text-center">
                      <p className="font-serif text-[10px] font-semibold text-app-text">Ask a question</p>
                      <p className="mt-0.5 text-[7.5px] leading-tight text-app-text-muted">
                        Narrow down today’s country with yes/no clues.
                      </p>
                    </div>
                  )}

                  {showQuestionBubble && (
                    <div className="flex flex-col items-end">
                      <span className="mb-0.5 text-[6.5px] font-medium text-app-text-muted">You</span>
                      <div className="rounded-sm border border-app-accent/30 bg-app-accent/10 px-2 py-1 text-[8.5px] font-medium text-app-text">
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
                      <div className="flex items-center gap-1 rounded-sm border border-app-border/60 bg-app-surface-raised px-2 py-1.5 shadow-sm">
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
                      <div className="w-full rounded-sm border border-emerald-700/35 bg-emerald-50 px-2 py-1.5 text-emerald-950 shadow-sm dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-100">
                        <div className="flex items-center gap-1 text-[9px] font-bold text-emerald-800 dark:text-emerald-300">
                          <Check size={9} strokeWidth={3} aria-hidden="true" />
                          <span>Yes</span>
                        </div>
                        <p className="mt-0.5 text-[7px] leading-snug text-emerald-900/80 dark:text-emerald-100/80">
                          In Europe · highlighted on map.
                        </p>
                      </div>
                    </div>
                  )}

                  {showSolved && (
                    <div className="mt-auto rounded-sm border border-app-accent/50 bg-app-accent/10 p-2 text-left">
                      <div className="flex items-center gap-1 text-[9.5px] font-bold text-app-accent">
                        <Check size={10} strokeWidth={3} aria-hidden="true" />
                        <span className="font-serif">Solved!</span>
                      </div>
                      <p className="mt-0.5 text-[7.5px] text-app-text-secondary">
                        Italy · 1 question · 1 guess
                      </p>
                    </div>
                  )}
                </div>

                {/* Bottom Action Composer */}
                <div className="relative border-t border-app-border/60 bg-app-surface-raised p-2">
                  {/* Guess autocomplete dropdown */}
                  {showGuessDropdown && (
                    <div className="absolute bottom-[calc(100%-18px)] left-2 right-2 z-30 rounded-sm border border-app-accent/60 bg-app-surface-raised px-2 py-1 shadow-md">
                      <div className="flex items-center justify-between text-[8.5px] font-semibold text-app-text">
                        <span>Italy</span>
                        <span className="text-[7px] text-app-accent">Select</span>
                      </div>
                    </div>
                  )}

                  {/* Tabs */}
                  <div className="mb-1.5 flex items-center gap-1">
                    <span
                      className={`rounded-sm px-1.5 py-0.5 text-[7.5px] font-semibold ${
                        !isGuessTab
                          ? 'border-b-2 border-app-accent bg-app-surface-muted text-app-text'
                          : 'text-app-text-muted'
                      }`}
                    >
                      Question
                    </span>
                    <span
                      className={`rounded-sm px-1.5 py-0.5 text-[7.5px] font-semibold ${
                        isGuessTab
                          ? 'border-b-2 border-app-accent bg-app-surface-muted text-app-text'
                          : 'text-app-text-muted'
                      }`}
                    >
                      Guess
                    </span>
                  </div>

                  {/* Input row */}
                  <div className="flex items-center gap-1">
                    <div className="flex h-[24px] min-w-0 flex-1 items-center overflow-hidden rounded-sm border border-app-border/70 bg-app-canvas px-1.5 text-[8.5px] text-app-text">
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
                        pointer.clicking && pointer.x > 470 ? 'scale-90' : 'scale-100'
                      }`}
                    >
                      <Send size={10} aria-hidden="true" />
                    </span>
                  </div>
                </div>
              </div>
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
        {showEuropeBadge && elapsedMs >= 7400 && elapsedMs < 10800 && (
          <div className="pointer-events-none absolute left-2.5 top-2.5 z-30 flex items-center gap-1.5 rounded-sm border border-[#2563eb]/45 bg-app-surface/95 px-2 py-1 text-[10px] font-semibold text-[#1d4ed8] shadow-sm dark:border-[#60a5fa]/45 dark:text-[#93c5fd]">
            <span className="h-2 w-2 rounded-[1px] bg-[#3b82f6] dark:bg-[#60a5fa]" />
            <span>Europe matched</span>
          </div>
        )}
        {showSolved && (
          <div className="pointer-events-none absolute left-2.5 top-10 z-30 flex items-center gap-1 rounded-sm border border-app-accent/55 bg-app-surface/95 px-2 py-0.5 text-[10px] font-semibold text-app-accent shadow-sm">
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
